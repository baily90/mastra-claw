# ---------- 构建 ----------
# 用 Debian(glibc) 而不是 Alpine：运行时 Playwright 要开 Google Chrome，
# 官方 Chrome 没有 musl 版本，Alpine 上无法运行。
# mastra build 会打包成自包含的 .mastra/output（含自己的 node_modules）。
FROM node:24-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter agent build

# ---------- 运行 ----------
# 只拷打包产物，不拷整个 monorepo（产物自带 node_modules）
FROM node:24-bookworm-slim AS runtime
WORKDIR /app/apps/agent
ENV NODE_ENV=production
COPY --from=build /app/apps/agent/.mastra/output /app/apps/agent/.mastra/output

# 安装 Playwright 自带的 Chromium 及系统依赖（render_page 工具用）。
# 不装 Google Chrome：它没有 Linux arm64 版，Chromium 双架构都能跑。
# 配合 compose 里 CLAW_BROWSER_CHANNEL 留空，render_page 就用这个 Chromium。
# 这层比较重（几百 MB），但 render_page 依赖浏览器，不能省。
RUN ./.mastra/output/node_modules/.bin/playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*

EXPOSE 4111
# 工作目录必须是 apps/agent：config.ts 会按 .mastra/output 向上两级定位 workspace，
# 即 /app/apps/agent/workspace（compose 里挂卷持久化）。
CMD ["node", ".mastra/output/index.mjs"]
