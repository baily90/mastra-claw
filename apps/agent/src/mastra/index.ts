import { Mastra } from '@mastra/core/mastra';
import { PostgresStore } from '@mastra/pg';
import { Observability, MastraStorageExporter } from '@mastra/observability';
import { DB_URL } from './config';
import { verifyToken } from './auth-verify';
import { clawAgent } from './agents/claw';
import { quotaMiddleware } from './quota-middleware';

export const mastra = new Mastra({
  bundler: {
    externals: ['playwright', 'playwright-core'],
  },
  server: {
    auth: {
      authenticateToken: (token: string) => verifyToken(token),
      mapUserToResourceId: (user) => user.id,
    },
    middleware: [
      { path: '/api/agents/claw/stream', handler: quotaMiddleware },
      { path: '/api/agents/claw/generate', handler: quotaMiddleware },
    ],
  },
  agents: { claw: clawAgent },
  storage: new PostgresStore({
    id: 'mastra-storage',
    connectionString: DB_URL,
  }),
  // 开启 tracing：span 落到 mastra 存储（mastra_ai_spans 表），供 admin 用量看板统计
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'mastra-claw',
        exporters: [new MastraStorageExporter()],
      },
    },
  }),
});
