@echo off
rem 本机生产模式启动：双击即可，访问 http://localhost:3000
cd /d "%~dp0.."
if not exist data mkdir data
set NODE_ENV=production
call pnpm start
pause
