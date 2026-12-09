@echo off
chcp 65001 >nul
rem 免费公网地址：Cloudflare 快速隧道，不需要域名、不需要公网 IP、不开端口。
rem 双击运行，窗口里会打印一个 https://xxx.trycloudflare.com 的地址，发给别人即可。
rem 注意：每次重启地址都会变；关掉这个窗口，外网就打不开了。
cd /d "%~dp0.."

if not exist tools mkdir tools
if not exist tools\cloudflared.exe (
  echo  首次运行，正在下载 cloudflared ^(约 50MB^)...
  curl -L --max-time 300 -o tools\cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
  if not exist tools\cloudflared.exe (
    echo  下载失败。手动下载后放到 tools\cloudflared.exe：
    echo  https://github.com/cloudflare/cloudflared/releases/latest
    pause
    exit /b 1
  )
)

rem 站点没起来就先提示，免得隧道指向一个死端口
curl -s -o nul --max-time 3 http://127.0.0.1:3000/healthz
if errorlevel 1 (
  echo.
  echo  [波波陈列室] 本地站点没在跑。先双击 deploy\start.bat 把网站启动，再运行本文件。
  echo.
  pause
  exit /b 1
)

echo.
echo  隧道启动中，下面出现 https://xxxx.trycloudflare.com 就是对外地址。
echo  关掉本窗口即断开。要固定地址请用 cloudflared 命名隧道 + 自己的域名。
echo.
tools\cloudflared.exe tunnel --url http://127.0.0.1:3000 --no-autoupdate
pause
