import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsageService {
  private pool: Pool;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    this.pool = new Pool({
      connectionString:
        this.config.get('AGENT_DATABASE_URL') || 'postgresql://mastra:mastra@localhost:5434/mastra_agent',
    });
  }

  // 每用户 token 用量（按天聚合，来自 tracing 的 model_generation span）
  async getUsagePerUser(days = 7) {
    const { rows } = await this.pool.query(
      `SELECT "resourceId" AS rid,
              to_char(date_trunc('day', "startedAt"), 'YYYY-MM-DD') AS day,
              SUM(COALESCE(("attributes"->'usage'->>'inputTokens')::int, 0)
                + COALESCE(("attributes"->'usage'->>'outputTokens')::int, 0)) AS tokens
       FROM mastra_ai_spans
       WHERE "spanType" = 'model_generation'
         AND "attributes"->'usage' IS NOT NULL
         AND "startedAt" > now() - ($1 || ' days')::interval
       GROUP BY "resourceId", day
       ORDER BY day DESC, tokens DESC`,
      [String(days)],
    );

    const ids = [...new Set(rows.map((r: any) => r.rid))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, email: true },
    });
    const emailMap = new Map(users.map((u) => [u.id, u.email]));

    const byUser = new Map<string, { email: string; totalTokens: number; days: { day: string; tokens: number }[] }>();
    for (const r of rows) {
      const email = emailMap.get(r.rid) || r.rid;
      if (!byUser.has(r.rid)) byUser.set(r.rid, { email, totalTokens: 0, days: [] });
      const u = byUser.get(r.rid)!;
      u.totalTokens += Number(r.tokens);
      u.days.push({ day: r.day, tokens: Number(r.tokens) });
    }

    const usage = [...byUser.values()].sort((a, b) => b.totalTokens - a.totalTokens);
    return { usage, days };
  }
}
