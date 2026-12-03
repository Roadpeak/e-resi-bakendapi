import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { ToursController } from './tours.controller.js';
import { TourUpkeepService } from './tour-upkeep.service.js';
import { ToursService } from './tours.service.js';

@Module({
  imports: [MediaModule],
  controllers: [ToursController],
  providers: [ToursService, TourUpkeepService],
})
export class ToursModule {}
