import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getVideoRepository } from '../data/videoRepository'
import type { VideoLesson } from '../video/types'
import { isLocked, isMaking } from '../video/access'
import BackLink from '../reservation/BackLink'
import '../video.css'

/** 影片字庫按鈕：暫時關掉（頁面 /video/words 還在，直接打網址可以開） */
const SHOW_WORDBANK = false

export default function VideoIndex() {
  const [videos, setVideos] = useState<VideoLesson[]>([])
  useEffect(() => { getVideoRepository().listVideos().then(setVideos) }, [])
  return (
    <>
      <p><BackLink to="/" label="所有課程" /></p>
      <h1>影片教學</h1>
      <p className="muted">跟著影片逐句精讀：點句子跳播、自動跟隨、單句循環。</p>
      {SHOW_WORDBANK && <p><Link className="vtog" to="/video/words">📚 影片字庫</Link></p>}
      <ul className="lessons">
        {videos.map(v => (
          <li key={v.id}>
            {isLocked(v) ? (
              <div className="vcard" aria-disabled="true">
                <span className="num">{v.topic}</span>
                <strong className="th">{v.title}</strong>
                <small>{[v.titleZh, v.level].filter(Boolean).join('・')}</small>
                <span className="vcard-cover"><b>🚧 尚在製作</b></span>
              </div>
            ) : (
              <Link to={`/video/${v.id}`}>
                <span className="num">{v.topic}{isMaking(v) && '（🚧 尚在製作，學生點不進去）'}</span>
                <strong className="th">{v.title}</strong>
                <small>{[v.titleZh, v.level].filter(Boolean).join('・')}</small>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
