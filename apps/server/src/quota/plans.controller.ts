import { Controller, Get } from '@nestjs/common';
import { QuotaService } from './quota.service.js';

@Controller()
export class PlansController {
  constructor(private readonly quota: QuotaService) {}

  @Get('plans')
  listPlans() {
    return this.quota.listPlans();
  }
}
