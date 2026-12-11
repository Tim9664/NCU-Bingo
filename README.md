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
- `src/data-service.js`：Firestore repository，讀取正式點位並新增待審回報。

## Firebase 連線

- `src/firebase.js`：Firebase 專案初始化與 Google Authentication。
- `src/data-service.js`：Firestore 點位讀取及待審回報寫入。
- `firestore.rules`：Firestore 權限原型；發布前需檢視並在 Firebase Console 套用。
- `src/mock-data.js`：未實地查證的展示點位，正式頁面不會載入。

Firestore 查詢只讀取 `bins` 中 `status == "active"` 的資料。使用者可登入後送出滿溢或撤除回報；一般使用者無法讀取回報或寫入正式點位。新增點位流程需要 Firebase Storage 儲存照片，目前 Storage 尚未設定，因此送出時會提示無法完成。

首次連線時需確認 Firebase Authentication 的授權網域包含 `tim9664.github.io`，並將 `firestore.rules` 發布到專案。此目錄的 Firebase Web 設定是瀏覽器端公開設定；實際資料保護由 Security Rules 控制。地圖使用 Leaflet 與 OSM Deutschland 相容圖磚，並標示 OpenStreetMap 署名；Google Maps 按鈕會開啟外部步行導航。
