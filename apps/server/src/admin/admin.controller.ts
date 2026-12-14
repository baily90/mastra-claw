import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AdminService } from './admin.service.js';
import { AdminGuard } from './admin.guard.js';
import { UsageService } from './usage.service.js';

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly usage: UsageService) {}

  @Post('auth/login')
  login(@Body() body: { email: string; password: string }) {
    return this.admin.login(body.email, body.password);
  }

  @Get('users')
  @UseGuards(AdminGuard)
  listUsers() {
    return this.admin.listUsers();
  }

  @Get('usage')
  @UseGuards(AdminGuard)
  listUsage() {
    return this.usage.getUsagePerUser();
  }

  @Patch('users/:id')
  @UseGuards(AdminGuard)
  updateUser(@Param('id') id: string, @Body() body: { banned?: boolean; isWhitelisted?: boolean; plan?: string; dailyTokenLimit?: number }) {
    return this.admin.updateUser(id, body);
  }

  @Get('plans')
  @UseGuards(AdminGuard)
  listPlans() {
    return this.admin.listPlans();
  }

  @Put('plans')
  @UseGuards(AdminGuard)
  updatePlans(@Body() body: { free?: number; pro?: number }) {
    return this.admin.updatePlans(body);
  }
}
