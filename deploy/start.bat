@echo off
chcp 65001 >nul
rem 本机生产模式启动：双击即可，访问 http://localhost:3000
cd /d "%~dp0.."
if not exist data mkdir data
set NODE_ENV=production

rem 端口被占用时给一句人话，而不是甩一堆 EADDRINUSE 堆栈
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo  [波波陈列室] 端口 3000 已经被别的进程占用了，通常是已经有一个实例在跑。
  echo.
  echo  先试试直接打开： http://localhost:3000
  echo  如果不是陈列室，查占用者： netstat -ano ^| findstr ":3000"
  echo  然后 taskkill /PID ^<那个PID^> /F 再回到这里启动。
  echo.
  pause
  exit /b 1
)

call pnpm start
pause
