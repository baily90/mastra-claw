# ---------- 构建 ----------
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter server prisma:generate
RUN pnpm --filter server build
# 只保留 server 的生产依赖，避免把整个 monorepo 的 node_modules（数百 MB）打进运行镜像
RUN pnpm --filter server deploy --prod /out

# ---------- 运行 ----------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out ./
# 迁移服务会覆盖 command（npx prisma migrate deploy），schema 在 /app/prisma
EXPOSE 3001
CMD ["node", "dist/main.js"]
