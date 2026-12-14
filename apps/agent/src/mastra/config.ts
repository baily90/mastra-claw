import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 定位项目根目录：源码里这里是 <root>/src/mastra，打包后是 <root>/.mastra/output，
// 两者都恰好比项目根深两层，所以向上两级即可稳定拿到项目根。
const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(HERE, '..', '..');

// 工作目录：agent 的文件与命令操作都限定在这里。默认 <项目>/workspace，可用 CLAW_WORKSPACE_DIR 覆盖。
export const WORKSPACE_DIR = process.env.CLAW_WORKSPACE_DIR
  ? resolve(process.env.CLAW_WORKSPACE_DIR)
  : resolve(PROJECT_ROOT, 'workspace');

// 模型：默认 deepseek，可用 CLAW_MODEL 覆盖。
export const MODEL = process.env.CLAW_MODEL ?? 'deepseek/deepseek-v4-pro';

// 代理：外网站点抓取走这里（本地 Clash/V2Ray 等）。默认 127.0.0.1:7892，可用 CLAW_PROXY 覆盖；设为空串可禁用代理。
export const PROXY = process.env.CLAW_PROXY ?? 'http://127.0.0.1:7892';

// 数据库：agent 的记忆/消息历史，用 Postgres（与业务系统共用实例、分库）。
export const DB_URL = process.env.AGENT_DATABASE_URL ?? 'postgresql://mastra:mastra@localhost:5434/mastra_agent';

// JWT 密钥：业务系统签发、agent 验证，两者必须一致。生产环境务必覆盖。
export const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-me';
