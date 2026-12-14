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
- `src/data-service.js`：Firestore repository，讀取正式點位、新增待審回報並上傳新增點位照片。
- `src/firebase.js`：Firebase 專案初始化、Google Authentication、Firestore 與 Storage。
- `firestore.rules`：Firestore 權限原型。
- `storage.rules`：回報照片的 Storage 權限規則。
- `src/mock-data.js`：未實地查證的展示點位，正式頁面不會載入。

## Firebase 連線

Firestore 查詢只讀取 `bins` 中 `status == "active"` 的資料。瀏覽地圖不需登入；送出滿溢、撤除或新增點位回報時需使用 Google 帳號登入。一般使用者無法讀取待審回報或寫入正式點位。新增點位照片只允許登入者上傳到自己的 `contributions/{uid}/` 路徑；照片不對訪客公開，維護者透過 Firebase Console 審核。

### 啟用照片上傳

1. 在 Firebase Console 的 `ncu-bingo` 專案啟用 Cloud Storage，建立預設儲存空間，並確認儲存空間名稱與 `src/firebase.js` 的 `storageBucket` 相符。
2. 使用 Firebase CLI 登入並選取此專案，發布 Storage 規則：

   ```powershell
   firebase use ncu-bingo
   firebase deploy --only storage
   ```

3. 確認 Firebase Authentication 的授權網域包含 `tim9664.github.io`，並已發布 Firestore 規則：

   ```powershell
   firebase deploy --only firestore:rules
   ```

Storage 規則只允許登入者建立本人回報照片，限制為 JPEG、PNG 或 WebP 且不超過 5 MB；訪客與一般登入者不能讀取、覆寫或刪除待審照片。Firebase Web 設定會出現在瀏覽器端，資料保護依賴 Firebase Security Rules 與專案權限。

地圖使用 Leaflet 與 OSM Deutschland 相容圖磚，並標示 OpenStreetMap 署名；Google Maps 按鈕會開啟外部步行導航。
