import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ADMIN_ROLES, type AdminAccess } from './admin-access.js';
import { AdminTeamService } from './admin-team.service.js';

const ROLE_KEYS = Object.keys(ADMIN_ROLES);

class InviteDto {
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsIn(ROLE_KEYS) role!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) pages?: string[];
}
class UpdateDto {
  @IsOptional() @IsIn(ROLE_KEYS) role?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) pages?: string[];
  @IsOptional() @IsString() @MaxLength(80) name?: string;
}
class AcceptDto {
  @IsString() @MinLength(1) @MaxLength(60) firstName!: string;
  @IsString() @MinLength(1) @MaxLength(60) lastName!: string;
  @IsString() @MinLength(8) @MaxLength(200) password!: string;
}

type Actor = { id: string; firstName?: string; lastName?: string; adminAccess?: AdminAccess };

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/team')
export class AdminTeamController {
  constructor(private readonly team: AdminTeamService) {}

  @Get()
  @ApiOperation({ summary: 'Admin: the admin team, roles and page access' })
  list() { return this.team.list(); }

  @Post('invite')
  @ApiOperation({ summary: 'Admin: invite someone to the admin team' })
  invite(@CurrentUser() u: Actor, @Body() dto: InviteDto) { return this.team.invite(u, dto); }

  @Post(':id/resend')
  resend(@CurrentUser() u: Actor, @Param('id') id: string) { return this.team.resend(u, id); }

  @Patch(':id')
  @ApiOperation({ summary: 'Admin: change a team member’s role or pages' })
  update(@CurrentUser() u: Actor, @Param('id') id: string, @Body() dto: UpdateDto) { return this.team.update(u, id, dto); }

  @Post(':id/revoke')
  revoke(@CurrentUser() u: Actor, @Param('id') id: string) { return this.team.revoke(u, id); }

  @Post(':id/restore')
  restore(@CurrentUser() u: Actor, @Param('id') id: string) { return this.team.restore(u, id); }
}

/** Opening and accepting an invite happens before there is an account. */
@ApiTags('Admin')
@Controller('admin-invite')
export class AdminInviteController {
  constructor(private readonly team: AdminTeamService) {}

  @Public() @Get(':token')
  details(@Param('token') token: string) { return this.team.details(token); }

  @Public() @Post(':token/accept')
  accept(@Param('token') token: string, @Body() dto: AcceptDto) { return this.team.accept(token, dto); }
}
