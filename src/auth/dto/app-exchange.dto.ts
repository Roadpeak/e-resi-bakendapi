import { IsString, Matches, MaxLength } from 'class-validator';

export class AppExchangeDto {
  @IsString() @MaxLength(2000) code: string;
  /** The PKCE verifier the app kept: 43–128 URL-safe characters. */
  @IsString() @Matches(/^[A-Za-z0-9._~-]{43,128}$/) verifier: string;
}
