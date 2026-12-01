import { Link } from 'react-router-dom'
import type { VideoLesson } from './types'
import '../video.css'

/** 學生直接用網址打開還沒做好的影片時看到的畫面 */
export function MakingNotice({ video }: { video: VideoLesson }) {
  return (
    <div className="vmaking">
      <p className="vmaking-icon">🚧</p>
      <h1>尚在製作</h1>
      <p className="th">{video.title}</p>
      <p className="muted">這支影片的教學還在製作中，完成後就會開放。</p>
      <p><Link className="btn" to="/video">回影片列表</Link></p>
    </div>
  )
}
