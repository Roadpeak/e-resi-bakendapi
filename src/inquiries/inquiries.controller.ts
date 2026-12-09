import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InquiryStatus, UserRole, type User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RevealContactDto } from '../agents/dto/reveal-contact.dto.js';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import { customerId } from '../common/customer.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { CreateInquiryDto } from './dto/create-inquiry.dto.js';

class InquiryQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;
}
import { ReplyInquiryDto } from './dto/reply-inquiry.dto.js';
import { InquiriesService } from './inquiries.service.js';

@ApiTags('Inquiries')
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly service: InquiriesService) {}

  // Signed in, it goes on their account; a visitor can send one too.
  @Public()
  @UseGuards(OptionalJwtGuard)
  @Post('reveal-contact')
  @ApiOperation({ summary: 'Leave your name and number to see who handles a listing; they get the lead' })
  revealContact(@Body() dto: RevealContactDto, @CurrentUser() user: User | null) {
    return this.service.revealContact(dto, customerId(user));
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @Post()
  @ApiOperation({ summary: 'Submit an inquiry (public or authenticated)' })
  create(@Body() dto: CreateInquiryDto, @CurrentUser() user: User | null) {
    return this.service.create(dto, customerId(user));
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: list all inquiries' })
  @ApiQuery({ name: 'status', enum: InquiryStatus, required: false })
  findAll(
    @Query() query: InquiryQueryDto,
  ) {
    return this.service.findAll(query, query.status);
  }

  @Get('mine')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Authenticated user: list own inquiries' })
  findMine(
    @CurrentUser() user: User,
    @Query() pagination: PaginationDto,
  ) {
    return this.service.findMine(user, pagination);
  }

  @Get('developer')
  @Roles(UserRole.DEVELOPER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer: list inquiries on own properties/listings' })
  @ApiQuery({ name: 'status', enum: InquiryStatus, required: false })
  findForDeveloper(
    @CurrentUser() user: { id: string },
    @Query() query: InquiryQueryDto,
  ) {
    return this.service.findForDeveloper(user.id, query, query.status);
  }

  @Get('agent')
  @Roles(UserRole.AGENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Agent: inquiries that arrived through my links' })
  @ApiQuery({ name: 'status', enum: InquiryStatus, required: false })
  findForAgent(
    @CurrentUser() user: { id: string },
    @Query() query: InquiryQueryDto,
  ) {
    return this.service.findForAgent(user.id, query, query.status);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get inquiry detail (owner or developer of the property)' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.service.findOne(id, user.id, user.role);
  }

  @Post(':id/reply')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reply to an inquiry' })
  reply(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body() dto: ReplyInquiryDto,
  ) {
    return this.service.reply(id, user.id, user.role, dto);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update inquiry status (developer or admin)' })
  updateStatus(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body('status') status: InquiryStatus,
  ) {
    return this.service.updateStatus(id, user.id, user.role, status);
  }
}
