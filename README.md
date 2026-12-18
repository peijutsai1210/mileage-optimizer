# Mileage Optimizer — Europe for Two（Kiki OS 子系統）

專為台灣夫妻設計的個人信用卡里程管理、歐洲商務艙兌換研究與旅行目標模擬系統，以**星展飛行世界之極卡（DBS Travel World Elite）**累積**長榮航空無限萬哩遊（Infinity MileageLands）**雙人歐洲皇璽桂冠艙來回機票（300,000 哩）為核心目標。

- **線上存取網址（GitHub Pages）**：https://peijutsai1210.github.io/mileage-optimizer/
- **視覺風格**：Luxury Travel × Personal Finance（暖象牙白 `#F8F7F3`・深森林綠 `#17483C`・香檳金 `#C4A77D`・鼠尾草綠 `#A8B9AE`・深灰 `#303633`），支援電腦、平板與手機 RWD。
- **隱私架構**：靜態公開前端僅包含程式碼與 2026 官方公開規則資料；您的星展信用卡帳單、消費明細與實際點數餘額**絕不公開存放於 GitHub**，僅保存在您的私人 Google Sheets 資料庫、Supabase（嚴格 RLS `auth.uid() = user_id`）及本機瀏覽器。

---

## 核心功能（Phase 1–3 全數實作）

1. **Dashboard｜旅行目標總覽**：歐洲商務艙視覺主題、雙人 300,000 哩圓環進度、基準達標年月、最早可訂位日、異動提醒與最值得關注的歐洲直飛航點。
2. **My Mileage｜里程帳戶管理**：嚴格區分星展飛行積金（持卡終身有效、不視為已入長榮）與夫妻雙方長榮帳戶，內建 2026 長榮非合併規則與「長榮共享帳戶不收星展轉入哩程」防坑核算、效期分批追蹤、在途轉點與預計續卡禮管理。
3. **Statements｜信用卡帳單自動同步與本機 PDF 解密**：
   - 支援四種可切換來源：Google Drive 星展原始帳單資料夾、Gmail 星展電子帳單、本機瀏覽器端 PDF.js 離線解密上傳（密碼僅留本機 RAM，絕不儲存或上傳外部服務）、手動輸入與 CSV 匯入。
   - 透過帳單月份、檔案 ID 與 SHA-256 內容雜湊防止重複匯入，並保留每次修正紀錄（Revisions）。
4. **Forecast｜里程累積預測 & 消費模擬器**：
   - 自動統計近 3／6／12 個月累積速度、實際每點消費效率、國內／海外與正附卡比例，並自動標記剔除一次性大額消費（如婚禮、大額退款）。
   - Conservative／Base Case／Optimistic 三情境 36 個月預測曲線。
   - 內建互動式消費速度模擬器與**目標年月反推**（若反推超出正常預算，優先建議調整日期或混艙，絕不鼓勵非必要消費）。
5. **Europe Routes｜歐洲航點比較資料庫**：完整收錄長榮自營直飛（巴黎 CDG、米蘭 MXP、慕尼黑 MUC、維也納 VIE）、自營經停（倫敦 LHR、阿姆斯特丹 AMS、維也納經停 BKK）、星空聯盟轉機（羅馬 FCO、法蘭克福 FRA、蘇黎世 ZRH）、聯營不可兌換示警，以及獨立比較的星空聯盟真正頭等艙，含 2026/12 最新燃油附加費（USD 84.5/段）、訂位服務費（USD 33/張）與英國 LHR 離境稅 APD（£253/人）。
6. **Simulator｜兌換模擬器、旅行日期逆推與里程價值分析**：支援同點來回、Open Jaw 不同機場進出（自動試算倫敦進／歐陸出省下約 NT$2 萬稅金）、分開單程、混艙、豪經買票＋哩程升等、星盟頭等艙獨立比較；依各航司實際開放訂位天數（長榮 360 天／ANA 355 天／瑞航 300 天／漢莎商務 85 天）繪製 7 步驟逆推時間軸；完整拆解每哩 TWD 價值與現金回饋機會成本。
7. **Award Seats｜獎勵機位追蹤**：合法導引至長榮官方酬賓空位查詢入口，支援去回程分開、彈性日期、單人 vs 雙人比較與 5 種標準狀態（`Available for Two` / `Available for One` / `Waitlist` / `Unavailable` / `Not Verified`）。
8. **Promotions｜里程促銷雷達**：嚴格隔離台灣星展適用活動與海外信用卡活動，絕不將不符合資格的海外高加碼計入預測。
9. **History｜歷史紀錄與視覺化**：完整收錄消費長條圖、積金趨勢圖、36 個月曲線、國內外與正附卡圓餅圖、歐洲稅費比較、官方規則歷史變動時間軸與同步日誌。
10. **Settings｜系統設定**：所有信用卡與目標參數皆可手動修改，支援 GAS 私人雲端同步、Supabase 跨裝置同步、完整 JSON 備份／匯出／還原與自訂「返回 Kiki OS」入口。

---

## 雲端架構與 3 分鐘部署教學

### A. 私人 Google Sheets ＋ Google Apps Script 背景排程（電腦關機也每日自動更新）

1. 開啟已為您建置好的私人 Google Sheet 資料庫（位於您的 Google Drive `8.Finance/10_家庭帳務/02_信用卡/Mileage Optimizer｜星展里程與歐洲機票資料庫`）。
2. 於該 Google Sheet 頂部選單點選 **擴充功能 → Apps Script**。
3. 將本專案 [`gas/Code.gs`](./gas/Code.gs) 完整貼上覆蓋預設內容，並確認專案設定已開啟 `appsscript.json` 並貼入 [`gas/appsscript.json`](./gas/appsscript.json)。
4. 選取函式 **`initialSetup`** 並點擊「執行」，完成 Google 授權：
   - 系統會自動建立每日 08:00 同步、每月 8–16 日結帳期每 6 小時加強檢查，以及每週一 09:00 星展／長榮官網規則變動監控。
   - 從下方「執行記錄」複製產生的個人 **`API_TOKEN`**（儲存在 Google Script Properties，絕不寫死在公開程式碼）。
5. 點擊右上角 **部署 → 新增部署 → 網頁應用程式**：
   - 執行身分：**我**
   - 誰可以存取：**所有人**（存取受 `API_TOKEN` 嚴格保護，無 Token 無法讀取任何資料）
   - 複製產生的 `https://script.google.com/macros/s/.../exec` 網址。
6. 開啟本系統網頁的 **Settings｜系統設定 → Google Apps Script 私人同步**，貼入網址與 Token 即可每次開啟網頁自動讀取最新同步結果，並可隨時點擊「立即同步」。

### B. Supabase 跨裝置同步（可選，共用您的 Kiki OS 帳號）

1. 登入您的 Supabase Dashboard（與 `Life Blueprint` / `Japan Daily Reader` 同專案）。
2. 開啟 **SQL Editor**，貼上並執行 [`supabase/schema.sql`](./supabase/schema.sql)（建立 `mileage_optimizer_states` 並啟用嚴格 RLS 與 `REVOKE ALL FROM anon`）。
3. 於網頁 **Settings → Supabase 跨裝置私人同步** 輸入您的 Kiki OS Email 與密碼即可在手機與電腦間雙向即時同步。

### C. 免部署立即匯入您的 13 期星展資料（最快方式）

我們已將彙整自您 `01_帳本` 的 2025-12 至 2026-12 共 13 期初始還原檔安全儲存於您的私人 Drive 資料夾 `02_信用卡`（`Mileage Optimizer｜私人初始資料還原檔_2026-12.json`）。下載後直接點擊網頁「匯入私人 JSON 還原檔」即可 3 秒載入全部歷史帳單！

---

## 本機開發與自動化測試

```bash
# 驗證官方資料庫完整性與嚴格零個資外洩檢查（PII Privacy Guard）
npm run validate

# 執行全部自動化單元測試（含收到新帳單後餘額更新與達標日重算驗證）
npm test

# 啟動本機預覽伺服器
npm run serve
```
