# Harbor Drive

**[▶ 直接在瀏覽器玩 / Play in the browser](https://harbor-drive.marcus-2002.workers.dev)**

在日本海邊漁港小鎮奔馳的賽車遊戲，用瀏覽器就能玩。五台原創超跑、一條環狀賽道，可以用鍵盤、手把，或把手機當成方向盤。

*A racing game set in a Japanese fishing port, made with three.js. It runs in the browser; the interface is in Traditional Chinese. To run your own copy on Windows, install Node.js and start `play.bat`.*

![漁港直線](docs/pictures/harbour.jpg)

## 可以玩什麼

- 單人計時、路段挑戰和技巧分數，路面有建議行車線：綠色直接過，紅色重踩煞車
- 手機當方向盤：掃 QR 碼就能連，轉動手機就是轉向
- 多人同樂：最多四個人各拿一支手機，在同一個螢幕上比賽，可以設定圈數，賽後有排名和積分
- 畫質從高到精簡，沒有獨立顯示卡的電腦也能選低畫質

## 下載到電腦玩

1. 安裝 [Node.js](https://nodejs.org) 22.12 以上的版本
2. 在這個頁面按 **Code → Download ZIP**，解壓縮
3. Windows 執行 `play.bat`；其他系統在資料夾裡執行 `npm ci`，再執行 `npm start`

第一次啟動會下載約 80 MB 的程式庫並建立遊戲，之後就很快。遊戲在 http://localhost:4173 。

手機要和電腦在同一個 Wi-Fi。掃碼後瀏覽器會出現連線警告，因為那是你自己電腦上的頁面，按「顯示詳細資訊」再繼續即可。第一次使用時，Windows 防火牆可能會詢問，要允許 Node.js 使用私人網路。

## 操作

| | 鍵盤 | 手把 |
|---|---|---|
| 油門、煞車 | ↑ ↓ 或 W S | RT、LT |
| 轉向 | ← → 或 A D | 左搖桿 |
| 手煞車 | 空白鍵 | A |
| 全螢幕 | F | |

其他按鍵請看遊戲裡的「操作說明」。

## 放到網路上

整個遊戲（包括手機連線）放在 Cloudflare 的免費方案。這個專案一更新，網站就會自動跟著更新。要另外架一份的話：

1. 在 Cloudflare 的 Workers & Pages 建立應用程式，連接你的 GitHub 專案，名稱用 `harbor-drive`
2. Build command 填 `npm run web`，Deploy command 填 `npx wrangler deploy`

`npm run web` 也會產生可以上傳到 itch.io 的 `release/harbor-drive-web.zip`。這類網站只能放檔案，手機要靠上面的網址配對，所以要先告訴它（PowerShell）：

```powershell
$env:ONLINE = 'https://harbor-drive.marcus-2002.workers.dev'; npm run web
```

手機和電腦配對之後是直接互連，操控資料不經過伺服器。兩者在同一個 Wi-Fi 最穩；手機用行動網路時不一定連得上。

## 開發

`npm run dev` 開啟開發版（5173）。架構寫在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

使用 [three.js](https://threejs.org)（MIT）、[postprocessing](https://github.com/pmndrs/postprocessing)（Zlib）和 [n8ao](https://github.com/N8python/n8ao)（CC0）。
