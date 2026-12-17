import type { AdminState, ClassWorkItem, ClassWorkLine, ClassWorkView, HomeworkRecord, HomeworkRow, Month, OpenDays, PendingVideos, RecSession, Rule, StudentInfo, StudentView, Upcoming, Week } from './types'

// Apps Script「網頁應用程式」網址（結尾 /exec）。這個網址本來就會公開，不是密碼。
// 留空或網址帶 mock=1 時使用假資料，不會碰到真實試算表。
export const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxfMPqPLR0wlaV4RfW40stOthBs_pikwfAG97W9X7tVhoyHOk6budX-N75V4fuHKGgb/exec'

export interface HomeworkResult { listen?: [number, number]; typing?: [number, number]; parse?: [number, number] }

interface Api {
  getStudentInfo(token: string): Promise<StudentInfo>
  /** force＝略過後端快取（學生按「重新整理時段」） */
  getOpenDays(force?: boolean): Promise<OpenDays>
  submitBooking(token: string, name: string, email: string, start: string, len: number): Promise<{ ok: boolean }>
  /** 學生取消「我的預約」的一筆（start＝台北時間；連續的課一起取消）。上課前 24 小時內後端會拒絕 */
  cancelBooking(token: string, start: string): Promise<{ ok: boolean; count: number }>
  getHomeworkInfo(token: string, lessonNumber: number | string): Promise<{ name: string; last: HomeworkRecord | null }>
  submitHomework(token: string, lessonNumber: number | string, result: HomeworkResult): Promise<{ ok: boolean; name: string }>
  adminGetHomework(): Promise<HomeworkRow[]>
  /** 班級作業（字幕聽打）：key＝S<課>。送出過才會帶同班同學的作業 */
  getClassWork(token: string, key: string): Promise<ClassWorkView>
  submitClassWork(token: string, key: string, items: ClassWorkLine[]): Promise<ClassWorkView>
  addClassComment(token: string, workId: string, text: string): Promise<ClassWorkView>
  /** 寫到一半先存草稿（同學看不到），回傳儲存時間 */
  saveClassDraft(token: string, key: string, items: ClassWorkLine[]): Promise<{ time: string }>
  adminGetClassWork(): Promise<ClassWorkItem[]>
  adminReplyClassWork(workId: string, text: string): Promise<boolean>
  adminCommentClassWork(workId: string, text: string): Promise<boolean>
  adminSetClass(name: string, cls: string): Promise<boolean>
  adminGetState(): Promise<AdminState>
  adminGetWeek(date: string): Promise<Week>
  adminGetMonth(date: string): Promise<Month>
  adminSaveRules(rules: Rule[]): Promise<boolean>
  adminSetStatus(id: string, status: string): Promise<boolean>
  /** 預約備註的錯誤訊息標成已讀 */
  adminDismissNote(id: string): Promise<boolean>
  /** 之前寫記錄表失敗的預約再寫一次；回傳結果說明（例：已寫入第 5 堂） */
  adminRetryRecord(id: string): Promise<string>
  /** 老師約 25 分鐘免費體驗課（start＝台北時間）；force＝和行事曆其他行程重疊也照約（沒有 force 時重疊會丟出 CLASH: 開頭的錯誤） */
  adminBookTrial(name: string, start: string, force?: boolean): Promise<{ id: string; zoom: string; topic: string; note: string }>
  /** 老師代約正式課（start＝台北時間），不限 24 小時；直接已確認＋建 Zoom＋寫記錄表。force 同體驗課 */
  adminBookFor(name: string, start: string, length: number, force?: boolean): Promise<{ id: string; zoom: string; note: string }>
  adminCreateStudent(name: string, email: string, display?: string): Promise<boolean>
  adminDeleteStudent(name: string): Promise<boolean>
  adminRenewLink(name: string): Promise<boolean>
  adminSetRecord(name: string, url: string): Promise<boolean>
  adminSetDisplay(name: string, display: string): Promise<boolean>
  adminImportPlatformStudents(): Promise<{ added: string[]; linked: string[] }>
  adminSetCourses(name: string, courses: string[]): Promise<boolean>
  /** force＝略過後端的記錄表快取，每份記錄表重開（老師按「重新整理」） */
  adminGetRecordSessions(force?: boolean): Promise<RecSession[]>
  adminCancelRecordLesson(name: string, start: string): Promise<boolean>
  adminSetRecording(name: string, on: boolean): Promise<boolean>
  /** force＝略過後端的記錄表快取 */
  adminGetPendingVideos(force?: boolean): Promise<PendingVideos>
  adminSetVideoLink(name: string, start: string, url: string): Promise<string>
}

// 管理密鑰只存在這個瀏覽器（Apps Script 的 createAdminKey 產生）
const KEY_NAME = 'thaiskr_admin_key'
export const getAdminKey = () => { try { return localStorage.getItem(KEY_NAME) || '' } catch { return '' } }
export const setAdminKey = (k: string) => { try { k ? localStorage.setItem(KEY_NAME, k) : localStorage.removeItem(KEY_NAME) } catch { /* 無痕模式等情況存不了 */ } }

// 只讀的操作遇到 Google 偶發的 HTML 錯誤頁（「目前無法開啟這個檔案」404，常在同時送出好幾個請求時發生）就自動重試；
// 會寫入的操作不重試，免得做兩次
const isRead = (fn: string) => /^(get|adminGet)/.test(fn)

async function call<T>(fn: string, args: unknown[], attempt = 0): Promise<T> {
  let r: Response
  // text/plain 避免瀏覽器送 CORS preflight（Apps Script 不支援 OPTIONS）
  try { r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args, ...(fn.startsWith('admin') ? { key: getAdminKey() } : {}) }) }) }
  catch { throw new Error('連線失敗，請檢查網路後再試') }
  let d: { ok: boolean; data?: T; error?: string }
  const text = await r.text().catch(() => '')
  try { d = JSON.parse(text) } catch {
    if (isRead(fn) && attempt < 2) { await new Promise(res => setTimeout(res, 800 * (attempt + 1))); return call<T>(fn, args, attempt + 1) }
    // Apps Script 沒跑到 doPost（授權、逾時、程式碼有錯）時會回 HTML 錯誤頁，把狀態碼和頁面文字帶出來方便查
    const snippet = text.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
    throw new Error(`伺服器回應格式不正確（${fn}，HTTP ${r.status}${snippet ? `：${snippet}` : '，空白回應'}）`)
  }
  if (!d.ok) throw new Error(d.error || '發生錯誤')
  return d.data as T
}

const real: Api = {
  getStudentInfo: t => call('getStudentInfo', [t]),
  getOpenDays: f => call('getOpenDays', [!!f]),
  submitBooking: (t, n, e, s, l) => call('submitBooking', [t, n, e, s, l]),
  cancelBooking: (t, s) => call('cancelBooking', [t, s]),
  getHomeworkInfo: (t, n) => call('getHomeworkInfo', [t, n]),
  submitHomework: (t, n, r) => call('submitHomework', [t, n, r]),
  getClassWork: (t, k) => call('getClassWork', [t, k]),
  submitClassWork: (t, k, items) => call('submitClassWork', [t, k, items]),
  addClassComment: (t, w, x) => call('addClassComment', [t, w, x]),
  saveClassDraft: (t, k, items) => call('saveClassDraft', [t, k, items]),
  adminGetClassWork: () => call('adminGetClassWork', []),
  adminReplyClassWork: (w, x) => call('adminReplyClassWork', [w, x]),
  adminCommentClassWork: (w, x) => call('adminCommentClassWork', [w, x]),
  adminSetClass: (n, c) => call('adminSetClass', [n, c]),
  // 舊版後端的學生資料沒有 courses 欄位：補成空陣列（＝尚未開放任何課程）
  adminGetState: () => call<AdminState>('adminGetState', []).then(st => ({ ...st, students: st.students.map(x => ({ ...x, courses: x.courses ?? [] })) })),
  adminGetWeek: d => call('adminGetWeek', [d]),
  // 後端還沒部署 adminGetMonth 時，改成一週一週讀（一個一個讀，同時送容易遇到 Google 的 404 錯誤頁）
  adminGetMonth: d => call<Month>('adminGetMonth', [d]).catch(async e => {
    if (!/未知的操作/.test((e as Error).message)) throw e
    return monthByWeeks(d, real.adminGetWeek)
  }),
  adminSaveRules: r => call('adminSaveRules', [r]),
  adminSetStatus: (id, st) => call('adminSetStatus', [id, st]),
  adminDismissNote: id => call('adminDismissNote', [id]),
  adminRetryRecord: id => call('adminRetryRecord', [id]),
  adminBookTrial: (n, s, f) => call('adminBookTrial', [n, s, !!f]),
  adminBookFor: (n, s, l, f) => call('adminBookFor', [n, s, l, !!f]),
  adminCreateStudent: (n, e, d) => call('adminCreateStudent', [n, e, d ?? '']),
  adminDeleteStudent: n => call('adminDeleteStudent', [n]),
  adminRenewLink: n => call('adminRenewLink', [n]),
  adminSetRecord: (n, u) => call('adminSetRecord', [n, u]),
  adminSetDisplay: (n, d) => call('adminSetDisplay', [n, d]),
  adminImportPlatformStudents: () => call('adminImportPlatformStudents', []),
  adminSetCourses: (n, c) => call('adminSetCourses', [n, c]),
  adminGetRecordSessions: f => call('adminGetRecordSessions', [!!f]),
  adminGetHomework: () => call('adminGetHomework', []),
  adminCancelRecordLesson: (n, s) => call('adminCancelRecordLesson', [n, s]),
  adminSetRecording: (n, on) => call('adminSetRecording', [n, on]),
  adminGetPendingVideos: f => call('adminGetPendingVideos', [!!f]),
  adminSetVideoLink: (n, s, u) => call('adminSetVideoLink', [n, s, u]),
}

async function monthByWeeks(date: string, getWeek: (d: string) => Promise<Week>): Promise<Month> {
  const month = (date || new Date(Date.now() + 8 * 3600000).toISOString()).slice(0, 7) // 沒給日期＝台北的這個月
  const next = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10) }
  let w = await getWeek(month + '-01')
  const days = [...w.days]
  while (next(w.days[6].date).startsWith(month)) { w = await getWeek(next(w.days[6].date)); days.push(...w.days) }
  return { month, today: w.today, days }
}

// ───────── 假資料（資料只在記憶體裡）─────────
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const hhmm = (offsetMin: number) => new Date(Date.now() + 8 * 3600000 + offsetMin * 60000).toISOString().slice(11, 16)
const sl = (...t: [string, boolean, boolean][]) => t.map(([time, can25, can50]) => ({ time, can25, can50 }))
const delay = <T,>(v: T) => new Promise<T>(res => setTimeout(() => res(v), 150))
import type { WeekDay } from './types'

const db: AdminState = {
  rules: [
    { type: '每週', weekday: 2, date: '', start: '19:00', end: '21:00' },
    { type: '單次', weekday: '', date: day(5), start: '10:00', end: '12:00' },
    { type: '限定', weekday: '', date: day(6), start: '20:00', end: '21:00' },
    { type: '休假', weekday: '', date: day(2), start: '', end: '', label: '' },
    { type: '備註', weekday: '', date: day(2), start: '', end: '', label: '出國' },
  ],
  bookings: [
    { id: 'B0018', source: '私下', name: 'Jenny', start: `${day(0)} ${hhmm(5)}`, length: 25, status: '已確認', zoom: 'https://zoom.us/j/123' },
    { id: 'B0019', source: '私下', name: 'Jenny', start: `${day(0)} ${hhmm(35)}`, length: 25, status: '已確認', zoom: 'https://zoom.us/j/123' },
    { id: 'B0022', source: 'AmazingTalker', name: '王小明', start: `${day(1)} 09:00`, length: 25, status: '已確認' },
    { id: 'B0020', source: '私下', name: 'Amy', start: `${day(1)} 19:00`, length: 50, status: '待確認' },
    { id: 'B0021', source: 'AmazingTalker', name: 'Jenny', start: `${day(2)} 21:00`, length: 50, status: '已過期' },
  ],
  pending: [{ id: 'B0020', name: 'Amy', start: `${day(1)} 19:00`, length: 50, note: 'Email: amy@example.com' }],
  issues: [{ id: 'B0019', source: 'AmazingTalker', name: 'Jenny', start: `${day(3)} 20:00`, status: '已確認', items: ['Zoom 建立失敗：Zoom API 429：Too many requests', '記錄表：課程包已用完，沒有空白的堂數可以填'] }],
  students: [{ name: 'Jenny', email: 'jenny@example.com', token: 'abc123', record: 'https://docs.google.com/spreadsheets/d/xxx', courses: ['reading:1', 'video'], recording: day(-10), cls: '週三團班', clsManual: '週三團班' }, { name: '王小明', display: 'Ming W.', email: '', token: 'at', courses: ['reading:1'], recording: day(-3) }],
}
const week = (d: string): Week => {
  const base = d || day(0)
  const mon = new Date(Date.UTC(+base.slice(0, 4), +base.slice(5, 7) - 1, +base.slice(8)))
  mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() || 7) - 1))
  const days: WeekDay[] = [0, 1, 2, 3, 4, 5, 6].map(i => ({
    date: new Date(mon.getTime() + i * 864e5).toISOString().slice(0, 10), closed: i === 5 ? '休假' : '',
    open: i === 1 || i === 3 ? [1140, 1170, 1200, 1230] : [], allDay: [], lessons: [], events: [],
  }))
  days[1].lessons.push({ id: 'B1', name: 'Jenny', source: '私下', status: '已確認', len: 50, start: 1140, end: 1200 })
  days[1].lessons.push({ id: 'B2', name: 'Karen Kwok', source: 'AmazingTalker', status: '已確認', len: 25, start: 540, end: 570 })
  days[2].lessons.push({ id: 'B3', name: 'Amy', source: '私下', status: '待確認', len: 25, start: 1200, end: 1230 })
  days[3].lessons.push({ id: 'B4', name: 'Toro hsu', source: 'AmazingTalker', status: '待確認', len: 50, start: 600, end: 660 })
  days[4].events.push({ title: 'Ann-2026101 Zoom', start: 540, end: 600 })
  return { monday: days[0].date, today: day(0), days }
}

const mockVideos: PendingVideos = {
  items: [
    { name: 'Jenny', record: 'https://docs.google.com/spreadsheets/d/xxx', no: '5–6', start: `${day(-1)} 19:00`, end: `${day(-1)} 19:55`, dateOnly: false, progress: '會話 L2 第 3 頁' },
    { name: 'Jenny', record: 'https://docs.google.com/spreadsheets/d/xxx', no: '7', start: `${day(0)} 09:00`, end: `${day(0)} 09:25`, dateOnly: false, progress: '' },
  ],
  problems: [{ name: '王小明', reason: '尚未綁定課程記錄表' }],
}

const mockUpcoming: Upcoming[] = [
  { start: `${day(0)} ${hhmm(5)}`, end: `${day(0)} ${hhmm(35)}`, length: 25, count: 1, status: '已確認', zoom: 'https://zoom.us/j/123' },
  { start: `${day(2)} 09:00`, end: `${day(2)} 10:00`, length: 25, count: 2, status: '已確認', zoom: 'https://zoom.us/j/456' },
  { start: `${day(3)} 10:00`, end: `${day(3)} 10:25`, length: 25, count: 1, status: '待確認', zoom: '' },
]

const mockHw: Record<string, HomeworkRecord> = { '1': { time: `${day(-1)} 20:15`, listen: '8/9', typing: '5/6', count: 2 } }

// 假資料的團班：Jenny（abc123）和 Amy 同一班；Amy 已經交了 S20
const mockClass: Record<string, string> = { Jenny: '週三團班', Amy: '週三團班', 王小明: '' }
const mockWorks: ClassWorkItem[] = [{
  id: 'W1', time: `${day(-1)} 21:00`, updated: '', name: 'Amy', cls: '週三團班', key: 'S20', feedback: 'มายด์ 的 ด์ 不發音，寫得很好！', feedbackTime: `${day(0)} 09:00`,
  items: [{ n: 1, typed: 'สวัสดีค่ะ Vogue Thailand มายด์ 4EVE นะคะ', zh: '大家好，這裡是 Vogue Thailand，我是 4EVE 的 Mind', note: 'สวัสดี 你好\nมายด์＝ม＋า＋ย（ด์ 不念）Mind' }, { n: 2, typed: 'เสื้อกันหนาว หมวกไหมพรม ผ้าพันคอ', zh: '外套、毛線帽、圍巾', note: 'เสื้อ 衣服\nกัน＝ก＋ะ＋น 防止\nหนาว＝หน＋า＋ว 冷' }],
  comments: [{ id: 'C1', time: `${day(-1)} 22:00`, name: '王小明', text: 'หมวกไหมพรม 我聽成 หมวกไหม 了 😂', teacher: false }],
}]
const mockDrafts: Record<string, { items: ClassWorkLine[]; time: string }> = {}
const mockName = (t: string) => (t === 'at' ? '王小明' : t ? 'Jenny' : '')
const mockView = (t: string, k: string): ClassWorkView => {
  const name = mockName(t), cls = mockClass[name] ?? ''
  const all = mockWorks.filter(w => w.key === k)
  const mine = all.find(w => w.name === name) ?? null
  const works = mine ? [mine, ...all.filter(w => w !== mine && cls && w.cls === cls)] : []
  return structuredClone({ name, cls, mine, works, draft: mockDrafts[`${name}|${k}`] ?? null })
}
const now = () => `${day(0)} ${hhmm(0)}`

const mock: Api = {
  getClassWork: (t, k) => (t ? delay(mockView(t, k)) : Promise.reject(new Error('作業連結已失效，請向老師索取新的連結'))),
  submitClassWork: (t, k, items) => {
    const name = mockName(t)
    if (!name) return Promise.reject(new Error('作業連結已失效，請向老師索取新的連結'))
    const w = mockWorks.find(x => x.key === k && x.name === name)
    delete mockDrafts[`${name}|${k}`]
    if (w) { w.items = items; w.updated = now() } else mockWorks.push({ id: 'W' + Date.now(), time: now(), updated: '', name, cls: mockClass[name] ?? '', key: k, items, feedback: '', feedbackTime: '', comments: [] })
    return delay(mockView(t, k))
  },
  addClassComment: (t, id, text) => { const w = mockWorks.find(x => x.id === id); if (!w) return Promise.reject(new Error('找不到這份作業')); w.comments.push({ id: 'C' + Date.now(), time: now(), name: mockName(t), text, teacher: false }); return delay(mockView(t, w.key)) },
  saveClassDraft: (t, k, items) => { const name = mockName(t); if (!name) return Promise.reject(new Error('作業連結已失效，請向老師索取新的連結')); const time = now(); mockDrafts[`${name}|${k}`] = { items, time }; return delay({ time }) },
  adminGetClassWork: () => delay(structuredClone(mockWorks)),
  adminReplyClassWork: (id, text) => { const w = mockWorks.find(x => x.id === id); if (w) { w.feedback = text; w.feedbackTime = text ? now() : '' } return delay(true) },
  adminCommentClassWork: (id, text) => { mockWorks.find(x => x.id === id)?.comments.push({ id: 'C' + Date.now(), time: now(), name: '老師', text, teacher: true }); return delay(true) },
  adminSetClass: (n, c) => { mockClass[n] = c; db.students.forEach(x => { if (x.name === n) { x.cls = c; x.clsManual = c } }); return delay(true) },
  getStudentInfo: t => t === 'bad' ? delay({ mode: 'invalid' } as StudentInfo) : delay({
    homework: t ? mockHw : {},
    platform: t === 'at', // ?mock=1&t=at 可看平台學生的畫面
    mode: t ? 'known' : 'generic', name: t ? 'Jenny' : '',
    lastLesson: t ? { date: '2026-09-25', progress: '會話Level2L3第一頁', next: '會話Level2L3第2頁開始' } : null,
    lessons: t ? { bought: 10, used: 3, booked: 3, left: 7, len: 25, leftMinutes: 175 } : null,
    courses: t ? ['reading:1', 'video'] : [],
    recording: t ? day(-10) : '',
    videos: t ? [
      { no: '5–6', start: `${day(-1)} 19:00`, end: `${day(-1)} 19:55`, dateOnly: false, progress: '會話 L2 第 3 頁', video: '' },
      { no: '4', start: `${day(-4)} 20:00`, end: `${day(-4)} 20:25`, dateOnly: false, progress: '會話 L2 第 2 頁', video: 'https://youtu.be/dQw4w9WgXcQ' },
      { no: '3', start: `${day(-8)} 20:00`, end: `${day(-8)} 20:25`, dateOnly: false, progress: '會話 L2 第 1 頁', video: 'https://youtu.be/dQw4w9WgXcQ' },
    ] : [],
    upcoming: t ? structuredClone(mockUpcoming) : [],
  }),
  getOpenDays: () => delay({
    days: [
      { date: day(1), closed: '', label: '', slots: sl(['19:00', true, true], ['19:30', false, false], ['20:00', true, true], ['20:30', true, false]) },
      { date: day(2), closed: '休假', label: '', slots: [] },
      { date: day(3), closed: '', label: '', slots: sl(['10:00', false, false], ['10:30', false, false]) },
      { date: day(4), closed: '', label: '', slots: sl(['19:00', true, true], ['19:30', true, false]) },
    ],
    asOf: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
  }),
  submitBooking: (t, n) => (!t && !n ? Promise.reject(new Error('請填姓名')) : delay({ ok: true })),
  cancelBooking: (_t, s) => { const i = mockUpcoming.findIndex(u => u.start === s); if (i < 0) return Promise.reject(new Error('找不到這堂課')); const n = mockUpcoming[i].count; mockUpcoming.splice(i, 1); return delay({ ok: true, count: n }) },
  getHomeworkInfo: (t, n) => delay({ name: t ? 'Jenny' : '', last: t ? mockHw[String(n)] ?? null : null }),
  adminGetHomework: () => delay(Object.entries(mockHw).map(([n, r]) => ({ time: r.time, name: 'Jenny', lesson: /^R/.test(n) ? n : 'L' + n, listen: r.listen, typing: r.typing, parse: r.parse }))),
  submitHomework: (t, n, r) => (t ? (mockHw[String(n)] = { time: `${day(0)} ${hhmm(0)}`, listen: r.listen ? r.listen.join('/') : '未做', typing: r.typing ? r.typing.join('/') : '未做', ...(r.parse ? { parse: r.parse.join('/') } : {}), count: (mockHw[String(n)]?.count ?? 0) + 1 }, delay({ ok: true, name: 'Jenny' })) : Promise.reject(new Error('作業連結已失效，請向老師索取新的連結'))),
  adminGetState: () => delay(structuredClone(db)),
  adminGetWeek: d => delay(week(d)),
  adminGetMonth: d => monthByWeeks(d, x => Promise.resolve(week(x))),
  adminSaveRules: r => { db.rules = r; return delay(true) },
  adminBookTrial: (n, s) => { const id = 'T' + Date.now(); db.bookings.push({ id, source: '體驗課', name: n, start: s, length: 25, status: '已確認', zoom: 'https://zoom.us/j/999' }); return delay({ id, zoom: 'https://zoom.us/j/999', topic: n + '體驗課', note: '' }) },
  adminBookFor: (n, s, l) => { const id = 'P' + Date.now(); db.bookings.push({ id, source: '私下', name: n, start: s, length: l, status: '已確認', zoom: 'https://zoom.us/j/888' }); return delay({ id, zoom: 'https://zoom.us/j/888', note: '老師代約；記錄表：已寫入第 9 堂' }) },
  adminDismissNote: id => { db.issues = db.issues?.filter(x => x.id !== id); return delay(true) },
  adminRetryRecord: id => { db.issues = db.issues?.filter(x => x.id !== id); return delay('已寫入第 9 堂') },
  adminSetStatus: (id, st) => { db.pending = db.pending.filter(p => p.id !== id); db.bookings.forEach(b => { if (b.id === id) b.status = st }); return delay(true) },
  adminCreateStudent: (n, e, d) => { if (!n) return Promise.reject(new Error('請填姓名')); db.students.push({ name: n, display: d?.trim() ?? '', email: e, token: 'mock' + db.students.length, courses: [] }); return delay(true) },
  adminDeleteStudent: n => { db.students = db.students.filter(s => s.name !== n); return delay(true) },
  adminRenewLink: n => { db.students.forEach(s => { if (s.name === n) s.token = Math.random().toString(36).slice(2) }); return delay(true) },
  adminSetRecord: (n, u) => { db.students.forEach(s => { if (s.name === n) s.record = u }); return delay(true) },
  adminImportPlatformStudents: () => delay({ added: [], linked: [] }),
  adminSetDisplay: (n, d) => { db.students.forEach(s => { if (s.name === n) s.display = d.trim() }); return delay(true) },
  adminSetCourses: (n, c) => { db.students.forEach(s => { if (s.name === n) s.courses = c }); return delay(true) },
  adminGetRecordSessions: () => delay([{ name: 'Ariel', start: `${day(3)} 09:00`, end: `${day(3)} 09:30`, zoom: 'https://zoom.us/j/789' }, { name: 'Ariel', start: `${day(3)} 09:30`, end: `${day(3)} 10:00`, zoom: 'https://zoom.us/j/789' }]),
  adminCancelRecordLesson: () => delay(true),
  adminSetRecording: (n, on) => { db.students.forEach(s => { if (s.name === n) s.recording = on ? (s.recording || day(0)) : '' }); return delay(true) },
  adminGetPendingVideos: () => delay(structuredClone(mockVideos)),
  adminSetVideoLink: (n, s, u) => { if (u && !/^https?:\/\//.test(u)) return Promise.reject(new Error('請貼上完整的影片網址（https:// 開頭）')); mockVideos.items = mockVideos.items.filter(x => !(x.name === n && x.start === s)); return delay('已填入影片連結') },
}

export const getApi = (useMock: boolean): Api => (useMock || !ENDPOINT ? mock : real)
