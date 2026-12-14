import { Injectable, NotFoundException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { PLAN_KEYS, DEFAULT_PLANS } from '../plans.js';

@Injectable()
export class AdminService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  async onModuleInit() {
    await this.seedDefaultAdmin();
    await this.seedPlanDefaults();
  }

  private async seedDefaultAdmin() {
    const email = this.config.get('ADMIN_EMAIL') || 'admin@mastra-claw.local';
    const password = this.config.get('ADMIN_PASSWORD') || 'admin123';
    const exists = await this.prisma.admin.findUnique({ where: { email } });
    if (!exists) {
      await this.prisma.admin.create({ data: { email, passwordHash: hashPassword(password) } });
      console.log('[admin] 已创建默认管理员:', email);
    }
  }

  // 档位默认 dailyLimit：缺省时写入默认值
  private async seedPlanDefaults() {
    for (const [plan, key] of Object.entries(PLAN_KEYS)) {
      const exists = await this.prisma.setting.findUnique({ where: { key } });
      if (!exists) {
        await this.prisma.setting.create({
          data: { key, value: String(DEFAULT_PLANS[plan as keyof typeof DEFAULT_PLANS]) },
        });
      }
    }
  }

  async login(email: string, password: string) {
    const admin = await this.prisma.admin.findUnique({ where: { email } });
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      throw new UnauthorizedException('邮箱或密码错误');
    }
    const token = this.jwt.sign({ email: admin.email, sub: admin.id, role: 'admin' });
    return { token, admin: { id: admin.id, email: admin.email } };
  }

  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, email: true, name: true, plan: true, dailyTokenLimit: true,
        usedTokensToday: true, quotaDate: true, banned: true, isWhitelisted: true,
        createdAt: true, updatedAt: true,
      },
    });
    return { users };
  }

  async listPlans() {
    const [free, pro] = await Promise.all([
      this.prisma.setting.findUnique({ where: { key: PLAN_KEYS.free } }),
      this.prisma.setting.findUnique({ where: { key: PLAN_KEYS.pro } }),
    ]);
    return {
      free: Number(free?.value ?? DEFAULT_PLANS.free),
      pro: Number(pro?.value ?? DEFAULT_PLANS.pro),
    };
  }

  async updatePlans(plans: { free?: number; pro?: number }) {
    if (plans.free != null) {
      await this.prisma.setting.upsert({
        where: { key: PLAN_KEYS.free },
        update: { value: String(plans.free) },
        create: { key: PLAN_KEYS.free, value: String(plans.free) },
      });
    }
    if (plans.pro != null) {
      await this.prisma.setting.upsert({
        where: { key: PLAN_KEYS.pro },
        update: { value: String(plans.pro) },
        create: { key: PLAN_KEYS.pro, value: String(plans.pro) },
      });
    }
    return this.listPlans();
  }

  async updateUser(id: string, data: { banned?: boolean; isWhitelisted?: boolean; plan?: string; dailyTokenLimit?: number }) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const patch: Record<string, unknown> = {};
    if (typeof data.banned === 'boolean') patch.banned = data.banned;
    if (typeof data.isWhitelisted === 'boolean') patch.isWhitelisted = data.isWhitelisted;
    if (data.plan === 'free' || data.plan === 'pro') patch.plan = data.plan;
    if (data.dailyTokenLimit != null && data.dailyTokenLimit >= 0) patch.dailyTokenLimit = Math.floor(data.dailyTokenLimit);
    await this.prisma.user.update({ where: { id }, data: patch });
    return this.listUsers();
  }
}
