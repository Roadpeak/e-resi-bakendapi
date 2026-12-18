import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { CommsModule } from './comms/comms.module.js';
import { AdvisorModule } from './advisor/advisor.module.js';
import { AppReleasesModule } from './app-releases/app-releases.module.js';
import { TranslateModule } from './translate/translate.module.js';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module.js';
import { InvitesModule } from './invites/invites.module.js';
import { ReelsModule } from './reels/reels.module.js';
import { LandlordModule } from './landlord/landlord.module.js';
import { ExchangeModule } from './exchange/exchange.module.js';
import { AudioGuidesModule } from './audio-guides/audio-guides.module.js';
import { ManagedListingsModule } from './managed-listings/managed-listings.module.js';
import { ServiceRequestsModule } from './service-requests/service-requests.module.js';
import { SiteModule } from './site/site.module.js';
import { TrafficModule } from './traffic/traffic.module.js';
import { SupportModule } from './support/support.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { MailModule } from './mail/mail.module.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { PropertiesModule } from './properties/properties.module.js';
import { UnitsModule } from './units/units.module.js';
import { RentListingsModule } from './rent-listings/rent-listings.module.js';
import { MediaModule } from './media/media.module.js';
import { ToursModule } from './tours/tours.module.js';
import { TwinsModule } from './twins/twins.module.js';
import { AgentsModule } from './agents/agents.module.js';
import { AmenitiesModule } from './amenities/amenities.module.js';
import { ConstructionUpdatesModule } from './construction-updates/construction-updates.module.js';
import { InquiriesModule } from './inquiries/inquiries.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { SavedPropertiesModule } from './saved-properties/saved-properties.module.js';
import { NeighborhoodsModule } from './neighborhoods/neighborhoods.module.js';
import { StaffModule } from './staff/staff.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ChatModule } from './chat/chat.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { ProductionTiersModule } from './production-tiers/production-tiers.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    AdminModule,
    InvitesModule,
    ReelsModule,
    LandlordModule,
    ExchangeModule,
    AudioGuidesModule,
    ServiceRequestsModule,
    ManagedListingsModule,
    SiteModule,
    ConfigModule.forRoot({ isGlobal: true }),
    // Drives recurring listing-fee collection.
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    PrismaModule,
    SupportModule,
    MailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    PropertiesModule,
    UnitsModule,
    RentListingsModule,
    MediaModule,
    ToursModule,
    TwinsModule,
    AgentsModule,
    AmenitiesModule,
    ConstructionUpdatesModule,
    InquiriesModule,
    BookingsModule,
    ReservationsModule,
    DocumentsModule,
    SavedPropertiesModule,
    NeighborhoodsModule,
    StaffModule,
    LeadsModule,
    NotificationsModule,
    BillingModule,
    CommsModule,
    AdvisorModule,
    AppReleasesModule,
    TranslateModule,
    ChatModule,
    AnalyticsModule,
    TrafficModule,
    ProductionTiersModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
