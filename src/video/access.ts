import { getAdminKey } from '../reservation/api'
import type { VideoLesson } from './types'

/** 還沒做好：沒有台詞的空殼，或標了 draft（老師校對中） */
export const isMaking = (v: VideoLesson) => !!v.draft || !v.lines.length

/** 學生點不進去的影片；老師（有管理密鑰）照常開，本機 npm run dev 加 ?edit=1 也能進去校時 */
export const isLocked = (v: VideoLesson, edit = false) =>
  isMaking(v) && !getAdminKey() && !(import.meta.env.DEV && edit)
