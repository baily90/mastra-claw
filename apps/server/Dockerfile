# ---------- 构建 ----------
# pnpm monorepo：整仓拷贝，只构建 server 需要的部分
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter server prisma:generate
RUN pnpm --filter server build

# ---------- 运行 ----------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
# 迁移服务会覆盖 command（npx prisma migrate deploy），所以工作目录放在 server
WORKDIR /app/apps/server
EXPOSE 3001
CMD ["node", "dist/main.js"]
