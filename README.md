# 波波陈列室

把群聊里的图片、GIF、视频当博物馆标本陈列起来的小站：访客免登录投稿 → 全部进审核队列 → 管理员通过后才公开。

## 现在就能跑

```bash
pnpm install
cp .env.example .env.local   # 改 ADMIN_PASSWORD
pnpm db:migrate              # 建表 + 落地管理员账号
pnpm dev                     # http://localhost:3000
```

首次导入那 209 个原件：

```bash
pnpm import "C:/Users/dujiacheng/Documents/AIO8/PushIM/im.aio7.com/C1116/custom_images_C1116/波"
```

脚本按 sha256 幂等，重跑不会重复；源目录只读，绝不会被改动。

## 谁在用什么

| 入口 | 说明 |
|---|---|
| `/` | 作品墙（justified 瀑布流），标签与合集筛选 |
| `/item/<id>` | 可分享的详情页，带 OG 图 |
| `/upload` | 访客上传，免登录，提交后进待审队列 |
| `/admin` | 待审队列：通过 / 驳回 |
| `/admin/items` | 全部条目：隐藏 / 删除（软删 + 删盘 + 审计） |
| `/admin/audit` | 审核与删除留痕 |

## 怎么发布

### R1 本机生产模式（当天可用）

```bash
pnpm build && pnpm start      # http://localhost:3000
# 或者双击 deploy\start.bat
```

想开机自启，用 [NSSM](https://nssm.cc/) 把这个 bat 注册成服务：

```bat
nssm install BoboGallery "D:\projects\波波陈列室\deploy\start.bat"
nssm set BoboGallery AppDirectory "D:\projects\波波陈列室"
nssm start BoboGallery
```

### R2 局域网 / 同一 WiFi

```bash
set HOSTNAME=0.0.0.0
pnpm start
```

放行端口（管理员 PowerShell）：

```bat
netsh advfirewall firewall add rule name="BoboGallery" dir=in action=allow protocol=TCP localport=3000
```

手机访问 `http://<这台机器的内网IP>:3000`。会话 Cookie 的 `Secure` 标志按请求协议自动判定（http 不加、https 加），所以内网 HTTP 也能正常登录。

### R3 公网

**3a · 冻结地址（Tailscale Funnel，免费、免域名、地址永久不变）**

```bash
tailscale set --hostname bobo-gallery   # 只改一次，机器名即子域名
tailscale funnel --bg 3000              # 首次需在浏览器里授权 Funnel（每个 tailnet 一次）
tailscale funnel status                 # 确认 / -> proxy http://127.0.0.1:3000
```

地址形如 `https://bobo-gallery.<你的tailnet>.ts.net`，HTTPS 证书自动签发，不用买域名、不用开路由器端口。

**前提（很容易踩）**：Funnel 是反向代理，不是托管。本机 3000 端口必须一直有 `pnpm start` 在跑；
电脑关机或睡眠，这个地址就是 502。想让它在重启后自己恢复，用 NSSM 把 `deploy\start.bat` 注册成服务。

**3a-0 · 最省事的临时地址（免费、不需要域名、不开端口）**

双击 `deploy\tunnel.bat`，窗口里会打印一个 `https://xxxx.trycloudflare.com` 地址，直接发人即可。

- 首次运行会自动下载 `cloudflared.exe` 到 `tools/`（已 gitignore）。
- 地址每次重启都会变；关掉窗口外网就断。
- 国内访问 trycloudflare.com 有时不稳，稳不了就换下面的命名隧道或国内内网穿透。

**3a · Cloudflare Tunnel（推荐先走，不用公网 IP、不用开端口、自动 HTTPS）**

```bash
cloudflared tunnel login
cloudflared tunnel create bobo-gallery
cloudflared tunnel route dns bobo-gallery gallery.example.com
cloudflared tunnel run --url http://127.0.0.1:3000 bobo-gallery
```

**3b · 云主机 + Docker + Caddy（自带证书）**

```bash
# 改 deploy/Caddyfile 里的域名，然后：
docker compose up -d --build
curl https://你的域名/healthz
```

`data/` 是挂载卷，容器重建数据不丢。镜像内已装 ffmpeg，GIF/视频转码可用。

## 换存储 / 换数据库

- 存储：实现 `src/lib/storage.ts` 里的 `StorageDriver` 接口（S3 / R2 / OSS），换掉导出的 `storage` 即可，业务代码不用动。
- 数据库：Drizzle 换 driver 与连接串（Postgres / MySQL），schema 里的 sqlite 类型改对应方言即可。

## 备份与恢复

```bash
pnpm tsx scripts/backup.ts        # → backups/bobo-<时间戳>.tar.gz
```

恢复：停站 → 删掉 `data/` → 把 tar.gz 解开到同级目录 → 启动。数据库、原图、派生图都在里面。

## 环境变量

见 `.env.example`。几个要点：

- `ADMIN_PASSWORD`：只在首次启动建号时使用，之后改密码走管理页或直接改库。
- `APP_SECRET`：会话签名与访客 IP 哈希的密钥；留空会自动生成到 `data/.secret`。
- `COOKIE_SECURE`：生产 HTTPS 保持 true；局域网 HTTP 必须设 false。
- `DATA_DIR`：所有落盘数据都在这里，改它就能整体搬家。

## 结构

```
src/lib/media/ingest.ts   唯一写入路径：嗅探 → sha256 → 探测 → 派生 → 入库
src/lib/media/serve.ts    唯一读取路径：审核态检查 + Range + 缓存头
src/lib/query.ts          公开站查询（游标分页）
src/lib/auth.ts           Cookie 会话（jose HS256）
scripts/import.ts         批量导入，按 sha256 幂等
drizzle/                  迁移文件（启动时自动应用）
data/                     blobs/ 原图、derived/ 派生、app.db
```

## 已知取舍

- 单管理员账号；多管理员需引入 better-auth（表的预留位置在 `admin_users`）。
- 手机 HEIC 不支持，前端会提示转 JPG。
- 公开路由对任何非 approved 的内容一律 404，审核隔离不靠前端。