# ---------- 构建 ----------
# mastra build 会打包成自包含的 .mastra/output（含自己的 node_modules）。
FROM node:24-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter agent build

# ---------- 运行 ----------
# 直接用 Playwright 官方镜像：内置 Chromium 和全部系统依赖，
# 省掉每次构建都要 apt 安装浏览器（那一步在 CI 上要 30~40 分钟）。
# 注意：tag 要和 apps/agent/package.json 里的 playwright 版本一致。
FROM mcr.microsoft.com/playwright:v1.65.2-noble AS runtime
WORKDIR /app/apps/agent
ENV NODE_ENV=production
COPY --from=build /app/apps/agent/.mastra/output /app/apps/agent/.mastra/output

EXPOSE 4111
# 工作目录必须是 apps/agent：config.ts 会按 .mastra/output 向上两级定位 workspace，
# 即 /app/apps/agent/workspace（compose 里挂卷持久化）。
# CLAW_BROWSER_CHANNEL 留空时使用镜像内置的 Chromium（PLAYWRIGHT_BROWSERS_PATH=/ms-playwright）。
CMD ["node", ".mastra/output/index.mjs"]
