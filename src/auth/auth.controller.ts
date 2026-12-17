import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { resolveAppUrl } from '../common/app-url.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { AuthService } from './auth.service.js';
import { GoogleOAuthGuard, safeNext } from './guards/google-oauth.guard.js';
import type { GoogleProfile } from './strategies/google.strategy.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { SendVerificationCodeDto, VerifyCodeDto } from './dto/verify-code.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { GoogleOneTapDto } from './dto/google-one-tap.dto.js';
import { AppExchangeDto } from './dto/app-exchange.dto.js';

/**
 * The role chosen before the redirect, carried in OAuth `state`.
 *
 * Anything unrecognised falls back to INVESTOR rather than throwing: `state`
 * is round-tripped through a third party and a malformed value should not cost
 * the user their sign-in. Only these two are ever accepted, so a tampered
 * value cannot mint a developer or agent account.
 */
function parseOAuthRole(state: string): 'INVESTOR' | 'TENANT' | 'LANDLORD' {
  const r = state.split('|')[0].toUpperCase();
  return r === 'TENANT' || r === 'LANDLORD' ? r : 'INVESTOR';
}

/** The phone app's PKCE challenge, when the app started this sign-in. */
function parseOAuthApp(state: string): string | null {
  const ch = state.split('|')[2] ?? '';
  return /^[A-Za-z0-9_-]{43}$/.test(ch) ? ch : null;
}

/** The return path carried in OAuth state, re-validated. */
function parseOAuthNext(state: string): string | null {
  const enc = state.split('|')[1];
  if (!enc) return null;
  try {
    return safeNext(Buffer.from(enc, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new account (Developer / Investor / Tenant)' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login with email + password' })
  login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.login(dto, res);
  }

  /**
   * Starts the Google flow. `role` is the account type chosen on the register
   * screen; it is passed through OAuth `state` and only applied when creating a
   * new account. Anything other than INVESTOR or TENANT is treated as INVESTOR
   * — developer and agent accounts need verification this flow cannot collect.
   */
  @Public()
  @Get('google')
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({ summary: 'Start Google sign-in (Investor / Tenant)' })
  googleAuth(): void {
    // The guard issues the redirect to Google; nothing runs here.
  }

  @Public()
  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({ summary: 'Google OAuth callback — redirects back to the app' })
  async googleCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const appUrl = resolveAppUrl(this.config);
    const state = String(req.query.state ?? '');
    const next = parseOAuthNext(state);
    const app = parseOAuthApp(state);

    try {
      const profile = req.user as GoogleProfile | undefined;
      if (!profile) throw new Error('No profile returned from Google');

      const role = parseOAuthRole(state);
      const { accessToken, user } = await this.authService.googleSignIn(profile, role, res);

      // The phone app: back to the app with a one-time code it alone can redeem.
      if (app) {
        res.redirect(`eresi://auth?code=${encodeURIComponent(this.authService.appCode(user.id, app))}`);
        return;
      }

      // The access token goes back in the URL fragment, not the query string:
      // a fragment is never sent to the server and stays out of access logs,
      // Referer headers and the browser history entry the server sees. The
      // refresh token is already set as an httpOnly cookie by googleSignIn.
      res.redirect(`${appUrl}/google/complete${next ? `?next=${encodeURIComponent(next)}` : ''}#access_token=${encodeURIComponent(accessToken)}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      if (app) { res.redirect(`eresi://auth?error=${encodeURIComponent(message)}`); return; }
      res.redirect(`${appUrl}/login?error=${encodeURIComponent(message)}${next ? `&redirect=${encodeURIComponent(next)}` : ''}`);
    }
  }

  /**
   * The Google OAuth client ID, for Google Identity Services on the page.
   * Public by design (it is embedded in every Google sign-in button); serving
   * it here keeps it in one place instead of a second frontend build variable.
   */
  @Public()
  @Post('app/exchange')
  @HttpCode(200)
  @ApiOperation({ summary: 'Phone app: trade the Google sign-in code for a session' })
  appExchange(@Body() dto: AppExchangeDto, @Res({ passthrough: true }) res: Response) {
    return this.authService.exchangeAppCode(dto.code, dto.verifier, res);
  }

  @Public()
  @Get('google/client-id')
  @ApiOperation({ summary: 'Public: Google client ID for One Tap' })
  googleClientId() {
    return { clientId: this.config.get<string>('GOOGLE_CLIENT_ID') ?? null };
  }

  /**
   * Google One Tap: sign in, or create an account, without leaving the page.
   *
   * Used on property pages so a visitor becomes a known lead in one tap while
   * they keep browsing. The ID token is verified with Google and must be
   * issued to our client for a verified address; then it goes through the
   * same googleSignIn() as the redirect flow (link-or-create, refresh cookie).
   */
  @Public()
  @Post('google/one-tap')
  @ApiOperation({ summary: 'Sign in / sign up with a Google One Tap credential' })
  async googleOneTap(@Body() dto: GoogleOneTapDto, @Res({ passthrough: true }) res: Response) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) throw new BadRequestException('Google sign-in is not configured');

    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.credential)}`);
    if (!r.ok) throw new UnauthorizedException('Google could not verify this sign-in');
    const t = (await r.json()) as {
      aud?: string; iss?: string; sub?: string; email?: string; email_verified?: string | boolean;
      given_name?: string; family_name?: string; name?: string; picture?: string; exp?: string;
    };
    const verified = t.email_verified === true || t.email_verified === 'true';
    if (t.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss ?? '')) {
      throw new UnauthorizedException('This sign-in was not issued for e-resi');
    }
    if (!t.email || !t.sub || !verified) throw new UnauthorizedException('Google did not confirm this email address');
    if (t.exp && Number(t.exp) * 1000 < Date.now()) throw new UnauthorizedException('This sign-in has expired — try again');

    const [first, ...rest] = (t.name ?? '').split(' ');
    return this.authService.googleSignIn(
      {
        googleId: t.sub,
        email: t.email.toLowerCase(),
        firstName: t.given_name || first || t.email.split('@')[0],
        lastName: t.family_name || rest.join(' ') || '',
        avatarUrl: t.picture,
        emailVerified: verified,
      },
      dto.role ?? 'INVESTOR',
      res,
    );
  }

  @Post('logout')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout and invalidate refresh token' })
  logout(
    @CurrentUser() user: { id: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logout(user.id, res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate refresh token and get a new access token' })
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = (req.cookies as Record<string, string>)['refresh_token'];
    if (!cookie) {
      return { message: 'No refresh token' };
    }
    return this.authService.refresh(cookie, res);
  }

  @Public()
  @Get('verify-email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify email address with token from email link' })
  verifyEmail(@Query('token') token: string) {
    return this.authService.verifyEmail(token);
  }

  @Public()
  @Post('send-verification-code')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a 6-digit email verification code' })
  sendVerificationCode(@Body() dto: SendVerificationCodeDto) {
    return this.authService.sendVerificationCode(dto.email);
  }

  @Public()
  @Post('verify-code')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify email address with a 6-digit code' })
  verifyCode(@Body() dto: VerifyCodeDto) {
    return this.authService.verifyCode(dto.email, dto.code);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password reset email' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reset password using token from email' })
  resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.resetPassword(dto, res);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile' })
  getMe(@CurrentUser() user: {
    id: string;
    staff?: { userId: string; email: string; firstName: string; lastName: string; pages: string[] };
  }) {
    return this.authService.getMe(user.id, user.staff);
  }

  @Patch('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update current user profile' })
  updateMe(
    @CurrentUser() user: { id: string; staff?: { userId: string } },
    @Body() dto: UpdateProfileDto,
  ) {
    // A staff request carries the employer's id (see jwt.strategy). Their own
    // profile lives on their own user — editing user.id would rewrite the
    // company owner's name, phone and photo.
    return this.authService.updateMe(user.staff?.userId ?? user.id, dto);
  }

  @Post('change-password')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change your password (requires the current one)' })
  changePassword(
    @CurrentUser() user: { id: string; staff?: { userId: string } },
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.staff?.userId ?? user.id, dto);
  }
}
