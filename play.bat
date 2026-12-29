@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 需要先安裝 Node.js 22.12 以上的版本 / Please install Node.js 22.12 or newer first: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo 第一次啟動，正在準備檔案 / First start, getting the files ready ...
  call npm ci
  if errorlevel 1 (
    echo 準備失敗，請確認網路後再試一次 / That failed. Please check the network and try again.
    pause
    exit /b 1
  )
)
echo 遊戲會在瀏覽器開啟，玩的時候不要關掉這個視窗 / The game opens in the browser. Keep this window open while you play.
call npm start
pause
