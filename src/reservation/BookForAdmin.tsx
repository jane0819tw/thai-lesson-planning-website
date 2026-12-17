import { useState } from 'react'
import type { StudentRow } from './types'
import { BASE_TZ, msIn, toBase, tzName, wdName } from './tz'

interface Props {
  students: StudentRow[]
  tz: string
  /** 約課；回傳 false＝沒約成（錯誤訊息由 AdminPage 顯示） */
  onBook: (name: string, start: string, length: number, force: boolean) => Promise<boolean>
}

/** 老師代約：幫已有學生資料的學生約正式課，不受 24 小時與開放時段限制，直接已確認（建 Zoom、寫記錄表、行事曆邀請） */
export default function BookForAdmin({ students, tz, onBook }: Props) {
  const [name, setName] = useState('')
  const [date, setDate] = useState(() => msIn(Date.now(), tz).slice(0, 10))
  const [time, setTime] = useState('19:00')
  const [len, setLen] = useState(25)
  const ok = !!name && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time)
  const base = ok ? toBase(`${date} ${time}`, tz) : ''
  const endLocal = ok ? msIn(new Date(`${date}T${time}:00Z`).getTime() + len * 60000, 'UTC').slice(11) : ''
  // 私下學生排前面（AmazingTalker 學生通常在平台約）
  const list = [...students].sort((a, b) => Number(!!a.display) - Number(!!b.display) || a.name.localeCompare(b.name, 'zh-Hant'))

  const submit = async () => {
    if (!ok) return
    if (!confirm(`幫 ${name} 約 ${date.replace(/-/g, '/')}（${wdName(date)}）${time}–${endLocal}（${len} 分）？\n會直接成立：建立 Zoom、寫進記錄表、寄行事曆邀請給學生。`)) return
    await onBook(name, base, len, false)
  }

  return (
    <div className="bk-card">
      <h2>老師代約</h2>
      <p className="bk-muted" style={{ marginTop: 0 }}>幫學生約正式課，<b>不受 24 小時與開放時段限制</b>。約好直接是「已確認」：建立 Zoom、寫進課程記錄表（扣堂數）、行事曆寄邀請給學生。和行事曆其他行程重疊時會先問你。</p>
      <p className="bk-muted">要幫學生<b>改時間</b>：先到「上課與預約」取消原本那堂，再在這裡約新的時間。</p>
      <div className="bk-row" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={name} onChange={e => setName(e.target.value)} style={{ flex: 1, minWidth: 140 }}>
          <option value="">選擇學生</option>
          {list.map(s => <option key={s.name} value={s.name}>{s.name}{s.display ? `（AT：${s.display}）` : ''}{s.record ? '' : '・未綁記錄表'}</option>)}
        </select>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        <input type="time" step={300} value={time} onChange={e => setTime(e.target.value)} />
        <select value={len} onChange={e => setLen(Number(e.target.value))}>
          <option value={25}>25 分</option>
          <option value={50}>50 分</option>
        </select>
        <button className="primary" disabled={!ok} onClick={submit}>代約</button>
      </div>
      {ok && (
        <p className="bk-muted">
          {name}　{date.replace(/-/g, '/')}（{wdName(date)}）{time}–{endLocal}（{tzName(tz)}）
          {tz !== BASE_TZ && base && `　＝台北 ${base.slice(5).replace('-', '/')}`}
        </p>
      )}
    </div>
  )
}
