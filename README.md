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
- `src/firebase.js`：Firebase 專案初始化、Google Authentication 與 Firestore。
- `firestore.rules`：Firestore 權限原型。
- `src/mock-data.js`：未實地查證的展示點位，正式頁面不會載入。

## Firebase 連線

Firestore 查詢只讀取 `bins` 中 `status == "active"` 的資料。瀏覽地圖不需登入；首頁提供登入入口，登入後可查看自己的回報歷史及成就，也可送出滿溢、撤除或新增點位回報。使用者只能讀取自己提交的回報，正式點位仍由維護者透過 Firebase Console 管理。新增點位不需照片；開放時段可設為未確認、24 小時全天開放或每週固定時段。成就依審核通過並上架的新點位數量計算，門檻為 1、3、5、10、15、25、50、100 個。此原型不使用 Firebase Cloud Storage。

Firestore 規則允許登入使用者建立待審回報，並只允許使用者讀取自己提交的回報；使用者不能修改或刪除回報，維護者透過 Firebase Console 審核。若目前雲端仍使用舊規則，個人中心的回報歷史會因權限不足而無法載入，需先部署此資料夾中的 `firestore.rules`。Firebase Web 設定會出現在瀏覽器端，資料保護依賴 Firebase Security Rules 與專案權限。發布 Firestore 規則前，請確認 Firebase Authentication 的授權網域包含 `tim9664.github.io`。

首頁右下方的 AI 助理可用繁體中文描述垃圾分類、目前開放、門禁、室內／室外、館舍或距離需求，並從 Firestore 已上架點位中提供結果及直接開啟點位資訊。此版本在瀏覽器內比對點位欄位，不會把對話傳給生成式 AI 服務，也不會產生 Gemini 模型用量費用；回答範圍限於已上架資料。

地圖使用 Leaflet 與 OSM Deutschland 相容圖磚，並標示 OpenStreetMap 署名；Google Maps 按鈕會開啟外部步行導航。
