import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ENDPOINT, getAdminKey, getApi, setAdminKey } from './api'
import { CATEGORIES } from '../categories'
import ScheduleGrid from './ScheduleGrid'
import MonthGrid from './MonthGrid'
import { WHOLE_COURSES, convUnits, readingUnits, unitLabel, useLessons } from './access'
import { convLevels, levelTitle } from '../conversation/data'
import { REVIEW_UNITS, reviewRange, reviewTitle, homeworkLessonLabel } from '../reviews'
import type { Unit } from './access'
import { buildDraft, paintCells, serialize, setNote, shiftDate } from './schedule'
import type { Draft } from './schedule'
import type { AdminState, HomeworkRow, Month, PendingVideo, PendingVideos, RecSession, StudentRow, Week } from './types'
import { diffOn, fromBase, msIn, useViewTz, wdName } from './tz'
import TzBar from './TzBar'
import ClassWorkAdmin from './ClassWorkAdmin'
import TrialAdmin from './TrialAdmin'
import BookForAdmin from './BookForAdmin'
import UpcomingAdmin, { isActive, linkOf, upcomingSessions, useNow } from './UpcomingAdmin'
import './booking.css'

const SECS = [['upcoming', '上課與預約'], ['sched', '開放時段'], ['pending', '待確認'], ['bookfor', '老師代約'], ['trial', '體驗課'], ['issues', '錯誤訊息'], ['videos', '待補錄影'], ['students', '學生'], ['homework', '學生互動練習紀錄'], ['classwork', '班級作業'], ['links', '課程入口'], ['backend', '後台設定']] as const
type Sec = (typeof SECS)[number][0]
const SEC_KEY = 'thaiskr_admin_sec'
const secGet = (): Sec => { try { const v = localStorage.getItem(SEC_KEY); return SECS.find(x => x[0] === v)?.[0] ?? 'upcoming' } catch { return 'upcoming' } }
// 行事曆用週檢視或月檢視（記在這個瀏覽器；沒選過＝月）
const CAL_KEY = 'thaiskr_admin_calview'
const calGet = (): 'week' | 'month' => { try { return localStorage.getItem(CAL_KEY) === 'week' ? 'week' : 'month' } catch { return 'month' } }
// 後台試算表與 Apps Script 專案的網址：老師在「後台設定」貼上綁定，存在這個瀏覽器（後端還沒部署新版也能用）
const BACKEND_KEY = 'thaiskr_admin_backend'
type BackendLinks = { sheet: string; script: string }
const backendGet = (): BackendLinks => { try { const v = JSON.parse(localStorage.getItem(BACKEND_KEY) || '{}'); return { sheet: v.sheet || '', script: v.script || '' } } catch { return { sheet: '', script: '' } } }
const BASE_TITLE = typeof document === 'undefined' ? '' : document.title
const todayStr = () => new Date().toISOString().slice(0, 10)

export default function AdminPage() {
  const [sp] = useSearchParams()
  const mock = sp.get('mock') === '1'
  const api = useMemo(() => getApi(mock), [mock])

  const [needKey, setNeedKey] = useState(!mock && !getAdminKey())
  const [keyMsg, setKeyMsg] = useState('')
  const [keyInput, setKeyInput] = useState('')
  const [st, setSt] = useState<AdminState | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [wk, setWk] = useState<Week | null>(null)
  const [weekErr, setWeekErr] = useState('')
  const [tab, setTab] = useState<'cal' | 'reg'>('cal')
  const [calView, setCalView] = useState(calGet)
  // 讀過的月份留著（key 是 yyyy-MM），切回月檢視或來回翻月不用再等後端；會改到課表的動作後才重讀
  const [months, setMonths] = useState<Record<string, Month>>({})
  const monthsRef = useRef(months); monthsRef.current = months
  const [moKey, setMoKey] = useState('')
  const moKeyRef = useRef(moKey); moKeyRef.current = moKey
  const mo = months[moKey] ?? null
  const [moErr, setMoErr] = useState('')
  const [sec, setSec] = useState<Sec>(secGet)
  const [backend, setBackend] = useState(backendGet)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [rec, setRec] = useState<RecSession[] | null>(null)
  const [hw, setHw] = useState<HomeworkRow[] | null>(null)
  const [who, setWho] = useState<'all' | 'private' | 'at' | 'rec'>('all')
  const [pv, setPv] = useState<PendingVideos | null>(null)
  // 班級作業還沒回饋的份數（左側小數字）：課表讀完後在背景讀，進「班級作業」後由那頁更新
  const [cwTodo, setCwTodo] = useState<number | null>(null)
  const cwLoading = useRef(false)
  const pvLoading = useRef(false)
  const pvForce = useRef(false) // 「待補錄影」按重新整理：後端略過記錄表快取
  // 動作完成後在背景重新載入（不蓋遮罩）：syncing＞0 時右下角顯示「更新畫面中」；reloadSeq 讓較舊的重新載入不會蓋掉較新的
  const [syncing, setSyncing] = useState(0)
  const reloadSeq = useRef(0)
  const [newBar, setNewBar] = useState('')
  const [busy, setBusy] = useState({ n: 0, text: '' })
  const seen = useRef<Set<string> | null>(null)
  // 診斷資訊：載入每一步的狀態與任何未捕捉的錯誤，直接顯示在頁面上（排查「畫面空白」用）
  const [diag, setDiag] = useState<string[]>([])
  const [fatal, setFatal] = useState('')
  const step = useCallback((t: string) => setDiag(d => [...d, t]), [])
  useEffect(() => {
    const onErr = (e: ErrorEvent) => setFatal(e.message || String(e.error))
    const onRej = (e: PromiseRejectionEvent) => setFatal('Promise：' + (e.reason?.message ?? String(e.reason)))
    window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onRej)
    return () => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej) }
  }, [])
  const now = useNow()
  const upcoming = useMemo(() => (st ? upcomingSessions(st.bookings, rec, now) : []), [st, rec, now])
  const lessons = useLessons()
  const units = readingUnits(lessons.map(l => l.number))
  // 畫面用老師所在地的時間；後端資料都是台北時間（tz.ts）
  const [tz, setTz, tzAuto] = useViewTz()
  const tzRef = useRef(tz); tzRef.current = tz
  /** 台北時間字串 → 所在地「2026/11/04（三）14:30」 */
  const T = (x: string) => { const v = fromBase(x, tz); return `${v.slice(0, 10).replace(/-/g, '/')}（${wdName(v.slice(0, 10))}）${v.slice(11, 16)}` }

  // 讀取／儲存期間：蓋一層遮罩＋轉圈圈（太快完成的操作 0.3 秒內不顯示，見 CSS）
  const run = useCallback(async <T,>(text: string, f: () => Promise<T>): Promise<T> => {
    setBusy(b => ({ n: b.n + 1, text }))
    try { return await f() } finally { setBusy(b => ({ ...b, n: b.n - 1 })) }
  }, [])
  const flash = (ok: boolean, text: string) => setMsg({ ok, text })

  const loadWeek = useCallback(async (date: string) => {
    setWk(null); setWeekErr('')
    try {
      const w = await run('載入課表中…', () => api.adminGetWeek(date)); step(`4 課表已收到：${w.days?.length} 天`); setWk(w)
      // 所在地和台北有時差時，這週頭尾的課可能在台北的前一週／下一週：再讀一週補上（一個一個讀，同時送容易遇到 Google 的 404）
      const ds = [diffOn(tzRef.current, w.days[0].date), diffOn(tzRef.current, w.days[6].date)]
      const near = ds.some(d => d > 0) ? shiftDate(w.monday, -7) : ds.some(d => d < 0) ? shiftDate(w.monday, 7) : ''
      if (near) { const x = await api.adminGetWeek(near); setWk(c => (c?.monday === w.monday ? { ...c, more: x.days } : c)) }
    } catch (e) { step('✗ 課表失敗：' + (e as Error).message); setWeekErr((e as Error).message) }
  }, [api, run, step])
  // 換時區：重讀這週（前後週的補充資料要換一邊）
  const wkMonday = wk?.monday
  useEffect(() => { if (wkMonday) loadWeek(wkMonday) }, [tz]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadMonth = useCallback(async (date: string) => {
    const key = (date || msIn(Date.now(), tzRef.current)).slice(0, 7) // 沒給日期＝所在地的這個月
    setMoKey(key); setMoErr('')
    if (monthsRef.current[key]) return
    try { const m = await run('載入月曆中…', () => api.adminGetMonth(key + '-01')); setMonths(c => ({ ...c, [m.month]: m })) } catch (e) { setMoErr((e as Error).message) }
  }, [api, run])
  const goCal = (v: 'week' | 'month', date?: string) => {
    setCalView(v); try { localStorage.setItem(CAL_KEY, v) } catch { /* 存不了就算了 */ }
    // 從週切到月：看週四所在的月份（＝這一週主要屬於的月份）
    if (v === 'month') loadMonth(date ?? wk?.days[3].date ?? ''); else if (date) loadWeek(date)
  }

  const init = useCallback(async () => {
    try {
      step('1 讀取管理資料…')
      const s = await run('載入中…', () => api.adminGetState())
      step(`2 已收到：規則 ${s.rules?.length} 筆、待確認 ${s.pending?.length} 筆、預約 ${s.bookings?.length} 筆、學生 ${s.students?.length} 位`)
      const d = buildDraft(s.rules)
      setSt(s); setDraft(d); setDirty(false)
      seen.current = new Set(s.pending.map(p => p.id))
      step('3 草稿建立完成，讀取本週課表…')
      await loadWeek('')
      if (calGet() === 'month') loadMonth('') // 等週課表讀完再讀：同時送好幾個請求比較容易遇到 Google 的 404 錯誤頁
    } catch (e) {
      const m = (e as Error).message || String(e)
      step('✗ 失敗：' + m)
      if (/密鑰/.test(m)) { setAdminKey(''); setKeyMsg(m); setNeedKey(true) } else setKeyMsg(m || '（沒有錯誤訊息）')
    }
  }, [api, run, loadWeek, loadMonth, step])
  useEffect(() => { if (!needKey) init() }, [needKey, init])

  useEffect(() => {
    if (!st || cwTodo !== null || cwLoading.current) return
    cwLoading.current = true
    api.adminGetClassWork().then(l => setCwTodo(l.filter(w => !w.feedback).length)).catch(() => setCwTodo(0)) // 舊版後端沒有這個功能：不顯示數字
  }, [st, cwTodo, api])

  // 進入「學生互動練習紀錄」時才讀「作業」分頁
  useEffect(() => {
    if (sec !== 'homework' || hw || !st) return
    run('讀取作業中…', () => api.adminGetHomework()).then(setHw).catch(e => flash(false, e.message))
  }, [sec, hw, st, api, run])

  // 待補錄影：課表讀完後在背景讀（要開需錄影學生的記錄表，比較慢，不蓋遮罩），左側顯示數量；setPv(null) 就會重讀
  useEffect(() => {
    if (!st || !wk || pv || pvLoading.current) return
    pvLoading.current = true
    const force = pvForce.current; pvForce.current = false
    api.adminGetPendingVideos(force).then(setPv).catch(e => { if (sec === 'videos') flash(false, (e as Error).message) }).finally(() => { pvLoading.current = false })
  }, [st, wk, pv, api]) // eslint-disable-line react-hooks/exhaustive-deps

  // 進入「上課與預約」時才讀各學生的記錄表（每位要開一次檔，比較慢）
  useEffect(() => {
    if (sec !== 'upcoming' || rec || !st) return
    run('讀取學生記錄表中…', () => api.adminGetRecordSessions()).then(setRec).catch(e => flash(false, e.message))
  }, [sec, rec, st, api, run])

  // 新預約通知：頁面開著時每 45 秒靜默檢查一次（不跳遮罩）
  useEffect(() => {
    if (!st) return
    const ask = () => { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission() } catch { /* 部分瀏覽器不支援 */ } }
    document.addEventListener('click', ask, { once: true })
    const focus = () => { document.title = BASE_TITLE }
    window.addEventListener('focus', focus)
    let busyWatch = false
    const timer = setInterval(async () => {
      if (busyWatch || !seen.current) return
      busyWatch = true
      try {
        const s = await api.adminGetState()
        const fresh = s.pending.filter(p => !seen.current!.has(p.id))
        s.pending.forEach(p => seen.current!.add(p.id))
        if (!fresh.length) return
        const text = fresh.map(p => `${p.name} ${fromBase(p.start, tzRef.current)}（${p.length} 分）`).join('、')
        document.title = `(${s.pending.length}) ${BASE_TITLE}`
        try { if ('Notification' in window && Notification.permission === 'granted') new Notification('泰時刻：有新的預約', { body: text }) } catch { /* 忽略 */ }
        setNewBar(text)
      } catch { /* 網路暫時不通就等下一輪 */ } finally { busyWatch = false }
    }, 45000)
    return () => { clearInterval(timer); document.removeEventListener('click', ask); window.removeEventListener('focus', focus) }
  }, [st !== null, api]) // eslint-disable-line react-hooks/exhaustive-deps

  /** 動作中蓋遮罩；成功後先顯示結果（patch：先在畫面上改好，例如把確認的預約從待確認拿掉），再在背景重新載入 */
  const act = async <T,>(label: string, f: () => Promise<T>, okText: string | ((r: T) => string), keepWeek = false, patch?: (s: AdminState) => AdminState) => {
    let res: T
    try { res = await run(label, f) } catch (e) { flash(false, (e as Error).message); return }
    const ok = typeof okText === 'function' ? okText(res) : okText
    if (patch) setSt(s => (s ? patch(s) : s))
    flash(true, ok)
    // 動作已經成功；之後重新載入失敗只是畫面沒更新，不要講成動作失敗
    const seq = ++reloadSeq.current
    const monday = wk?.monday ?? '', month = mo?.month ?? '', hadRec = !!rec
    setSyncing(n => n + 1)
    try {
      // 一個一個讀：同時送好幾個請求比較容易遇到 Google 的 404 錯誤頁
      const s = await api.adminGetState()
      const w = keepWeek ? null : await api.adminGetWeek(monday)
      const m = month && !keepWeek ? await api.adminGetMonth(month + '-01') : null
      const r = hadRec ? await api.adminGetRecordSessions() : null // 後端有記錄表快取，只有這次改到的學生會重開
      if (seq !== reloadSeq.current) return // 這段時間又做了別的動作：交給較新的那次重新載入
      setSt(s)
      if (w) setWk(c => (!c || c.monday === w.monday ? w : c)) // 等待中換到別週了就不蓋掉
      if (r) setRec(r)
      if (!keepWeek) setMonths(c => { // 其他月份的快取可能過時，丟掉（但保留現在正在看的那個月）
        const cur = moKeyRef.current
        return { ...(cur && c[cur] ? { [cur]: c[cur] } : {}), ...(m ? { [m.month]: m } : {}) }
      })
    } catch (e) {
      if (seq === reloadSeq.current) flash(false, `${ok}，但重新載入畫面失敗，請重新整理頁面。（${(e as Error).message}）`)
    } finally { setSyncing(n => n - 1) }
  }
  /** 改預約狀態：先在畫面上改好，不用等重新載入 */
  const statusPatch = (id: string, v: string) => (s: AdminState): AdminState =>
    ({ ...s, pending: s.pending.filter(p => p.id !== id), bookings: s.bookings.map(b => (b.id === id ? { ...b, status: v } : b)) })


  const saveVideo = async (it: PendingVideo, url: string) => {
    try {
      const m = await run('填入影片連結中…', () => api.adminSetVideoLink(it.name, it.start, url))
      setPv(p => p && { ...p, items: p.items.filter(x => !(x.name === it.name && x.start === it.start)) })
      flash(true, `${it.name}：${m}`)
    } catch (e) { flash(false, (e as Error).message) }
  }

  // 體驗課：行事曆有其他行程時後端回「CLASH:…」，問過老師再強制約
  const bookTrial = async (name: string, start: string, force: boolean): Promise<boolean> => {
    try {
      const r = await run('建立體驗課中（Zoom、行事曆），約需數秒…', () => api.adminBookTrial(name, start, force))
      await act('重新載入中…', async () => r, `已約好「${r.topic}」${r.zoom ? '，Zoom 已建立' : `，但沒有 Zoom 連結：${r.note}`}`)
      return true
    } catch (e) {
      const m = (e as Error).message
      if (m.startsWith('CLASH:')) return confirm(`${m.slice(6)}\n\n仍要在這個時間約體驗課？`) ? bookTrial(name, start, true) : false
      flash(false, m); return false
    }
  }

  // 老師代約：同體驗課，行事曆有其他行程時問過再強制約
  const bookFor = async (name: string, start: string, length: number, force: boolean): Promise<boolean> => {
    try {
      const r = await run('代約中（建立 Zoom、寫入記錄表、更新行事曆），約需數秒…', () => api.adminBookFor(name, start, length, force))
      await act('重新載入中…', async () => r, `已幫 ${name} 約好 ${T(start)}${r.zoom ? '，Zoom 已建立' : '，但沒有 Zoom 連結（看「錯誤訊息」）'}`)
      return true
    } catch (e) {
      const m = (e as Error).message
      if (m.startsWith('CLASH:')) return confirm(`${m.slice(6)}\n\n仍要在這個時間幫 ${name} 約課？`) ? bookFor(name, start, length, true) : false
      flash(false, m); return false
    }
  }

  const dismissNote = async (id: string) => {
    try {
      await run('標成已讀中…', () => api.adminDismissNote(id))
      setSt(s => s && { ...s, issues: s.issues?.filter(x => x.id !== id) })
    } catch (e) { flash(false, (e as Error).message) }
  }

  const retryRecord = async (id: string) => {
    try {
      const msg = await run('重新寫入記錄表中…', () => api.adminRetryRecord(id))
      const ok = /^已寫入|已有這一堂/.test(msg)
      flash(ok, '記錄表：' + msg)
      if (ok) setSt(s => s && { ...s, issues: s.issues?.filter(x => x.id !== id) })
      else setSt(await api.adminGetState())
    } catch (e) { flash(false, (e as Error).message) }
  }

  const save = async () => {
    if (!draft) return
    try {
      const s = await run('儲存開放時段中…', async () => { await api.adminSaveRules(serialize(draft, wk?.today ?? todayStr())); return api.adminGetState() })
      setSt(s); setDraft(buildDraft(s.rules)); setDirty(false); flash(true, '已儲存開放時段')
    } catch (e) { flash(false, (e as Error).message) }
  }
  const goSec = (k: Sec) => { setSec(k); setMsg(null); try { localStorage.setItem(SEC_KEY, k) } catch { /* 存不了就算了 */ } window.scrollTo(0, 0) }

  if (needKey) {
    return (
      <div className="bk">
        <h1>老師管理</h1>
        <p className="bk-sub">請輸入管理密鑰（在 Apps Script 執行 createAdminKey 取得）。密鑰只會存在這個瀏覽器。</p>
        {keyMsg && <div className="bk-msg err">{keyMsg}</div>}
        <div className="bk-card">
          <input className="full" type="password" autoComplete="off" placeholder="管理密鑰" value={keyInput} onChange={e => setKeyInput(e.target.value)} />
          <button className="primary" onClick={() => { setAdminKey(keyInput.trim()); setKeyMsg(''); setNeedKey(false) }}>進入</button>
        </div>
      </div>
    )
  }
  if (!st || !draft) return <div className="bk"><h1>老師管理</h1>{keyMsg ? <div className="bk-msg err">{keyMsg}</div> : <p className="bk-muted">載入中…</p>}<Diag lines={diag} fatal={fatal} />{busy.n > 0 && <Busy text={busy.text} />}</div>

  return (
    <div className="bk wide">
      <h1>老師管理</h1>
      <TzBar tz={tz} setTz={setTz} auto={tzAuto} />
      <Diag lines={diag} fatal={fatal} />
      {msg && <div className={`bk-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
      <div className="mgr-shell">
        <nav className="mgr-side">
          {SECS.map(([k, n]) => (
            <button key={k} className={sec === k ? 'sel' : ''} onClick={() => goSec(k)}>{n}{k === 'upcoming' && (() => { const n = upcoming.filter(u => isActive(u.status) && fromBase(u.start, tz).slice(0, 10) === msIn(now, tz).slice(0, 10)).length; return n > 0 && <span className="mgr-badge" title="今天的課">{n}</span> })()}{k === 'pending' && st.pending.length > 0 && <span className="mgr-badge">{st.pending.length}</span>}{k === 'issues' && !!st.issues?.length && <span className="mgr-badge">{st.issues.length}</span>}{k === 'videos' && !!pv?.items.length && <span className="mgr-badge">{pv.items.length}</span>}{k === 'classwork' && !!cwTodo && <span className="mgr-badge">{cwTodo}</span>}</button>
          ))}
          {/* 其他工具：另開分頁，不影響這頁尚未儲存的開放時段 */}
          <a className="mgr-tool" href="#/reading/stroke-editor" target="_blank" rel="noopener noreferrer">✏️ 筆順錄製工具</a>
          <a className="mgr-tool" href="#/reading/dictation-review" target="_blank" rel="noopener noreferrer">🎧 聽寫片段審查</a>
          <a className="mgr-tool" href="#/song" target="_blank" rel="noopener noreferrer">🎵 歌詞跟讀</a>
        </nav>
        <div className="mgr-content">
          {sec === 'upcoming' && (
            <UpcomingAdmin bookings={st.bookings} rec={rec} students={st.students} tz={tz} now={now}
              onStatus={(id, v) => act('處理中…', () => api.adminSetStatus(id, v), v === '已取消' ? '已取消這堂課' : `已更新為${v}`, false, statusPatch(id, v))}
              onCancelRec={(name, start) => act('清除記錄表中…', () => api.adminCancelRecordLesson(name, start), '已從記錄表取消這堂課')}
              onRefresh={async () => {
                // 重新整理＝重開每份記錄表（老師可能直接在試算表改過，後端快取還是舊的）
                try {
                  const [s, r] = await run('重新載入中（重新讀取每位學生的記錄表）…', async () => [await api.adminGetState(), await api.adminGetRecordSessions(true)] as const)
                  setSt(s); if (!dirty) setDraft(buildDraft(s.rules)); setRec(r)
                } catch (e) { flash(false, (e as Error).message) }
              }} />
          )}

          {sec === 'sched' && (
            <>
              <div className="bk-card">
                <div className="mgr-tabs">
                  <button className={tab === 'cal' ? 'sel' : ''} onClick={() => { setTab('cal'); setMsg(null) }}>行事曆</button>
                  <button className={tab === 'reg' ? 'sel' : ''} onClick={() => { setTab('reg'); setMsg(null) }}>固定時間</button>
                </div>
                {tab === 'cal' && (
                  <div className="bk-row" style={{ marginBottom: 8 }}>
                    <button className={calView === 'month' ? 'sel' : ''} onClick={() => goCal('month')}>月</button>
                    <button className={calView === 'week' ? 'sel' : ''} onClick={() => goCal('week')}>週</button>
                  </div>
                )}
                <p className="bk-muted" style={{ marginTop: 0 }}>{tab === 'reg' ? '每週固定開放的時段，套用到每一個星期。' : calView === 'month' ? '整個月的課（待確認／已確認）與行事曆其他行程。點某一天切到那一週，在週檢視調整開放時段。' : '某一週的實際日期。改動只影響那一天（單日設定），不會改到固定時間。'} 時間為上方顯示的所在地時間（存檔時自動換回台北時間）。</p>
                {tab === 'cal' && calView === 'month' ? (moErr ? <div className="bk-msg err">{moErr}</div> : <MonthGrid mo={mo} draft={draft} tz={tz} onMonth={loadMonth} onDay={date => goCal('week', date)} />)
                : tab === 'cal' && weekErr ? <div className="bk-msg err">{weekErr}</div> : (
                  <ScheduleGrid
                    tab={tab} draft={draft} wk={wk} tz={tz}
                    onPaint={(key, mins, on) => { setDraft(d => paintCells(d!, tab, key, mins, on)); setDirty(true) }}
                    onNote={date => {
                      const label = prompt('休假說明（只有老師看得到，不會關閉時段；要關的時段請在格子上點掉。清空＝刪除）', draft.notes[date] ?? '休假')
                      if (label === null) return
                      setDraft(setNote(draft, date, label)); setDirty(true)
                    }}
                    onWeek={loadWeek}
                  />
                )}
                <div className="mgr-legend">
                  {!(tab === 'cal' && calView === 'month') && <span><i style={{ background: 'color-mix(in srgb, var(--bk-ok) 38%, var(--card))' }} />開放預約</span>}
                  {tab === 'cal' && <>
                    <span><i style={{ background: 'color-mix(in srgb, var(--bk-priv) 28%, var(--card))', borderColor: 'var(--bk-priv)' }} />私下學生</span>
                    <span><i style={{ background: 'color-mix(in srgb, var(--bk-at) 26%, var(--card))', borderColor: 'var(--bk-at)' }} />AmazingTalker</span>
                    <span><i style={{ borderStyle: 'dashed' }} />虛線＝待確認</span>
                    <span><i style={{ background: 'var(--bk-soft)' }} />其他行程</span>
                  </>}
                </div>
                {dirty && (
                  <div className="mgr-savebar">
                    <span>有尚未儲存的變更</span>
                    <span className="bk-row"><button onClick={() => { setDraft(buildDraft(st.rules)); setDirty(false); setMsg(null) }}>還原</button><button className="primary" onClick={save}>儲存</button></span>
                  </div>
                )}
              </div>
              <p className="bk-muted">點格子就能開放或取消開放（滑鼠可拖曳多格）。學生只會在綠色格子中、扣掉行事曆已有行程後，看到可預約的時段。「休假說明」只是給自己看的提醒（會顯示在月曆上），不會關閉時段，學生也看不到。</p>
            </>
          )}

          {sec === 'pending' && (
            <div className="bk-card">
              <h2>待確認的私下預約</h2>
              {st.pending.length ? st.pending.map(p => (
                <div className="bk-item" key={p.id}>
                  <div>{p.name}　{T(p.start)}（{p.length} 分）<div className="bk-muted">{p.note}</div></div>
                  <div className="bk-row">
                    <button className="primary" onClick={() => act('處理預約中（建立 Zoom、寫入記錄表、更新行事曆），約需數秒…', () => api.adminSetStatus(p.id, '已確認'), `已確認 ${p.name} 的預約`, false, statusPatch(p.id, '已確認'))}>確認</button>
                    <button className="danger" onClick={() => act('處理預約中…', () => api.adminSetStatus(p.id, '已拒絕'), `已拒絕 ${p.name} 的預約`, false, statusPatch(p.id, '已拒絕'))}>拒絕</button>
                  </div>
                </div>
              )) : <p className="bk-muted">目前沒有待確認的預約。</p>}
              <p className="bk-muted">確認後，記得到 AmazingTalker 手動關閉同一時段。</p>
            </div>
          )}

          {sec === 'bookfor' && <BookForAdmin students={st.students} tz={tz} onBook={bookFor} />}

          {sec === 'trial' && (
            <TrialAdmin bookings={st.bookings} tz={tz} onBook={bookTrial}
              onCancel={id => act('取消體驗課中…', () => api.adminSetStatus(id, '已取消'), '已取消體驗課', false, statusPatch(id, '已取消'))} />
          )}

          {sec === 'issues' && (
            <div className="bk-card">
              <h2>預約的錯誤訊息</h2>
              <p className="bk-muted">試算表「預約」分頁備註裡記下的錯誤（Zoom 建立失敗、記錄表寫入失敗等）。處理完按 × 標成已讀；同一筆之後若又有新的錯誤，會再出現。</p>
              {!st.issues ? <p className="bk-muted">後端尚未更新，請重新部署 Apps Script。</p>
                : st.issues.length ? st.issues.map(it => (
                  <div className="bk-item" key={it.id}>
                    <div>
                      {it.name}　{T(it.start)}<span className="bk-muted">（{it.id}・{it.source}・{it.status}）</span>
                      {it.items.map((t, i) => <div key={i} className="bk-muted">・{t}</div>)}
                    </div>
                    <div className="bk-row">
                      {it.status === '已確認' && it.items.some(t => t.startsWith('記錄表')) &&
                        <button onClick={() => retryRecord(it.id)}>重新寫入記錄表</button>}
                      <button title="已讀" aria-label="標成已讀" onClick={() => dismissNote(it.id)}>×</button>
                    </div>
                  </div>
                )) : <p className="bk-muted">目前沒有未讀的錯誤訊息。</p>}
            </div>
          )}

          {sec === 'videos' && (
            <div className="bk-card">
              <div className="bk-row between">
                <h2 style={{ margin: 0 }}>待補錄影</h2>
                <button onClick={() => { pvForce.current = true; setPv(null) }}>重新整理</button>
              </div>
              <p className="bk-muted">有勾「需要課後錄影」的學生，上完課但記錄表「影片連結」還空白的課（從勾選那天起算）。連續的課算一支影片。貼上連結按儲存，會寫進學生記錄表那一堂，學生在「我的課程與作業」就看得到。</p>
              {!pv ? <p className="bk-muted">載入中…（要打開需錄影學生的記錄表，約需數秒）</p>
                : pv.items.length ? pv.items.map(it => <PendingVideoItem key={it.name + it.start} it={it} tz={tz} onSave={url => saveVideo(it, url)} />)
                : <p className="bk-muted">影片連結都補齊了。</p>}
              {pv && pv.problems.length > 0 && (
                <div className="bk-msg warn">
                  以下學生需要錄影，但沒辦法檢查：
                  {pv.problems.map(p => <div key={p.name}>・{p.name}：{p.reason}</div>)}
                </div>
              )}
            </div>
          )}

          {sec === 'homework' && (
            <div className="bk-card">
              <div className="bk-row between">
                <h2 style={{ margin: 0 }}>學生互動練習紀錄</h2>
                <button onClick={() => { setHw(null) }}>重新整理</button>
              </div>
              <p className="bk-muted">學生在作業頁按「送出作業」後出現在這裡（最近 300 筆，新的在上面）。同一課重做會多一筆，學生頁顯示最近一次。資料也存在試算表的「作業」分頁。</p>
              {!hw ? <p className="bk-muted">載入中…</p> : hw.length === 0 ? <p className="bk-muted">還沒有學生送出作業。</p> : (
                <div className="mgr-scroll">
                  <table className="mgr-table">
                    <thead><tr><th>繳交時間</th><th>學生</th><th>課別</th><th>聽音選字</th><th>聽寫</th><th>斷句</th></tr></thead>
                    <tbody>{hw.map((r, i) => <tr key={i}><td>{fromBase(r.time, tz).slice(5).replace('-', '/')}</td><td>{r.name}</td><td>{homeworkLessonLabel(r.lesson)}</td><td>{r.listen}</td><td>{r.typing}</td><td>{r.parse || ''}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {sec === 'classwork' && <ClassWorkAdmin api={api} run={run} flash={flash} onTodo={setCwTodo} />}

          {sec === 'backend' && (
            <BackendSettings links={backend} st={st} onSave={v => {
              try { localStorage.setItem(BACKEND_KEY, JSON.stringify(v)) } catch { /* 存不了就算了 */ }
              setBackend(v); flash(true, '已儲存後台連結（只存在這個瀏覽器）')
            }} />
          )}
          {sec === 'links' && (
            <div className="bk-card">
              <h2>課程入口</h2>
              <p className="bk-muted" style={{ marginTop: 0 }}>都會另開新分頁，不影響這頁尚未儲存的內容。</p>
              <ul className="bk-courses">
                {CATEGORIES.map(c => (
                  <li key={c.key}>
                    {c.to
                      ? <a className="bk-course" href={`#${c.to}`} target="_blank" rel="noopener noreferrer"><strong>{c.title}</strong>{c.skills && <small className="bk-skill">skill：{c.skills.join('、')}</small>}<span className="bk-go">開啟 →</span></a>
                      : <div className="bk-course off"><strong>{c.title}</strong><span className="bk-muted">即將推出</span></div>}
                  </li>
                ))}
              </ul>
              <h2 style={{ marginTop: 20 }}>認字課程工具</h2>
              <div className="bk-row">
                <a className="mgr-link" href="#/reading/chart" target="_blank" rel="noopener noreferrer">子音・母音總表</a>
                <a className="mgr-link" href="#/reading/keyboard" target="_blank" rel="noopener noreferrer">泰文鍵盤</a>
                <a className="mgr-link" href="#/reading/stroke-editor" target="_blank" rel="noopener noreferrer">✏️ 筆順錄製工具</a>
                <a className="mgr-link" href="#/reading/dictation-review" target="_blank" rel="noopener noreferrer">🎧 聽寫片段審查</a>
              </div>
              <h2 style={{ marginTop: 20 }}>各課連結</h2>
              <p className="bk-muted" style={{ marginTop: 0 }}>「作業」是給學生做練習的頁面，可以直接把連結傳給學生（課程頁上有「複製指派連結」，能帶學生姓名）。</p>
              {lessons.flatMap(l => {
                const item = (
                  <div className="bk-item" key={l.id}>
                    <div><b>L{l.number}</b>　{l.title}</div>
                    <div className="bk-row">
                      <a className="mgr-link" href={`#/reading/lesson/${l.id}`} target="_blank" rel="noopener noreferrer">課程頁</a>
                    </div>
                  </div>
                )
                const unit = REVIEW_UNITS.find(u => reviewRange(u).to === l.number)
                return unit ? [item, (
                  <div className="bk-item" key={`review-${unit}`}>
                    <div><b>複習</b>　{reviewTitle(unit)}</div>
                    <div className="bk-row">
                      <a className="mgr-link" href={`#/reading/review/${unit}`} target="_blank" rel="noopener noreferrer">作業複習頁</a>
                    </div>
                  </div>
                )] : [item]
              })}
            </div>
          )}

          {sec === 'students' && (
            <div className="bk-card">
              <h2>學生預約連結</h2>
              {(() => { const n = st.students.filter(s => s.display).length, r = st.students.filter(s => s.recording).length; return (
                <div className="tabs" role="tablist" style={{ marginBottom: 8 }}>
                  {([['all', `全部 ${st.students.length}`], ['private', `私下 ${st.students.length - n}`], ['at', `AmazingTalker ${n}`], ['rec', `需錄影 ${r}`]] as const).map(([k, label]) => (
                    <button key={k} role="tab" aria-selected={who === k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{label}</button>
                  ))}
                </div>
              ) })()}
              {st.students.length ? st.students.filter(s => who === 'rec' ? !!s.recording : who === 'all' || (who === 'at') === !!s.display).map(s => (
                <StudentItem key={s.name} s={s} units={units}
                  onDelete={() => { if (confirm(`確定刪除學生「${s.name}」？他們的連結會立刻失效（預約與作業紀錄會保留）。`)) act('刪除學生中…', () => api.adminDeleteStudent(s.name), `已刪除 ${s.name}`, true) }}
                  onSaveClass={c => act('儲存班級中…', () => api.adminSetClass(s.name, c), c ? `${s.name} 編入「${c}」` : `${s.name} 改成一對一`, true)}
                  onSaveDisplay={d => act('儲存平台名稱中…', () => api.adminSetDisplay(s.name, d), `已儲存 ${s.name} 的平台名稱`, true)}
                  onSaveCourses={list => act('儲存開放課程中…', () => api.adminSetCourses(s.name, list), `已儲存 ${s.name} 的開放課程`, true)}
                  onSaveRecording={on => act('儲存中…', () => api.adminSetRecording(s.name, on), on ? `${s.name} 之後的課會提醒補錄影連結` : `${s.name} 不需要課後錄影`, true).then(() => setPv(null))}
                  onRenew={() => { if (confirm('舊連結會立刻失效，確定嗎？')) act('產生新連結中…', () => api.adminRenewLink(s.name), '已產生新連結') }}
                  onSaveRec={url => act('儲存課程記錄表中…', () => api.adminSetRecord(s.name, url), '已儲存課程記錄表', true)} />
              )) : <p className="bk-muted">還沒有學生。</p>}
              {who === 'at' && (
                <p className="bk-row" style={{ marginTop: 12 }}>
                  <button onClick={() => act('從預約紀錄列入中…', () => api.adminImportPlatformStudents(),
                    r => r.added.length || r.linked.length
                      ? [r.added.length && `新增 ${r.added.length} 位：${r.added.join('、')}`, r.linked.length && `補上平台名稱 ${r.linked.length} 位：${r.linked.join('、')}`].filter(Boolean).join('；')
                      : '預約紀錄裡的 AmazingTalker 學生都已經在列表裡了', true)}>從預約紀錄列入 AmazingTalker 學生</button>
                  <span className="bk-muted">之後收到新的平台預約信，也會自動列入。</span>
                </p>
              )}
              <NewStudent at={who === 'at'} onAdd={(n, e, d) => act('新增學生中…', () => api.adminCreateStudent(n, e, d), d ? '已新增 AmazingTalker 學生' : '已新增學生')} />
              <p className="bk-muted">有填「AmazingTalker 名稱」的學生在平台上預約，他們的連結只會看到「我的課程與作業」，看不到預約。</p>
              <p className="bk-muted">👥 團班：同一班的學生綁<b>同一份課程記錄表</b>就會自動同一班，班級作業互相看得到。想自己取班名或分班，在「班級」欄填同一個名字（手動填的優先）。</p>
              <p className="bk-muted">貼上學生的「課程記錄表」網址後，學生頁會顯示剩餘堂數，確認預約時會自動把日期與 Zoom 連結填進下一堂。</p>
              <p className="bk-muted">新學生也可以用沒有代碼的通用連結（<code>#/book</code>）自己填姓名與 Email，送出後你確認時會自動建檔。</p>
            </div>
          )}
        </div>
      </div>

      {newBar && (
        <div className="mgr-newbar">
          <span>🔔 新預約：{newBar}</span>
          <button className="primary" onClick={async () => {
            try { const s = await run('載入中…', () => api.adminGetState()); setSt(s); if (!dirty) setDraft(buildDraft(s.rules)) } catch (e) { flash(false, (e as Error).message) }
            setNewBar(''); goSec('pending'); document.title = BASE_TITLE
          }}>查看</button>
        </div>
      )}
      {busy.n > 0 && <Busy text={busy.text} />}
      {syncing > 0 && busy.n === 0 && <div className="mgr-sync"><i />更新畫面中…</div>}
    </div>
  )
}

const Diag = ({ lines, fatal, always }: { lines: string[]; fatal: string; always?: boolean }) => (fatal || always || lines.some(l => l.includes('✗'))) ? (
  <pre className="mgr-diag">{fatal && `頁面錯誤：${fatal}\n`}{lines.join('\n')}</pre>
) : null

const Busy = ({ text }: { text: string }) => <div className="mgr-busy"><div><i /><span>{text}</span></div></div>

function StudentItem({ s, units, onRenew, onSaveRec, onSaveCourses, onSaveDisplay, onSaveClass, onSaveRecording, onDelete }: { s: StudentRow; units: Unit[]; onRenew: () => void; onDelete: () => void; onSaveRec: (url: string) => void; onSaveCourses: (list: string[]) => void; onSaveDisplay: (display: string) => void; onSaveClass: (cls: string) => void; onSaveRecording: (on: boolean) => void }) {
  const manual = s.clsManual ?? s.cls ?? '' // 舊版後端沒有 clsManual
  const [cls, setCls] = useState(manual)
  const [url, setUrl] = useState(s.record ?? '')
  const [display, setDisplay] = useState(s.display ?? '')
  const [courses, setCourses] = useState<string[]>(s.courses)
  const [copied, setCopied] = useState(false)
  return (
    <div className="bk-item">
      <div>{s.name}{s.display && <span className="mgr-at">AT・{s.display}</span>}{s.cls && <span className="mgr-rec">👥 {s.cls}</span>}{s.recording && <span className="mgr-rec">🎥 錄影</span>}<div className="bk-muted">{s.email}</div>{s.token && <div className="mgr-link">{linkOf(s)}</div>}</div>
      <div className="bk-row">
        {s.token && <button onClick={() => navigator.clipboard.writeText(linkOf(s)).then(() => setCopied(true))}>{copied ? '已複製' : '複製連結'}</button>}
        <button onClick={onRenew}>{s.token ? '換新連結' : '產生連結'}</button>
        <button className="danger" onClick={onDelete}>刪除</button>
      </div>
      <div className="mgr-courses">
        <span className="bk-muted">開放課程</span>
        {[...units.map(u => ({ id: u.id, label: `認字 ${unitLabel(u)}` })), ...convLevels().flatMap(lv => convUnits(lv).map(u => ({ id: u.id, label: `${levelTitle(lv).replace('泰語', '')} ${unitLabel(u)}` }))), ...WHOLE_COURSES.map(c => ({ id: c.key, label: c.title }))].map(o => (
          <label key={o.id}><input type="checkbox" checked={courses.includes(o.id)} onChange={e => setCourses(c => (e.target.checked ? [...c, o.id] : c.filter(x => x !== o.id)))} />{o.label}</label>
        ))}
        <button disabled={sameSet(courses, s.courses)} onClick={() => onSaveCourses(courses)}>儲存</button>
      </div>
      <div className="bk-row" style={{ flexBasis: '100%' }}>
        <input style={{ flex: 1, minWidth: 200 }} placeholder="課程記錄表（試算表網址）" value={url} onChange={e => setUrl(e.target.value)} />
        <button onClick={() => onSaveRec(url)}>儲存</button>
        {/^https?:/.test(s.record ?? '') && <a className="mgr-link" href={s.record} target="_blank" rel="noopener noreferrer">開啟記錄表</a>}
      </div>
      <div className="bk-row" style={{ flexBasis: '100%' }}>
        <input style={{ flex: 1, minWidth: 200 }} placeholder="AmazingTalker 名稱（平台學生才填）" value={display} onChange={e => setDisplay(e.target.value)} />
        <button disabled={display.trim() === (s.display ?? '')} onClick={() => onSaveDisplay(display)}>儲存</button>
      </div>
      <div className="bk-row" style={{ flexBasis: '100%' }}>
        <input style={{ flex: 1, minWidth: 200 }} placeholder={s.cls && !manual ? `班級：自動（${s.cls}）` : '班級：留空＝綁同一份記錄表的人自動同一班'} value={cls} onChange={e => setCls(e.target.value)} />
        <button disabled={cls.trim() === manual} onClick={() => onSaveClass(cls.trim())}>儲存</button>
      </div>
      <div className="mgr-courses">
        <label><input type="checkbox" checked={!!s.recording} onChange={e => onSaveRecording(e.target.checked)} />🎥 需要課後錄影</label>
        {s.recording && <span className="bk-muted">{s.recording > '2000-01-01' ? `${s.recording.slice(5).replace('-', '/')} 起的課會列入「待補錄影」` : '所有上過的課都會列入「待補錄影」'}{!s.record && '（要先綁定課程記錄表，才能存影片連結）'}</span>}
      </div>
    </div>
  )
}

function PendingVideoItem({ it, tz, onSave }: { it: PendingVideo; tz: string; onSave: (url: string) => void }) {
  const [url, setUrl] = useState('')
  return (
    <div className="bk-item">
      <div>
        {it.name}　{it.dateOnly ? it.start.slice(5, 10).replace('-', '/') : `${fromBase(it.start, tz).slice(5, 16).replace('-', '/')}–${fromBase(it.end, tz).slice(11, 16)}`}・第 {it.no} 堂
        {it.progress && <div className="bk-muted">{it.progress}</div>}
      </div>
      <div className="bk-row" style={{ flexBasis: '100%' }}>
        <input style={{ flex: 1, minWidth: 200 }} placeholder="貼上影片連結（https://…）" value={url} onChange={e => setUrl(e.target.value)} />
        <button className="primary" disabled={!url.trim()} onClick={() => onSave(url.trim())}>儲存</button>
        {/^https?:/.test(it.record) && <a className="mgr-link" href={it.record} target="_blank" rel="noopener noreferrer">開啟記錄表</a>}
      </div>
    </div>
  )
}

function BackendSettings({ links, st, onSave }: { links: BackendLinks; st: AdminState; onSave: (v: BackendLinks) => void }) {
  const [sheet, setSheet] = useState(links.sheet), [script, setScript] = useState(links.script)
  const bad = (u: string) => !!u.trim() && !/^https:\/\//.test(u.trim())
  const open = (u?: string) => u ? <a className="mgr-link" href={u} target="_blank" rel="noopener noreferrer">開啟</a> : null
  // 欄位留空時，改用後端回報的網址：有就做成按鈕，沒有就提示要貼上
  const reported = (u: string | undefined, label: string) => u
    ? <div className="bk-row"><span className="bk-muted">後端回報：</span><a className="mgr-link" href={u} title={u} target="_blank" rel="noopener noreferrer">{label}</a></div>
    : <p className="bk-muted">後端回報：（舊版後端沒有回報，請貼上網址）</p>
  return (
    <div className="bk-card">
      <h2>後台設定</h2>
      <p className="bk-muted" style={{ marginTop: 0 }}>綁定後，按各欄旁的「開啟」就能進去檢查資料與部署。網址只存在這個瀏覽器，換電腦要再貼一次。留空＝用後端回報的網址（後端要部署新版才有）。</p>
      <h3>後台試算表</h3>
      <p className="bk-muted">預約、學生、作業、信件紀錄、開放時段都寫在這份試算表。</p>
      <div className="bk-row">
        <input style={{ flex: 1, minWidth: 200 }} placeholder="https://docs.google.com/spreadsheets/d/…" value={sheet} onChange={e => setSheet(e.target.value)} />
        {open(sheet.trim() && !bad(sheet) ? sheet.trim() : undefined)}
      </div>
      {!sheet.trim() && reported(st.sheetUrl, '📊 開啟後端回報的試算表')}
      <h3>Apps Script 專案</h3>
      <p className="bk-muted">在試算表「擴充功能 → Apps Script」打開後，複製瀏覽器網址列貼上；部署新版本在右上角「部署 → 管理部署作業」。</p>
      <div className="bk-row">
        <input style={{ flex: 1, minWidth: 200 }} placeholder="https://script.google.com/home/projects/…/edit" value={script} onChange={e => setScript(e.target.value)} />
        {open(script.trim() && !bad(script) ? script.trim() : undefined)}
      </div>
      {!script.trim() && reported(st.scriptUrl, '⚙️ 開啟後端回報的 Apps Script')}
      {(bad(sheet) || bad(script)) && <div className="bk-msg err">網址要以 https:// 開頭</div>}
      <div className="bk-row" style={{ marginTop: 12 }}>
        <button className="primary" disabled={bad(sheet) || bad(script) || (sheet.trim() === links.sheet && script.trim() === links.script)} onClick={() => onSave({ sheet: sheet.trim(), script: script.trim() })}>儲存</button>
      </div>
      <h3>目前連線的網頁應用程式</h3>
      <p className="bk-muted">網站呼叫的 /exec 網址（寫在 src/reservation/api.ts）。部署成「新版本」網址不會變；若「新增部署作業」產生新網址，要更新這裡。</p>
      <div className="mgr-link" style={{ wordBreak: 'break-all' }}>{ENDPOINT || '（未設定，使用假資料）'}</div>
    </div>
  )
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

// 在「AmazingTalker」分頁新增時填平台名稱（必填），新學生直接歸在平台學生
function NewStudent({ at, onAdd }: { at: boolean; onAdd: (name: string, email: string, display: string) => void }) {
  const [n, setN] = useState(''), [e, setE] = useState(''), [d, setD] = useState('')
  return (
    <div className="bk-row" style={{ marginTop: 12 }}>
      <input placeholder="姓名" value={n} onChange={x => setN(x.target.value)} />
      {at
        ? <input placeholder="AmazingTalker 名稱（和平台上一字不差）" value={d} onChange={x => setD(x.target.value)} />
        : <input type="email" placeholder="Email" value={e} onChange={x => setE(x.target.value)} />}
      <button disabled={at && !d.trim()} onClick={() => { onAdd(n, at ? '' : e, at ? d : ''); setN(''); setE(''); setD('') }}>{at ? '新增 AmazingTalker 學生' : '新增學生'}</button>
    </div>
  )
}
