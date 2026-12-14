import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { QuotaService } from './quota.service.js';

@Controller('quota')
export class QuotaController {
  constructor(private readonly quota: QuotaService) {}

  @Post('consume')
  @UseGuards(JwtAuthGuard)
  consume(@Req() req: any, @Body() body: { tokens?: number }) {
    return this.quota.consume(req.user.sub, body?.tokens || 0);
  }

  @Post('check')
  @UseGuards(JwtAuthGuard)
  check(@Req() req: any, @Body() body: { tokens?: number }) {
    return this.quota.check(req.user.sub, body?.tokens || 0);
  }
}
