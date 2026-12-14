# 部署到阿里云 ECS（GitHub Actions + Docker）

部署链路和 mall 项目一致：**GitHub Actions 构建镜像 → 推送阿里云 ACR → SSH 到 ECS 用 docker compose 拉取并启动**。ECS 上只拉镜像，不做编译。

## 组件与端口

ECS 上已有宿主 nginx 占用 `80/443`（app.yanlong.ltd 走它），且 `8080/8081/9000` 已被其他项目占用，所以容器端口都错开并只绑 `127.0.0.1`，统一由宿主 nginx 做 HTTPS 入口。

| 容器 | 说明 | 宿主端口（127.0.0.1） |
| --- | --- | --- |
| `web` | 前端 nginx，反代 `/api`→agent、`/auth` `/files` `/quota` `/plans`→server | `8082` |
| `admin` | 管理端 nginx，反代 `/admin`→server | `8083` |
| `agent` | Mastra agent（聊天、SSE 流式） | 不暴露 |
| `server` | NestJS 业务后端（账号、文件、配额） | 不暴露 |
| `db` | PostgreSQL 16 + pgvector | 不暴露 |
| `minio` | 对象存储，浏览器经 `claw-storage.yanlong.ltd` 访问 | `9002` / 控制台 `9003` |

数据卷：`pgdata`、`miniodata`、`agent-workspace`（agent 的文件/命令工作目录，务必持久化）。

## 1. 准备 ACR

1. 阿里云容器镜像服务 ACR → 个人实例 → 创建命名空间，例如 `mastra-claw`。
2. 记录专属 Registry 地址，形如 `crpi-xxxxxxxx.cn-shanghai.personal.cr.aliyuncs.com`。
3. 在「访问凭证」里设置固定密码，得到用户名和密码（GitHub 里用）。

不需要手动建镜像仓库，第一次 `docker push` 会自动创建 `mastra-server` / `mastra-agent` / `mastra-web` / `mastra-admin` 四个仓库。

## 2. 准备 ECS

安全组放行：`22`（SSH）、`80`、`443`。容器端口都绑在回环地址上，不需要对公网放行。

```bash
# 安装 Docker + compose 插件（阿里云 Linux 可用官方脚本或 dnf/yum 安装 docker-ce）
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
docker compose version

# 建部署目录
mkdir -p /srv/mastra-claw/deploy
```

在本地仓库把模板复制成生产配置并改好，然后连同 compose 文件一起上传（CI 只更新镜像，不会覆盖这两个文件）：

```bash
cp .env.prod.example .env.prod
vim .env.prod

scp docker-compose.prod.yml root@<ecs-ip>:/srv/mastra-claw/
scp deploy/postgres-init.sql root@<ecs-ip>:/srv/mastra-claw/deploy/
scp .env.prod root@<ecs-ip>:/srv/mastra-claw/.env.prod
chmod 600 /srv/mastra-claw/.env.prod   # 在 ECS 上执行
```

`.env.prod` 至少确认这几项：

- `REGISTRY`：ACR 地址 + 命名空间，如 `crpi-xxx.cn-shanghai.personal.cr.aliyuncs.com/mastra-claw`
- `POSTGRES_PASSWORD` 与 `DATABASE_URL` / `AGENT_DATABASE_URL` 里的密码一致
- `JWT_SECRET`：server 与 agent 必须相同（agent 校验 server 签发的 token）
- `DEEPSEEK_API_KEY` 等模型密钥
- `MINIO_ENDPOINT=minio`：容器内网访问对象存储
- `MINIO_PUBLIC_ENDPOINT=claw-storage.yanlong.ltd`、`MINIO_PUBLIC_PORT=443`、`MINIO_PUBLIC_USE_SSL=true`：给浏览器的 presigned URL 走 HTTPS，避免混合内容
- `CLAW_PROXY` 留空（生产没有本地代理）
- `CLAW_BROWSER_CHANNEL` 留空（用镜像内置 Chromium）
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`：管理后台登录账号

> 数据库初始化脚本只在 `pgdata` 卷第一次创建时执行（会建 `mastra_agent` 库）。如果卷已存在但缺库，手动执行：
> `docker compose exec db psql -U mastra -d postgres -c 'CREATE DATABASE mastra_agent;'`

## 3. 配置 GitHub Secrets

仓库 → Settings → Secrets and variables → Actions，新增：

| Secret | 值 |
| --- | --- |
| `ACR_HOST` | `crpi-xxx.cn-shanghai.personal.cr.aliyuncs.com`（只到 host，不带命名空间） |
| `ACR_NAMESPACE` | `mastra-claw` |
| `ACR_USER` | ACR 访问凭证用户名 |
| `ACR_PASS` | ACR 访问凭证密码 |
| `ECS_HOST` | ECS 公网 IP |
| `ECS_SSH_KEY` | 登录 ECS 的私钥全文（`-----BEGIN ...`） |

用密码登录的话，把 workflow 里 `key:` 换成 `password: ${{ secrets.ECS_PASSWORD }}` 并新增 `ECS_PASSWORD`。

ECS 的 SSH 公钥要事先放进 `~/.ssh/authorized_keys`。

## 4. 首次部署

推到 `main`（或在 Actions 页面手动 Run workflow）：

```bash
git push origin main
```

Workflow 会：构建 4 个镜像 → 推 ACR（tag 为 commit SHA）→ SSH 到 ECS → `docker compose pull && up -d`。

验证：

```bash
ssh root@<ecs-ip>
cd /srv/mastra-claw
export IMAGE_TAG=<最新 commit SHA>
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f migrate   # 迁移跑了没
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f agent
```

访问：

- 用户端：`https://claw.yanlong.ltd`（先完成第 6 节域名/证书）
- 管理端：`http://127.0.0.1:8083` 仅本机，需要时用 SSH 隧道：
  `ssh -L 8083:127.0.0.1:8083 root@<ecs-ip>`，本地开 `http://localhost:8083`
- MinIO 控制台：同上，隧道转发 `127.0.0.1:9003`

## 5. 日常更新

```bash
git push origin main
```

不需要登录 ECS。想回滚时，在 ECS 上把 `IMAGE_TAG` 设成旧 commit SHA 再 `up -d`：

```bash
cd /srv/mastra-claw
export IMAGE_TAG=<旧 SHA>
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d
```

## 6. 域名 + HTTPS（claw.yanlong.ltd）

参照现有 `app.yanlong.ltd` 的做法：DNS 指向同一台 ECS，宿主 nginx 反代到容器，certbot 管证书。

### 6.1 加 DNS 记录

阿里云 DNS 里给 `yanlong.ltd` 加三条 A 记录，都指向 ECS 公网 IP（与 `app.yanlong.ltd` 的记录值相同）：

| 主机记录 | 类型 | 用途 |
| --- | --- | --- |
| `claw` | A | 用户端 |
| `claw-admin` | A | 管理端 |
| `claw-storage` | A | 对象存储（图片/附件） |

`yanlong.ltd` 已完成 ICP 备案（`app.yanlong.ltd` 在用即可），二级域名不用重新备案。生效后确认：

```bash
dig +short claw.yanlong.ltd claw-storage.yanlong.ltd
```

### 6.2 配置宿主 nginx

仓库里的 [deploy/nginx/mastra-claw.conf](deploy/nginx/mastra-claw.conf) 已按这台服务器的情况写好（`claw`→`127.0.0.1:8082`，`claw-admin`→`127.0.0.1:8083`，`claw-storage`→`127.0.0.1:9002`）：

```bash
scp deploy/nginx/mastra-claw.conf root@<ecs-ip>:/etc/nginx/conf.d/mastra-claw.conf

# ECS 上
nginx -t && systemctl reload nginx
```

此时 `http://claw.yanlong.ltd` 应该已经能打开页面（先确认容器已启动）。

### 6.3 申请证书

沿用现有的 certbot（没装的话 `apt install -y certbot python3-certbot-nginx`）：

```bash
certbot --nginx -d claw.yanlong.ltd -d claw-admin.yanlong.ltd -d claw-storage.yanlong.ltd --redirect
nginx -t && systemctl reload nginx
```

certbot 会像 `app.yanlong.ltd` 一样，自动在 `mastra-claw.conf` 里补 `listen 443 ssl`、证书路径和 80→443 跳转。

### 6.4 验证

```bash
curl -I https://claw.yanlong.ltd
```

浏览器里再确认三件事：

1. `https://claw.yanlong.ltd` 正常打开，地址栏是 HTTPS。
2. `https://claw-admin.yanlong.ltd` 能打开管理端登录页。
3. 上传图片后，图片地址是 `https://claw-storage.yanlong.ltd/...`（不能是 `http://`，否则会被浏览器拦截）。
4. 聊天回复是逐字流式出现（外层 nginx 已配 `proxy_buffering off`）。

> 这份 nginx 配置只在服务器上维护一次，CI 不会覆盖（certbot 会改写该文件）。
> 建议给管理端加 IP 白名单：新建 `/etc/nginx/snippets/admin-only.conf`（`allow 你的IP; deny all;`），
> 然后取消 `claw-admin` server 块里 `include` 那行的注释。

## 常见坑

1. **HTTPS 页面里图片/文件打不开**：这是混合内容。presigned URL 必须也是 HTTPS，确认 `.env.prod` 里 `MINIO_PUBLIC_ENDPOINT=claw-storage.yanlong.ltd`、`MINIO_PUBLIC_PORT=443`、`MINIO_PUBLIC_USE_SSL=true`，并且 `claw-storage` 域名证书已签好。nginx 反代 MinIO 时必须 `proxy_set_header Host $host`，否则签名校验失败（返回 403 SignatureDoesNotMatch）。
2. **端口冲突**：这台 ECS 上 `8080/8081/9000` 已被 mall 等项目占用，所以本项目的默认宿主端口是 `8082/8083/9002/9003`。改 `.env.prod` 的 `WEB_PORT` / `MINIO_HOST_PORT` 时，记得同步改 `deploy/nginx/mastra-claw.conf` 里的 `proxy_pass`。
3. **聊天没有流式输出**：`apps/web/nginx.conf` 里 `/api/` 已关闭 `proxy_buffering`，改配置后要重新构建 `web` 镜像。
4. **agent 外网访问超时**：确认 `.env.prod` 里 `CLAW_PROXY=` 为空；默认值 `127.0.0.1:7892` 是本地代理，生产不可用。
5. **图片分析工具缩图失败**：`describe-image` 用 macOS 的 `sips` 缩图，Linux 上会走 catch 用原图，功能不受影响，只是请求体更大。后续可换成 `sharp`。
6. **更新不会自动清旧镜像**：`IMAGE_TAG` 是 SHA，旧 tag 会留在 ECS。定期清理：
   `docker image prune -a --filter "until=168h"`（只删 7 天前的未使用镜像）。
7. **agent 的工作区不持久**：`agent-workspace` 卷必须挂载，否则重新部署会丢用户文件。
8. **首次启动顺序**：`migrate` 会自动跑 `prisma migrate deploy`，若 server 起不来先看 migrate 日志。
