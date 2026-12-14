# mastra-claw

一个基于 [Mastra](https://mastra.ai) 的"简化版 OpenClaw"：通用本地智能体，能读写文件、执行命令、生成代码、启动服务、抓取网页并生成类似页面，最后把结果预览出来。

## 能力

- **文件系统**：读 / 写 / 编辑 / 列出 / 删除 / 建目录 / 搜索 / 打补丁（限定在工作目录内）
- **命令执行**：shell 命令、读取进程输出、杀掉进程（可启动服务、装依赖、跑脚本）
- **网页抓取**：抓取任意网页文本
- **预览**：把生成的 HTML/CSS/JS 用本地静态服务器跑起来，返回 http://localhost URL

## 目录结构

\`\`\`
src/mastra/
  index.ts                 # Mastra 入口
  config.ts                # 工作目录 / 模型配置
  agents/claw.ts           # 主 agent
  tools/serve-preview.ts   # 预览工具
workspace/                 # agent 的工作目录（生成的文件都在这里）
\`\`\`

## 快速开始

1. 装依赖：\`npm install\`
2. 配 key：把 \`.env.example\` 复制成 \`.env\`，填入 \`DEEPSEEK_API_KEY\`
3. 启动：\`npm run dev\`
4. 在 Mastra Playground / API 里跟 \`claw\` 对话

## 验收用例：参考网站 → 生成类似网页

对 \`claw\` 说：

> 参考 https://example.com 的风格，帮我生成一个类似的单页，放在 workspace/index.html，并预览给我看。

它会：抓取参考页 → 分析布局/配色/字体 → 写原创 HTML/CSS → 用 serve_preview 起服务 → 返回预览 URL。

## 配置

- \`CLAW_WORKSPACE_DIR\`：覆盖工作目录（默认 \`<项目>/workspace\`）
- \`CLAW_MODEL\`：覆盖模型（默认 \`deepseek/deepseek-v4-pro\`）

## 安全

- 删除文件默认需要审批
- 写 / 编辑已有文件前必须先读
- 所有文件与命令操作都限定在工作目录内
