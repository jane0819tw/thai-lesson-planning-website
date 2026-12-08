> **已併入認字網站（2026-10）**：學生預約頁與老師管理頁都改成 React，放在 `src/reservation/`。
> - 學生頁：`#/book?t=<預約代碼>`　老師頁：`#/admin`（加 `?mock=1` 用假資料，不碰真實試算表）。
> - 本資料夾只剩 Apps Script 後端（`src/*.gs`）、測試與開發文件；下方關於 `web/` 的說明是舊版，僅供參考。

# 泰時刻約課系統 — 第一版（功能 A）

AmazingTalker 通知信 → Gmail 標籤 → Apps Script → 試算表 + 行事曆。

## 檔案
- `src/Config.gs` 設定、狀態、欄位
- `src/Parser.gs` 信件解析（純函式）
- `src/Sheet.gs` 試算表存取　`src/Calendar.gs` 行事曆　`src/Sync.gs` 主流程
- `tests/parser.test.js` 解析測試：`node tests/parser.test.js`

## 部署
1. Gmail：篩選寄件者 `amazingtalker@mailer.amazingtalker.com` → 套用標籤「AmazingTalker」。
2. 新增 Google 試算表 → 擴充功能 → Apps Script，把 `src/*.gs` 與 `appsscript.json` 貼入（或用 clasp）。
3. 執行 `setup()` 一次並授權：建立三個分頁、狀態下拉、每 10 分鐘同步、編輯觸發器。
4. 平台按確認／拒絕後，到「預約」分頁把「狀態」改成已確認／已拒絕。

## 已驗證
- 兩封真實樣本（課時請求、取消信）的解析已進測試。
- 尚未驗證：Apps Script 實際執行（Gmail 純文字內文換行可能與 PDF 不同），部署後請先用這兩封信跑一次。

## 第二版：預約頁與管理頁（靜態網站 + Apps Script API，做法同 thaiskr-custom）
- `web/`：純靜態網站（`index.html` 學生預約頁、`admin.html` 老師管理頁、`config.js`、`style.css`、`common.js`、`student.js`、`admin.js`、`mock.js`）。
- `src/Web.gs`：Apps Script 的 JSON API（`doPost` 分派；`admin*` 需管理密鑰）。`src/Slots.gs`：可預約時段計算（`node tests/slots.test.js`）。
- 本機：`cd web && python3 -m http.server 8765`。`config.js` 的 `ENDPOINT` 空白時用假資料（也可加 `?mock=1`）；填入 `/exec` 網址就會讀真資料。
- 部署 Apps Script：貼入 `src/*.gs` 與 `appsscript.json` → 執行 `setup` → 執行 `createAdminKey`（到「執行記錄」複製密鑰）→「部署 → 網頁應用程式」（執行身分：我；存取：任何人）。改程式後要「管理部署作業 → 新版本」。
- 老師頁第一次開會要求輸入管理密鑰，只存在該瀏覽器的 localStorage。學生連結 = `index.html?t=<預約代碼>`（在老師頁複製）。
- 老師頁：「行事曆／固定時間」分頁，點格子或拖曳開放／取消，按儲存寫入「開放時段」分頁（每週＝固定時間；限定／休假＝單日設定）。
- 尚未做：Zoom 會議、確認信與課前提醒、取消／改期。

## 課程記錄表與 Zoom
- 每位學生一份記錄表（分頁：上課記錄／買課紀錄／基本資訊）。在老師頁「學生預約連結」貼上網址綁定（存在「學生」分頁的「課程記錄表」欄）。
- 學生頁顯示「剩餘堂數 ＝ 已收到款項的課程堂數（買課紀錄「N堂」、已收到有標記）− 上課記錄已填日期的堂數」，以及「我的預約」與 Zoom 連結。
- 確認私下預約時（`src/Sync.gs` 的 `confirmPrivate_`）：建立 Zoom（`src/Zoom.gs`）→ 把日期與連結填進記錄表下一個空白堂數（`src/Record.gs`）（不寄信）。取消／拒絕時刪除 Zoom 會議，記錄表那一列不自動清除。
- Zoom 金鑰只放「專案設定 → 指令碼屬性」：`ZOOM_ACCOUNT_ID`、`ZOOM_CLIENT_ID`、`ZOOM_CLIENT_SECRET`。
- 測試：`node tests/record.test.js`

## 老師的 LINE 通知
- 學生送出私下預約時，`src/Line.gs` 的 `notifyTeacher_` 會推 LINE 給老師（失敗只記錄，不影響預約）。
- 設定：LINE Developers 建 Messaging API channel → 發行 Channel access token；老師用自己的 LINE 加該官方帳號為好友；User ID 在 channel 的 Basic settings 最下方「Your user ID」。
- 在「專案設定 → 指令碼屬性」新增 `LINE_CHANNEL_TOKEN`、`LINE_USER_ID`，執行 `testLineNotify` 驗證，再「管理部署作業 → 新版本」。

## 學生可進入的課程（2026-10）
- 「學生」分頁多一欄 **可進入課程**（第 7 欄），值是逗號分隔的課程代號，例如 `reading:1,reading:2,video`。老師在管理頁「學生」分頁勾選後按儲存，會自動寫入（`adminSetCourses`）。
- 開放單位：**認字課程每 5 課一個單位**（`reading:1` ＝ L1–L5、`reading:2` ＝ L6–L10 …，課數增加時自動多出單位）；其他課程整門開放，代號是網站 `src/categories.ts` 的 key（目前有 `video`）。
- 學生頁（`getStudentView`）回傳 `courses`，「我的課程」卡片只列出已開放的單位與其課程連結。
- 部署：貼入新的 `src/Courses.gs`、`Config.gs`、`Web.gs` → 執行一次 `setup`（補上第 7 欄標題）→「管理部署作業 → 新版本」。**既有學生的這欄是空的＝沒有開放任何課程**，要到管理頁逐一勾選。
- 注意：這只控制「學生頁顯示哪些入口」。課程頁本身是公開的靜態網頁，沒有登入保護。
- 測試：`node tests/courses.test.js`

## 課後錄影（2026-10）
- 「學生」分頁多一欄 **課後錄影**（第 8 欄），值是開始錄影的日期（`yyyy-MM-dd`）；空白＝不需要。在管理頁學生卡片勾「🎥 需要課後錄影」會自動寫入今天的日期（`adminSetRecording`）。
- 影片連結存在學生記錄表「上課記錄」分頁的 **影片連結** 欄（一堂一格；連續的課只填第一堂）。記錄表沒有這一欄要自己加上欄名。
- 學生頁「我的課程與作業」多一張「課後錄影」卡片：有連結的課可以點「觀看錄影」；需要錄影的學生，從開始日期起還沒上傳的課顯示「影片整理中」。
- 管理頁左側「待補錄影」：需要錄影的學生已上完、但還沒有連結的課（`adminGetPendingVideos`），可以直接貼連結儲存（`adminSetVideoLink`，寫回記錄表）。
- 測試：`node tests/record.test.js`

## 每天的課程 LINE 推播（2026-10）
- 每天午夜（`CONFIG.DAILY_REMINDER_HOUR`，觸發時間 ±15 分鐘）推播當天的課：預約表的待確認／已確認＋記錄表裡手寫的課，連續的課合成一個時段（`src/Reminder.gs`）。當天沒課不推；同一天只推一次。
- 部署：貼入新的 `src/Reminder.gs`，以及更新過的 `Config.gs`、`Record.gs`、`Web.gs`、`Sync.gs` → 執行一次 `setup`（補第 8 欄標題、建立每日觸發器）→「管理部署作業 → 新版本」。執行 `testDailyLessons` 可立刻收到明天的課。
- 測試：`node tests/reminder.test.js`

## 班級作業：字幕聽打＋斷句解析（2026-11）
- 學生頁：`#/reading/lesson/lesson-NN/subtitle?t=<預約代碼>`（「我的課程與作業」有這課的影片才會出現連結）。影片片段放在 `data/subtitle-practice/lesson-NN.json`，不想出的句子加 `"skip": true`。
- 學生聽一句打一句（字幕不能複製；自己打的字可以複製貼上），自己翻中文意思、寫斷句解析；**送出後**才看得到同班同學的作業，可以互相留言。老師在管理頁「班級作業」寫回饋（同班都看得到）或在留言串回覆。
- **班級怎麼分**：綁**同一份課程記錄表**的學生自動同一班（班名顯示「團班：姓名、姓名」）。「學生」分頁的 **班級** 欄（第 9 欄）有填就以它為準（同一個字＝同一班），可用來自訂班名或把共用記錄表的人拆開。兩者都沒有＝一對一（只有自己和老師看得到）。同班與否看學生現在的設定，新同學加入後馬上看得到之前的作業。
- 學生可以按「儲存草稿」把寫到一半的作業存到「作業草稿」分頁（每人每課一列，同學看不到，送出後自動刪掉），換裝置也接得下去；同一台裝置另外會自動存草稿。送出時有欄位沒填會先跳確認框。
- 新分頁「班級作業」「作業留言」「作業草稿」第一次用到時自動建立。送出時也會在「作業」分頁記一筆（課別 S20），學生頁顯示已交。
- 部署：貼入新的 `src/ClassWork.gs`，以及更新過的 `Config.gs`、`Web.gs`（班級自動判斷在 `Web.gs` 的 `withClass_`） →「管理部署作業 → 新版本」。

## 私下預約確認後寄 Google 行事曆邀請給學生（2026-11）
- Zoom API 建立的會議不會寄信給受邀者（用 Zoom App 建立才會），所以改由 Google 行事曆寄邀請。
- 私下預約按「已確認」、Zoom 建好之後，行事曆事件會加上學生 email（先看學生表，沒有再看預約備註），Google 寄邀請信給學生；待確認階段不邀請，第一封信就有 Zoom 連結。AmazingTalker 的課不邀請。
- 有學生受邀的事件，說明改成給學生看的內容（上課時間、實際下課時間、Zoom 連結），不放來源、編號。行事曆時段維持佔用時間（含課後預留），說明寫清楚實際幾點下課。
- 之後改時間、取消／拒絕，經由 Calendar API（`sendUpdates: 'all'`）寄更新或取消信給學生；內容沒變就不寄。上課前提醒照學生自己行事曆的預設提醒。
- 邀請失敗只記在備註（「行事曆邀請失敗：…」），事件照舊以老師版本建立，不影響確認。
- 部署：貼入更新過的 `src/Calendar.gs`、`Sync.gs`，並在 Apps Script 編輯器左側「服務 ＋」加入 **Google Calendar API**（識別碼 `Calendar`，v3）；用 clasp 的話 `appsscript.json` 已經加好 → 「管理部署作業 → 新版本」。第一次執行可能要重新授權。
- 測試：`node tests/calendar.test.js`

### 體驗課（2026-12）
- 老師頁左側「體驗課」：填名稱、日期、時間 → 建一堂 25 分鐘免費體驗課。Zoom 標題＝「名稱＋體驗課」（例：小明體驗課），預約表「來源」＝體驗課、直接「已確認」，行事曆佔位。不建學生檔、不寫記錄表、不需要 email、不寄邀請（老師自己傳 Zoom 連結）。時間和行事曆其他行程重疊時會先問。取消會刪 Zoom 與行事曆事件。
- 部署：貼入新的 `src/Trial.gs`，以及更新過的 `Web.gs`、`Sync.gs`、`Calendar.gs` →「管理部署作業 → 新版本」。

### 記錄表重新寫入（2026-12）
- 確認預約時若寫記錄表失敗（例如「課程包已用完，沒有空白的堂數可以填」），補好空白堂數後，到老師頁「預約的錯誤訊息」按該筆的「重新寫入記錄表」即可補填，舊的錯誤訊息會自動標成已讀。
- 部署：貼入更新過的 `src/Web.gs` →「管理部署作業 → 新版本」。
