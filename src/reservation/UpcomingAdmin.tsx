import { useEffect, useMemo, useState } from 'react'
import type { Booking, RecSession, StudentRow } from './types'
import { baseMs, fromBase, msIn, wdName } from './tz'

// 學生預約頁就在同一個網站：<網站>/#/book?t=<代碼>
export const linkOf = (s: StudentRow) => `${location.origin}${location.pathname}#/book?t=${s.token}`

/** 合併前的一筆：有 id＝預約表，沒有＝只在記錄表裡 */
export interface UpItem { id?: string; name: string; source: string; status: string; start: string; end: string; zoom: string }
/** 一堂（前後相連、同一位學生、同一個 Zoom 的課合成一筆）。start／end 是台北時間字串 */
export interface UpSession extends UpItem { items: UpItem[] }

const GRACE = 15 // 下課後 15 分鐘內還列著（跟學生頁「進入教室」一樣）
const STATUSES = ['待確認', '已確認', '已拒絕', '已過期', '已取消']
export const isActive = (status: string) => status === '待確認' || status === '已確認'
const toStr = (ms: number) => msIn(ms, 'Asia/Taipei')

/** 預約表＋記錄表裡另外排的課，由近到遠。預設只列還沒結束、有效（或請人工確認）的；all＝連已取消、剛結束的也列 */
export function upcomingSessions(bookings: Booking[], rec: RecSession[] | null, now: number, all = false): UpSession[] {
  const list: UpItem[] = []
  bookings.forEach(b => {
    if (!all && !isActive(b.status) && b.status !== '請人工確認') return
    list.push({ id: b.id, name: b.name, source: b.source, status: b.status, start: b.start, end: toStr(baseMs(b.start) + Number(b.length) * 60000), zoom: b.zoom || '' })
  })
  rec?.forEach(r => list.push({ name: r.name, source: '記錄表', status: '已確認', start: r.start, end: r.end, zoom: r.zoom || '' }))
  list.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
  const out: UpSession[] = []
  list.forEach(x => {
    if (!all && baseMs(x.end) + GRACE * 60000 < now) return
    const last = out.find(o => o.name === x.name && o.status === x.status && baseMs(x.start) >= baseMs(o.end) - 60000 && baseMs(x.start) - baseMs(o.end) <= 5 * 60000 && (!o.zoom || !x.zoom || o.zoom === x.zoom))
    if (last) { if (x.end > last.end) last.end = x.end; if (!last.zoom) last.zoom = x.zoom; last.items.push(x) } else out.push({ ...x, items: [x] })
  })
  return out
}

const dayLabel = (date: string, today: string, tomorrow: string) =>
  `${date === today ? '今天　' : date === tomorrow ? '明天　' : ''}${date.slice(5).replace('-', '/')}（${wdName(date)}）`

function until(now: number, s: UpSession) {
  const a = baseMs(s.start), b = baseMs(s.end)
  if (now >= a && now <= b) return { text: '上課中', hot: true }
  if (now > b) return { text: now - b <= GRACE * 60000 ? '剛下課' : '已結束', hot: false }
  const m = Math.round((a - now) / 60000)
  if (m < 60) return { text: `${m} 分鐘後`, hot: m <= 10 }
  if (m < 24 * 60) return { text: `${Math.floor(m / 60)} 小時 ${m % 60 ? `${m % 60} 分` : ''}後`, hot: false }
  return null
}

interface Props {
  bookings: Booking[]; rec: RecSession[] | null; students: StudentRow[]; tz: string; now: number
  onRefresh: () => void
  /** 改預約表那一筆的狀態（取消＝改成「已取消」） */
  onStatus: (id: string, status: string) => void
  /** 取消只寫在記錄表裡的課 */
  onCancelRec: (name: string, start: string) => void
}

export default function UpcomingAdmin({ bookings, rec, students, tz, now, onRefresh, onStatus, onCancelRec }: Props) {
  const [all, setAll] = useState(false)
  const sessions = useMemo(() => upcomingSessions(bookings, rec, now, all), [bookings, rec, now, all])
  const today = msIn(now, tz).slice(0, 10), tomorrow = msIn(now + 864e5, tz).slice(0, 10)
  const groups: [string, UpSession[]][] = []
  sessions.forEach(s => {
    const d = fromBase(s.start, tz).slice(0, 10)
    const g = groups[groups.length - 1]
    if (g && g[0] === d) g[1].push(s); else groups.push([d, [s]])
  })
  const active = sessions.filter(s => isActive(s.status))
  const noZoomYet = active.length > 0 && active.every(s => !s.zoom) // 舊版後端不回傳 Zoom 連結
  return (
    <div className="bk-card">
      <div className="bk-row between">
        <h2 style={{ margin: 0 }}>上課與預約</h2>
        <button onClick={onRefresh}>重新整理</button>
      </div>
      <p className="bk-muted">預約表裡待確認／已確認的課，加上學生記錄表裡另外排的課（前後相連的課合成一筆）。按「進入教室」直接開 Zoom；下課 15 分鐘後從列表消失。要取消或改狀態，按那堂課下面的「管理預約」。</p>
      <div className="tabs" role="tablist" style={{ marginBottom: 8 }}>
        {([[false, '即將上課'], [true, '全部（含已取消、剛結束）']] as const).map(([k, label]) => (
          <button key={label} role="tab" aria-selected={all === k} className={all === k ? 'on' : ''} onClick={() => setAll(k)}>{label}</button>
        ))}
      </div>
      {!rec && <p className="bk-muted">讀取學生記錄表中…（記錄表裡另外排的課稍後出現）</p>}
      {!sessions.length ? <p className="bk-muted">{all ? '沒有預約。' : '目前沒有即將上的課。'}</p> : groups.map(([d, list]) => (
        <div key={d} className="up-day">
          <h3 className={d === today ? 'today' : ''}>{dayLabel(d, today, tomorrow)}</h3>
          {list.map(s => {
            const st = students.find(x => x.name === s.name)
            const on = isActive(s.status)
            const u = on ? until(now, s) : null
            const at = s.source === 'AmazingTalker'
            return (
              <div className={`bk-item up-item${u?.hot ? ' hot' : ''}${on || s.status === '請人工確認' ? '' : ' off'}`} key={(s.id ?? '記錄表' + s.name) + s.start}>
                <div>
                  <b>{fromBase(s.start, tz).slice(11, 16)}–{fromBase(s.end, tz).slice(11, 16)}</b>　{s.name}
                  {at ? <span className="mgr-at">AT</span> : s.source === '記錄表' ? <span className="up-tag">記錄表</span> : s.source === '體驗課' && <span className="up-tag">體驗課</span>}
                  {s.status !== '已確認' && <span className="up-pend">{s.status}</span>}
                  {u && <span className={`up-when${u.hot ? ' hot' : ''}`}>{u.text}</span>}
                  <div className="bk-muted">{Math.round((baseMs(s.end) - baseMs(s.start)) / 60000)} 分{s.items.length > 1 ? `（${s.items.length} 堂連上）` : ''}</div>
                </div>
                <div className="bk-row">
                  {!on ? null : s.zoom
                    ? <a className={`bk-btn${u?.hot ? ' primary' : ''}`} href={s.zoom} target="_blank" rel="noopener noreferrer">進入教室</a>
                    : <span className="bk-muted">{at ? '在 AmazingTalker 上課' : s.status === '待確認' ? '確認後建立 Zoom' : '沒有 Zoom 連結'}</span>}
                  {st?.token && <a className="bk-btn" href={linkOf(st)} target="_blank" rel="noopener noreferrer">學生頁</a>}
                  {st && /^https?:/.test(st.record ?? '') && <a className="bk-btn" href={st.record} target="_blank" rel="noopener noreferrer">記錄表</a>}
                </div>
                <details className="up-manage">
                  <summary>管理預約</summary>
                  {s.items.map(x => <ManageItem key={(x.id ?? '記錄表') + x.start} x={x} tz={tz} onStatus={onStatus} onCancelRec={onCancelRec} />)}
                </details>
              </div>
            )
          })}
        </div>
      ))}
      <p className="bk-muted">改成「已確認／待確認」會把時段放回行事曆；改成其他狀態會移除行事曆事件。私下預約改成已確認時會建立 Zoom 並寫入記錄表。</p>
      <p className="bk-muted">標「記錄表」的課寫在學生的課程記錄表裡（例如之前手寫的），不在預約表。取消會清掉記錄表那一堂的上課日期與會議連結，並刪除行事曆上同一時間、標題含學生名字的事件；Zoom 會議本身不會被刪除。</p>
      {noZoomYet && <p className="bk-msg warn">都沒有 Zoom 連結：如果應該要有，後端可能還是舊版，請到 Apps Script「管理部署作業 → 新版本」。</p>}
    </div>
  )
}

/** 展開「管理預約」後的一筆：連上的課也是一堂一堂改 */
function ManageItem({ x, tz, onStatus, onCancelRec }: { x: UpItem; tz: string; onStatus: Props['onStatus']; onCancelRec: Props['onCancelRec'] }) {
  const id = x.id
  const when = `${fromBase(x.start, tz).slice(5, 16).replace('-', '/')}–${fromBase(x.end, tz).slice(11, 16)}`
  return (
    <div className="bk-row between">
      <span>{when}<span className="bk-muted">　{x.source}</span></span>
      <div className="bk-row">
        {id === undefined
          ? <button className="danger" onClick={() => { if (confirm(`取消 ${x.name} ${when} 這堂課？會清掉記錄表那一堂的日期與連結，並刪除行事曆上同一時間、標題含學生名字的事件。`)) onCancelRec(x.name, x.start) }}>取消這堂課</button>
          : <>
            {isActive(x.status) && <button className="danger" onClick={() => { if (confirm(`確定取消 ${x.name} ${when} 這堂課？時段會釋放${x.source === 'AmazingTalker' ? '，也請記得到 AmazingTalker 取消' : '，Zoom 會議也會刪除'}。`)) onStatus(id, '已取消') }}>取消這堂課</button>}
            <select aria-label="預約狀態" value={x.status} onChange={e => { const v = e.target.value; if (v !== x.status && confirm(`把 ${x.name} ${when} 這筆預約改成「${v}」？`)) onStatus(id, v) }}>
              {[...STATUSES, ...(STATUSES.includes(x.status) ? [] : [x.status])].map(v => <option key={v}>{v}</option>)}
            </select>
          </>}
      </div>
    </div>
  )
}

/** 每 30 秒更新一次「現在」，讓「幾分鐘後／上課中」跟著走 */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}
