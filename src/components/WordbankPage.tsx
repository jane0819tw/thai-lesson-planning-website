import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getVideoRepository, rawVocab } from '../data/videoRepository'
import { bankKey, usage, wordbank } from '../data/wordbank'
import type { VideoLesson } from '../video/types'
import { isLocked } from '../video/access'
import { NoteRow } from '../study/NoteRow'
import { speak } from '../audio/speak'
import BackLink from '../reservation/BackLink'
import '../video.css'
import '../song.css'

/** 影片字庫：所有影片講解過的單字，一個字一份解釋和例句，下面列出用在哪幾支影片 */
export default function WordbankPage() {
  const [videos, setVideos] = useState<VideoLesson[]>([])
  const [q, setQ] = useState('')
  useEffect(() => { getVideoRepository().listVideos().then(setVideos) }, [])
  const used = useMemo(() => usage(videos, rawVocab), [videos])
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return wordbank
      .map(e => ({ e, k: bankKey(e.th, e.sense), vids: (used.get(bankKey(e.th, e.sense)) ?? []).filter(v => import.meta.env.DEV || !isLocked(v)) }))
      // 學生只看得到已開放影片裡的字；老師（管理密鑰、本機 dev）看得到全部，包含還沒有影片用到的字
      .filter(x => x.vids.length > 0 || import.meta.env.DEV || !videos.some(v => isLocked(v)))
      .filter(x => !s || [x.e.th, x.e.rom, x.e.zh, x.e.sense ?? ''].some(t => t.toLowerCase().includes(s)))
      .sort((a, b) => a.e.th.localeCompare(b.e.th, 'th'))
  }, [q, used, videos])
  return (
    <>
      <p><BackLink to="/video" label="影片教學" /></p>
      <h1>影片字庫</h1>
      <p className="muted">所有影片講解過的單字。同一個字在每支影片都用同一份解釋和例句。</p>
      <p><input type="search" className="wb-search" placeholder="搜尋泰文、音標或中文" value={q} onChange={e => setQ(e.target.value)} /> <span className="small muted">{list.length} 個字</span></p>
      <div className="nlist">
        {list.map(({ e, k, vids }) => (
          <div key={k} className="wb-item">
            <NoteRow note={{ id: `wb-${k}`, kind: 'word', th: e.th, rom: e.rom, zh: e.sense ? `${e.zh}（${e.sense}）` : e.zh, explain: e.explain, examples: e.examples }} onSpeak={th => speak(th)} />
            <p className="wb-used small muted">
              {vids.length ? <>用在：{vids.map((v, i) => <span key={v.id}>{i > 0 && '、'}<Link to={`/video/${v.id}`}>{v.titleZh || v.title}</Link></span>)}</> : '還沒有影片用到'}
            </p>
          </div>
        ))}
      </div>
    </>
  )
}
