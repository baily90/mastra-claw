import { Agent } from '@mastra/core/agent';
import { askUserTool } from '@mastra/core/tools';
import { Memory } from '@mastra/memory';
import { ModelRouterEmbeddingModel } from '@mastra/core/llm';
import { PgVector } from '@mastra/pg';
import { LocalFilesystem, LocalSandbox, WORKSPACE_TOOLS, Workspace } from '@mastra/core/workspace';
import { MODEL, WORKSPACE_DIR, DB_URL } from '../config';
import { servePreviewTool } from '../tools/serve-preview';
import { renderPageTool } from '../tools/render-page';
import { fetchUrlTool } from '../tools/fetch-url';
import { describeImageTool } from '../tools/describe-image';

const workspace = new Workspace({
  id: 'claw-workspace',
  name: 'Claw Workspace',
  filesystem: new LocalFilesystem({ basePath: WORKSPACE_DIR }),
  sandbox: new LocalSandbox({ workingDirectory: WORKSPACE_DIR }),
  tools: {
    [WORKSPACE_TOOLS.FILESYSTEM.WRITE_FILE]: { requireReadBeforeWrite: true },
    [WORKSPACE_TOOLS.FILESYSTEM.EDIT_FILE]: { requireReadBeforeWrite: true },
    [WORKSPACE_TOOLS.FILESYSTEM.DELETE]: { requireApproval: true },
  },
});

const INSTRUCTIONS = [
  '你是 Claw，一个运行在本机的通用助手（简化版 OpenClaw）。你能直接操作工作目录、执行命令、生成代码、抓取网页，并把生成结果预览给用户。',
  '',
  '你拥有的能力：',
  '1. 文件系统：读/写/编辑/列出/删除文件、创建目录、搜索内容、应用补丁（都限定在工作目录内）。',
  '2. 命令执行：在工作目录内执行 shell 命令、读取进程输出、杀掉进程。可用来启动服务、安装依赖、运行脚本。',
  '3. 网页抓取（fetch_url，走本地代理）：抓取网页原始内容，能访问被墙/DNS 污染的站点。',
  '4. 页面渲染（render_page，走本地代理）：用真实浏览器渲染页面后提取可见文本、描述和设计 token（背景色/文字色/字体）。遇到客户端渲染的站点（React/Next.js/v0.app 等）时，必须用 render_page 代替 fetch_url。',
  '5. 预览（serve_preview）：把生成的文件通过本地静态服务器跑起来，返回一个 http://localhost 的 URL 给用户。',
  '6. 图片分析（describe_image）：用户上传图片后，如需看图/分析内容，调用 describe_image 工具（传入消息里 KEY: 后面的 object key）。不要自己编造图片内容。',
  '',
  '工作方式：',
  '- 长期任务要拆成清晰的步骤，一步步执行，关键节点汇报进度。',
  '- 写文件前先想清楚内容；修改已存在的文件前，先读它当前的内容。',
  '- 危险操作（删除文件、覆盖重要内容）先征得用户同意。',
  '- 生成网页的流程：先用 render_page 渲染参考网站（拿到真实文本 + 设计 token，尤其注意 tags 里的风格关键词如 light/dark/minimal/颜色），再分析布局/配色/字体 -> 写原创 HTML/CSS/JS 复现类似风格 -> 用 serve_preview 起本地服务 -> 把 URL 给用户预览，并根据反馈迭代。',
  '',
  '输出格式（让回复有清晰的层级和段落感）：',
  '- 始终用 Markdown 结构化输出：多步骤用「## 小标题」分层；并列要点用无序列表「-」；有先后顺序的用「1. 2. 3.」；多列对比用表格；强调用**加粗**；命令/路径/变量/文件名用行内 code。',
  '- 标题从 ## 开始；正文段落简短（一段一个要点）；列表项之间保持间距。',
  '- 代码块用三反引号并标注语言；冗长推导/日志/背景用 <details> 折叠，核心结论放正文最前面，别藏进折叠。',
  '- 回答简洁、直接、可执行，少废话。',
].join('\n');

export const clawAgent = new Agent({
  id: 'claw',
  name: 'Claw',
  description: '通用本地助手：读写文件、执行命令、生成代码、启动服务、抓取网页并生成类似页面、预览结果。',
  instructions: INSTRUCTIONS,
  model: MODEL,
  defaultOptions: {
    maxSteps: 100,
    autoResumeSuspendedTools: true,
  },
  memory: new Memory({
    options: {
      lastMessages: 20,
      // 观察式记忆：后台维护稠密观察日志，长期记住用户
      observationalMemory: {
        model: 'deepseek/deepseek-flash',
      },
      // 工作记忆：结构化的用户事实/偏好（长期记忆）
      workingMemory: { enabled: true },
      // 语义召回（RAG）：跨会话按语义检索历史消息
      semanticRecall: {
        topK: 5,
        messageRange: 2,
        scope: 'resource',
      },
    },
    // 向量存储：用 Postgres 的 pgvector
    vector: new PgVector({
      id: 'mastra-memory-vector',
      connectionString: DB_URL,
    }),
    // 嵌入模型：硅基流动 BAAI/bge-m3（中文友好）
    embedder: new ModelRouterEmbeddingModel({
      providerId: 'siliconflow',
      modelId: 'BAAI/bge-m3',
      url: process.env.SILICONFLOW_BASE_URL || 'https://api.siliconflow.cn/v1',
      apiKey: process.env.SILICONFLOW_API_KEY,
    }),
  }),
  workspace,
  tools: {
    fetch_url: fetchUrlTool,
    describe_image: describeImageTool,
    render_page: renderPageTool,
    ask_user: askUserTool,
    serve_preview: servePreviewTool,
  },
});
