import { forwardRef, Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { AdminLandlordController, LandlordController } from './landlord.controller.js';
import { LandlordService } from './landlord.service.js';

@Module({
  imports: [forwardRef(() => AdminModule), BillingModule],
  controllers: [LandlordController, AdminLandlordController],
  providers: [LandlordService],
  exports: [LandlordService],
})
export class LandlordModule {}
