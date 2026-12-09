import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsDateString, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { FreeAccountsService } from './free-accounts.service.js';

class FreeAccountDto {
  @IsBoolean() free!: boolean;
  /** Free until this day; empty means until switched off. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsDateString() until?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(300) note?: string | null;
  /** Tell them (notification + email). On by default. */
  @IsOptional() @IsBoolean() announce?: boolean;
}

/** Admin → one account pays nothing except production work. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/billing/free-accounts')
export class FreeAccountsController {
  constructor(private readonly free: FreeAccountsService) {}

  @Get() list() { return this.free.list(); }
  @Get(':userId') state(@Param('userId') userId: string) { return this.free.state(userId); }
  @Patch(':userId') set(@Param('userId') userId: string, @Body() dto: FreeAccountDto, @CurrentUser() me: { id: string }) {
    return this.free.set(userId, me.id, dto);
  }
}
