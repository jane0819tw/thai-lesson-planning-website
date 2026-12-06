import { useState } from 'react'
import type { Booking } from './types'
import { BASE_TZ, fromBase, msIn, toBase, tzName, wdName } from './tz'

interface Props {
  bookings: Booking[]
  tz: string
  /** 約課；回傳 false＝沒約成（錯誤訊息由 AdminPage 顯示） */
  onBook: (name: string, start: string, force: boolean) => Promise<boolean>
  onCancel: (id: string) => void
}

/** 老師幫還沒上正式課的人約 25 分鐘免費體驗課：填名稱與時間 → 建 Zoom（標題「名稱體驗課」）＋行事曆佔位 */
export default function TrialAdmin({ bookings, tz, onBook, onCancel }: Props) {
  const [name, setName] = useState('')
  const [date, setDate] = useState(() => msIn(Date.now() + 86400000, tz).slice(0, 10))
  const [time, setTime] = useState('19:00')
  const [copied, setCopied] = useState('')
  const clean = name.trim().replace(/\s*體驗課$/, '')
  const ok = !!clean && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time)
  const base = ok ? toBase(`${date} ${time}`, tz) : ''
  const endLocal = ok ? msIn(new Date(`${date}T${time}:00Z`).getTime() + 25 * 60000, 'UTC').slice(11) : ''
  const list = bookings.filter(b => b.source === '體驗課').sort((a, b) => a.start.localeCompare(b.start))
  const W = (s: string) => { const v = fromBase(s, tz); return `${v.slice(5, 10).replace('-', '/')}（${wdName(v.slice(0, 10))}）${v.slice(11, 16)}` }

  const submit = async () => {
    if (!ok) return
    if (await onBook(clean, base, false)) setName('')
  }
  const copy = (t: string, key: string) => { navigator.clipboard?.writeText(t).then(() => { setCopied(key); setTimeout(() => setCopied(''), 1500) }).catch(() => prompt('複製這段文字', t)) }

  return (
    <div className="bk-card">
      <h2>預約體驗課</h2>
      <p className="bk-muted" style={{ marginTop: 0 }}>給還沒上正式課的學生：免費、25 分鐘。會建立 Zoom 會議並在行事曆佔位，不會建學生資料、不寫記錄表、不扣堂數，也不寄信給學生（自己把 Zoom 連結傳給對方）。</p>
      <div className="bk-row" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <input style={{ flex: 1, minWidth: 140 }} placeholder="名稱（例：小明）" value={name} onChange={e => setName(e.target.value)} />
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        <input type="time" step={300} value={time} onChange={e => setTime(e.target.value)} />
        <button className="primary" disabled={!ok} onClick={submit}>預約並建立 Zoom</button>
      </div>
      {ok && (
        <p className="bk-muted">
          Zoom 標題：<b>{clean}體驗課</b>　時間：{date.replace(/-/g, '/')}（{wdName(date)}）{time}–{endLocal}（{tzName(tz)}）
          {tz !== BASE_TZ && base && `　＝台北 ${base.slice(5).replace('-', '/')}`}
        </p>
      )}

      <h2 style={{ marginTop: 20 }}>已約的體驗課</h2>
      {!list.length ? <p className="bk-muted">目前沒有體驗課（只列尚未結束或一天內剛結束的）。</p> : list.map(b => {
        const on = b.status === '已確認'
        return (
          <div className={`bk-item${on ? '' : ' off'}`} key={b.id}>
            <div>
              <b>{W(b.start)}</b>　{b.name}體驗課
              {!on && <span className="up-pend">{b.status}</span>}
              <div className="bk-muted">{b.length} 分{b.zoom ? '' : on ? '・沒有 Zoom 連結（看「錯誤訊息」）' : ''}</div>
            </div>
            {on && (
              <div className="bk-row">
                {b.zoom && <>
                  <a className="bk-btn" href={b.zoom} target="_blank" rel="noopener noreferrer">進入教室</a>
                  <button onClick={() => copy(b.zoom!, b.id)}>{copied === b.id ? '已複製' : '複製連結'}</button>
                </>}
                <button className="danger" onClick={() => { if (confirm(`取消 ${b.name} ${W(b.start)} 的體驗課？Zoom 會議與行事曆事件都會刪除。`)) onCancel(b.id) }}>取消</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
