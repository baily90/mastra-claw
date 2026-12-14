import { ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PLAN_KEYS, DEFAULT_PLANS } from '../plans.js';

function todayStr(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

@Injectable()
export class QuotaService {
  constructor(private prisma: PrismaService) {}

  // 发消息前扣减 token 配额；返回剩余 token（-1 表示不限）
  async consume(userId: string, tokens: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.banned) throw new ForbiddenException('账号已被封禁');
    if (user.isWhitelisted) return { ok: true, remaining: -1, unlimited: true, plan: user.plan };

    const today = todayStr();
    let used = user.usedTokensToday;
    if (user.quotaDate !== today) used = 0; // 跨天重置

    const cost = Math.max(0, Math.floor(tokens || 0));
    if (used + cost > user.dailyTokenLimit) {
      throw new HttpException(`今日 token 额度已用完（${user.dailyTokenLimit}）`, 429);
    }

    used += cost;
    await this.prisma.user.update({
      where: { id: userId },
      data: { usedTokensToday: used, quotaDate: today },
    });
    return { ok: true, remaining: user.dailyTokenLimit - used, unlimited: false, plan: user.plan, used, limit: user.dailyTokenLimit };
  }

  // 只查不扣：供前端预检（真正扣减在 agent middleware 的 /quota/consume）
  async check(userId: string, tokens: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.banned) throw new ForbiddenException('账号已被封禁');
    if (user.isWhitelisted) return { allowed: true, remaining: -1, unlimited: true, plan: user.plan };

    const today = todayStr();
    const used = user.quotaDate !== today ? 0 : user.usedTokensToday;
    const cost = Math.max(0, Math.floor(tokens || 0));
    return { allowed: used + cost <= user.dailyTokenLimit, remaining: user.dailyTokenLimit - used, limit: user.dailyTokenLimit, used, plan: user.plan };
  }

  // 档位介绍（公开）
  async listPlans() {
    const [free, pro] = await Promise.all([
      this.prisma.setting.findUnique({ where: { key: PLAN_KEYS.free } }),
      this.prisma.setting.findUnique({ where: { key: PLAN_KEYS.pro } }),
    ]);
    return { free: Number(free?.value ?? DEFAULT_PLANS.free), pro: Number(pro?.value ?? DEFAULT_PLANS.pro) };
  }
}
