import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { QuotaService } from './quota.service.js';
import { QuotaController } from './quota.controller.js';
import { PlansController } from './plans.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [QuotaController, PlansController],
  providers: [QuotaService],
})
export class QuotaModule {}
