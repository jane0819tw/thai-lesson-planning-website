import type { VideoLesson, VideoVocab, VideoVocabRef, WordbankEntry } from '../video/types'
import bankJson from '../../data/video-wordbank.json'

// 影片字庫：所有影片共用的單字解釋和例句（data/video-wordbank.json）
export const wordbank = bankJson as WordbankEntry[]

export const bankKey = (th: string, sense?: string) => (sense ? `${th}｜${sense}` : th)
const byKey = new Map(wordbank.map(e => [bankKey(e.th, e.sense), e]))

export function findWord(th: string, sense?: string): WordbankEntry | undefined {
  return byKey.get(bankKey(th, sense))
}

/** 影片 JSON 的 vocab（只寫 th）→ 完整單字；影片自己寫的欄位蓋過字庫 */
export function resolveVocab(ref: VideoVocabRef, videoId: string): VideoVocab {
  const e = findWord(ref.th, ref.sense)
  if (!e && import.meta.env.DEV) console.warn(`[字庫] ${videoId} 的單字「${bankKey(ref.th, ref.sense)}」不在 data/video-wordbank.json`)
  const { sense: _s, ...own } = ref
  return { rom: '', zh: '', explain: '', ...(e && { rom: e.rom, zh: e.zh, explain: e.explain, examples: e.examples }), ...own }
}

/** 字庫每個字用在哪些影片（字庫頁用） */
export function usage(videos: VideoLesson[], raw: Map<string, VideoVocabRef[]>): Map<string, VideoLesson[]> {
  const m = new Map<string, VideoLesson[]>()
  for (const v of videos) for (const r of raw.get(v.id) ?? []) {
    const k = bankKey(r.th, r.sense)
    m.set(k, [...(m.get(k) ?? []), v])
  }
  return m
}
