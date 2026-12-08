import { Module } from '@nestjs/common';
import { AdminAdvisorController, AdvisorController } from './advisor.controller.js';
import { AdvisorService } from './advisor.service.js';

@Module({ controllers: [AdvisorController, AdminAdvisorController], providers: [AdvisorService] })
export class AdvisorModule {}
