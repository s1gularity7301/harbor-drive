@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 需要先安裝 Node.js 22.12 以上的版本：https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo 第一次啟動，正在準備檔案……
  call npm ci
  if errorlevel 1 (
    echo 準備失敗，請確認網路後再試一次。
    pause
    exit /b 1
  )
)
echo 遊戲會在瀏覽器開啟。玩的時候不要關掉這個視窗。
call npm start
pause
