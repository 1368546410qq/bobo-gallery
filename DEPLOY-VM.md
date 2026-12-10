# 迁移到虚拟机 / 另一台机器

只搬两样东西：**代码**和 **`data/` 目录**。数据库、原图、派生图、会话密钥全在 `data/` 里。

## 一、要带走什么

| 东西 | 体积 | 说明 |
|---|---|---|
| 代码 | ~40 MB | `git clone` 或直接压缩目录（`node_modules`、`.next` 不用带，到新机器重装重编） |
| `data/` | **672.8 MB** | `app.db` + `blobs/` 原图 + `derived/` 缩略图与循环视频 |
| `.env.local` | 几百字节 | `ADMIN_PASSWORD` 等；**不含也没关系**，但管理员密码会重置 |

```bash
# 在旧机器上（局域网内很快）
tar -czf bobo-data.tar.gz data
scp bobo-data.tar.gz user@<虚拟机IP>:/srv/bobo/
ssh user@<虚拟机IP> 'cd /srv/bobo && tar -xzf bobo-data.tar.gz'
```

## 二、跑起来（任选一种）

### A. Docker（推荐）
```bash
git clone <你的仓库> /srv/bobo && cd /srv/bobo
cp .env.example .env.local   # 改 ADMIN_PASSWORD
docker compose up -d --build
curl http://127.0.0.1:3000/healthz   # 期望 {"ok":true}
```
镜像里已装 ffmpeg；`data/` 是挂载卷，重建容器数据不丢。

### B. 无 Docker（Linux）
```bash
sudo apt install -y ffmpeg && curl -fsSL https://get.pnpm.io/install.sh | sh -
cd /srv/bobo && pnpm install && pnpm build
PORT=3000 HOSTNAME=0.0.0.0 pnpm start
```
长期跑用 systemd：`ExecStart=/usr/bin/pnpm start`，`WorkingDirectory=/srv/bobo`，`Restart=always`。

### C. Windows 虚拟机
装 Node 24 + pnpm + ffmpeg，然后 `pnpm install && pnpm build && pnpm start`，用 NSSM 注册成服务。

## 三、公网地址（Tailscale Funnel）

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale set --hostname bobo-gallery
sudo tailscale funnel --bg 3000
sudo tailscale funnel status     # 确认 / -> proxy http://127.0.0.1:3000
```

Funnel 开关是 **tailnet 级别**的，你已经授权过，新机器不用再点。

> ⚠️ **主机名冲突**：Tailscale 里同名机器只能有一台。如果旧机器（这台 Windows）还挂着 `bobo-gallery`，新机器会被自动改名成 `bobo-gallery-1`，公网地址就变了。
> 解决：先在旧机器上 `tailscale funnel reset` 并把它的 Tailscale 退出登录（或关机），再在新机器上设同一个主机名。

## 四、切过去之后

1. 旧机器上停掉站点和隧道：`taskkill /IM node.exe /F`、`tailscale funnel reset`
2. 新机器上确认三件事：
   - `curl http://127.0.0.1:3000/healthz` → `{"ok":true}`
   - 公网 `https://bobo-gallery.<你的tailnet>.ts.net/healthz` → 200
   - 后台能登录（`/admin`，用 `.env.local` 里的密码）；**如果换了 `.env.local` 又带着旧 `data/`，密码仍是库里那个**
3. 打开首页看一眼：应该还是 215 件、封面图、合集都在

## 五、回滚

旧机器的 `data/` 别删，`.next` 别删。迁不顺利时把旧机器 `pnpm start` 一开、`tailscale funnel --bg 3000` 一跑就回到原样。

## 六、常见坑

- **只搬代码没搬 `data/`**：新站是空的，还得重新导入 209 个文件。
- **`.env.local` 里的 `DATA_DIR`**：Docker 里必须指向 `/data`（compose 已设），别写成相对路径。
- **`data/.secret` 别删**：它是会话签名与访客 IP 哈希的密钥；丢了所有人（包括你）都要重新登录，旧 IP 哈希也对不上。
- **虚拟机的文件系统大小写敏感**：Linux 上路径区分大小写，仓库里已无大小写混用，但自己加的脚本要注意。
