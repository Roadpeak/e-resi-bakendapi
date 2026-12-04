import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { BookingStatus, UserRole, type User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard.js';
import { customerId } from '../common/customer.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { BookingsService } from './bookings.service.js';

class BookingQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}

@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  // Signed in, it goes on their account; a visitor can send one too.
  @Public()
  @UseGuards(OptionalJwtGuard)
  @Post()
  @ApiOperation({ summary: 'Book a property viewing (public or authenticated)' })
  create(@Body() dto: CreateBookingDto, @CurrentUser() user: User | null) {
    return this.service.create(dto, customerId(user));
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: list all bookings' })
  @ApiQuery({ name: 'status', enum: BookingStatus, required: false })
  findAll(
    @Query() query: BookingQueryDto,
  ) {
    return this.service.findAll(query, query.status);
  }

  @Get('mine')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Authenticated user: list own bookings' })
  findMine(
    @CurrentUser() user: User,
    @Query() pagination: PaginationDto,
  ) {
    return this.service.findMine(user, pagination);
  }

  @Get('developer')
  @Roles(UserRole.DEVELOPER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer: list bookings for own properties' })
  @ApiQuery({ name: 'status', enum: BookingStatus, required: false })
  findForDeveloper(
    @CurrentUser() user: { id: string },
    @Query() query: BookingQueryDto,
  ) {
    return this.service.findForDeveloper(user.id, query, query.status);
  }

  @Get('agent')
  @Roles(UserRole.AGENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Agent: viewings that arrived through my links' })
  @ApiQuery({ name: 'status', enum: BookingStatus, required: false })
  findForAgent(
    @CurrentUser() user: { id: string },
    @Query() query: BookingQueryDto,
  ) {
    return this.service.findForAgent(user.id, query, query.status);
  }

  @Patch(':id/status')
  // AGENT is here for one narrow case the service enforces: an agent may
  // move only bookings attributed to their own links — the viewings they run.
  @Roles(UserRole.DEVELOPER, UserRole.AGENT, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Developer/Agent/Admin: confirm, complete, or no-show a booking' })
  updateStatus(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
    @Body('status') status: BookingStatus,
    @Body('meetingUrl') meetingUrl?: string,
  ) {
    return this.service.updateStatus(id, user.id, user.role, status, meetingUrl);
  }

  @Patch(':id/cancel')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel a booking (owner, developer, or admin)' })
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.service.cancel(id, user.id, user.role);
  }
}
