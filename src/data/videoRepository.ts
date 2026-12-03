import type { VideoLesson, VideoVocabRef } from '../video/types'
import { byCreated } from './byCreated'
import { resolveVocab } from './wordbank'

// 與 repository.ts 相同的做法：建置時把 data/videos/*.json 打包進來，零後端。
// JSON 裡的 vocab 只寫要講哪些字，解釋和例句在載入時從影片字庫（data/video-wordbank.json）帶入。
type RawVideo = Omit<VideoLesson, 'vocab'> & { vocab?: VideoVocabRef[] }
const modules = import.meta.glob<RawVideo>('../../data/videos/*.json', { eager: true, import: 'default' })
const raws = Object.values(modules)

/** 影片 id → JSON 裡原本的 vocab（字庫頁要知道每支影片指到哪些字） */
export const rawVocab = new Map(raws.map(v => [v.id, v.vocab ?? []]))

export interface VideoRepository {
  listVideos(): Promise<VideoLesson[]>
  getVideo(id: string): Promise<VideoLesson | undefined>
}

class StaticVideoRepository implements VideoRepository {
  private videos: VideoLesson[] = raws
    .map(v => ({ ...v, vocab: v.vocab?.map(r => resolveVocab(r, v.id)) }))
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || byCreated(a, b))
  async listVideos() { return this.videos }
  async getVideo(id: string) { return this.videos.find(v => v.id === id) }
}

let repo: VideoRepository | null = null
export function getVideoRepository(): VideoRepository {
  return (repo ??= new StaticVideoRepository())
}
