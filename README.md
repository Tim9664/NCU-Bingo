# NCU-Bingo

## NCU BinGo 前端原型

依《NCU BinGo 最終系統規格書》製作的原生 HTML、CSS、JavaScript 前端原型。

## 本機瀏覽

在此資料夾啟動任何靜態 HTTP 伺服器，例如：

```powershell
python -m http.server 8000
```

接著開啟 `http://localhost:8000`。使用 HTTP 伺服器是為了讓地圖套件、字型與 OSM 相容底圖可以正常載入；定位功能也需要 localhost 或 HTTPS。

## 專案分層

- `index.html`：語意化頁面結構、對話框與表單。
- `styles.css`：響應式版面、地圖標記、表單及各種狀態樣式。
- `src/app.js`：畫面呈現、篩選、定位、開放時間判斷、導航及回報流程。
- `src/data-service.js`：模擬資料存取介面；目前以 localStorage 建立待審回報，可由 Firebase repository 取代。
- `src/mock-data.js`：示範點位與示意照片。座標、文字與照片均為前端測試資料，尚未實地查證。

## 模擬服務範圍

Google 登入及回報儲存目前僅模擬於瀏覽器，不會連線 Firebase，也不會真的上傳照片。待審回報只保存在本機瀏覽器，清除網站資料即可移除。地圖使用 Leaflet 與 OSM Deutschland 相容圖磚，並標示 OpenStreetMap 署名；Google Maps 按鈕會開啟外部步行導航。
