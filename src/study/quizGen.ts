import type { StudyNote } from './types'

// 投影片和列印講義共用的測驗題目（單字測驗、填空測驗），用固定亂數，兩邊出的題目一樣。

/** 固定的亂數（同一支影片每次打開選項順序一樣） */
export function seeded(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}
export function shuffle<T>(list: T[], rnd: () => number) {
  const a = [...list]
  for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [a[k], a[j]] = [a[j], a[k]] }
  return a
}

export interface ClozeQ { note: StudyNote; before: string; after: string; rom: string; zh: string }
export interface Cloze { bank: string[]; items: ClozeQ[] }
const CLOZE_COUNT = 5
const BANK_SIZE = 10

/**
 * 填空測驗：從單字的例句裡挑 5 句（每個字最多一句、例句要真的有這個字），把那個字挖空。
 * 影片有指定 picked（例句原文）就照那幾句、照順序出題，不自動抽。
 * 選字區最多 10 個字：5 個答案＋其他單字補到 10 個，5 題共用同一組。
 */
export function clozeQuiz(words: StudyNote[], seed: string, picked?: string[]): Cloze {
  const rnd = seeded(`${seed}:cloze`)
  const can = words.flatMap(note => {
    const ex = note.examples.filter(x => note.th && x.th.includes(note.th))
    return ex.length ? [{ note, ex }] : []
  })
  const chosen = picked?.length
    ? picked.flatMap(th => can.flatMap(({ note, ex }) => ex.filter(x => x.th === th).map(x => ({ note, ex: [x] }))).slice(0, 1))
    : shuffle(can, rnd).slice(0, CLOZE_COUNT)
  const items = chosen.map(({ note, ex }) => {
    const x = ex[Math.floor(rnd() * ex.length)]
    const at = x.th.indexOf(note.th)
    return { note, before: x.th.slice(0, at), after: x.th.slice(at + note.th.length), rom: x.rom, zh: x.zh }
  })
  const answers = items.map(q => q.note.th)
  const others = shuffle([...new Set(words.map(w => w.th))].filter(th => !answers.includes(th)), rnd)
  return { bank: shuffle([...answers, ...others].slice(0, BANK_SIZE), rnd), items }
}

export interface VocabQ { note: StudyNote; options: string[]; answer: number }

/** 單字測驗：每個單字一題，正解＋從其他單字的中文抽 3 個當干擾選項；不同的中文不到 4 個就不出 */
export function vocabQuiz(words: StudyNote[], seed: string): VocabQ[] {
  const list = words.filter(w => w.zh.trim())
  const zhs = [...new Set(list.map(w => w.zh.trim()))]
  if (zhs.length < 4) return []
  return list.map(note => {
    const rnd = seeded(`${seed}:${note.id}`)
    const right = note.zh.trim()
    const wrong = shuffle(zhs.filter(z => z !== right), rnd).slice(0, 3)
    const options = shuffle([right, ...wrong], rnd)
    return { note, options, answer: options.indexOf(right) }
  })
}
