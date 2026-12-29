# Harbor Drive

**[▶ 直接在瀏覽器玩](https://play.harbor-drive.workers.dev)**　免費、免安裝、免註冊　·　[English](README.md)

開著原創超跑，穿過日本漁港小鎮，爬上山路，再衝過跨海大橋。可以用鍵盤、手把，或是**直接把手機變成方向盤**。

![漁港直線](docs/pictures/harbour.jpg)

## 特別的地方

### 📱 手機就是方向盤
掃一下 QR 碼就能開車，不用裝 App，也不用找配對選單。轉動手機就是轉向，兩隻拇指控制油門和煞車，撞到東西手機會震動。手機直接和你的電腦連線。

![手機當方向盤](docs/pictures/phone.jpg)

### 👥 四支手機，一個螢幕
每個人拿出自己的手機，掃同一個 QR 碼，選好車就能上場。最多四個人分割畫面同場比賽，可以設定圈數，賽後有名次和積分。沒有人需要另外買手把。

![四人同場](docs/pictures/party.jpg)

### 💻 舊電腦也能玩
畫質分四級，遊戲會自動選適合你電腦的那一級。「低」是為內建顯示晶片做的，「極速」是給完全沒有顯示卡的電腦。不用電競電腦、不用主機、不用下載一大包，整個遊戲不到 6 MB。

### 🎨 全部用程式碼做出來
沒有用素材包，沒有下載來的模型，也沒有圖片檔和音效檔。車子、小鎮、海、天空、材質和引擎聲，全部來自遊戲自己的程式碼，用 [three.js](https://threejs.org) 畫出來。

### 🏁 開起來的感覺
- 路面有建議行車線：綠色直接過，黃色收油，紅色重踩煞車
- 五台原創超跑，引擎、聲音和操控各不相同
- 測速點、區間測速、甩尾區，還有技巧連鎖
- 過彎失手可以倒帶
- 午後、黃昏、夜晚、清晨四種時段
- 繁體中文和英文介面

| | |
|---|---|
| ![黃昏](docs/pictures/sunset.jpg) | ![夜晚](docs/pictures/night.jpg) |

## 操作

| | 鍵盤 | 手把 |
|---|---|---|
| 油門、煞車 | ↑ ↓ 或 W S | RT、LT |
| 轉向 | ← → 或 A D | 左搖桿 |
| 手煞車 | 空白鍵 | A |
| 倒帶 | R | Y |
| 視角 | C | X |
| 全螢幕 | F | |

其他按鍵請看遊戲裡的「操作說明」。

## 下載到電腦玩

1. 安裝 [Node.js](https://nodejs.org) 22.12 以上的版本
2. 在這個頁面按 **Code → Download ZIP**，解壓縮
3. Windows 執行 `play.bat`；其他系統在資料夾裡執行 `npm ci`，再執行 `npm start`

第一次啟動會下載約 80 MB 的程式庫並建立遊戲，之後就很快。遊戲在 http://localhost:4173 。

手機要和電腦在同一個 Wi-Fi。自己架的版本用的是電腦自己做的憑證，所以手機會出現一次連線警告，按「顯示詳細資訊」再繼續即可。Windows 防火牆可能會詢問，要允許 Node.js 使用私人網路。

## 放到網路上

整個遊戲（包括手機連線）放在 Cloudflare 的免費方案。要另外架一份的話：

1. 在 Cloudflare 的 Workers & Pages 建立應用程式，連接你的 GitHub 專案，名稱要和 `wrangler.jsonc` 裡的 `name` 一樣
2. Build command 填 `npm run web`，Deploy command 填 `npx wrangler deploy`

`npm run web` 也會產生可以上傳到 itch.io 的 `release/harbor-drive-web.zip`。這類網站只能放檔案，所以要先告訴它手機去哪裡配對（PowerShell）：

```powershell
$env:ONLINE = 'https://play.harbor-drive.workers.dev'; npm run web
```

手機和電腦配對之後是直接互連，操控資料不經過伺服器。兩者在同一個 Wi-Fi 最穩；手機用行動網路時不一定連得上。

## 開發

`npm run dev` 開啟開發版（5173）。架構寫在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 授權

[MIT](LICENSE)：可以使用、修改、分享或販售，只要保留原本的版權聲明。

使用 [three.js](https://threejs.org)（MIT）、[postprocessing](https://github.com/pmndrs/postprocessing)（Zlib）和 [n8ao](https://github.com/N8python/n8ao)（CC0）。車款、地點和名稱都是虛構的，和任何車廠或其他遊戲無關。
