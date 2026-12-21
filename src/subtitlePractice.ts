// 字幕聽打＋斷句解析（認字課每課後面的班級作業）：讀 data/subtitle-practice/lesson-NN.json
// 一課可以有好幾支影片（clips），合成一份作業一起交；句號 n 跨影片連續編號，作業紀錄靠它對回句子。
// text 是學生頁的整句字幕（可以關掉、不能複製）；zh 只給老師批改參考，學生要自己翻。skip: true 的句子不出給學生。
export interface SubLine { n: number; start: number; end: number; text: string; zh: string; skip?: boolean; /** 第幾支影片（從 0 起，載入時填） */ clip: number }
export interface SubClip {
  title: string; videoId: string
  /** original：原節目（影片是剪輯片段時註明出處） */
  source: { title: string; channel: string; url: string; page?: string; original?: string }
  /** 直式影片（Shorts） */
  portrait?: boolean
  /** 畫面上燒了字幕：關掉「字幕」時遮住的範圍，影片框高度的百分比 [上緣, 下緣] */
  mask?: [number, number][]
}
export interface SubPractice { lesson: number; title: string; clips: SubClip[]; lines: SubLine[] }

type RawPractice = { lesson: number; title: string; clips: (SubClip & { lines: Omit<SubLine, 'clip'>[] })[] }
const files = import.meta.glob('../data/subtitle-practice/lesson-*.json', { eager: true, import: 'default' }) as Record<string, RawPractice>
const byLesson = new Map<number, SubPractice>()
for (const f of Object.values(files)) byLesson.set(f.lesson, { ...f, lines: f.clips.flatMap((c, clip) => c.lines.filter(l => !l.skip).map(l => ({ ...l, clip }))) })

export const subPracticeOf = (lesson: number): SubPractice | undefined => byLesson.get(lesson)
/** 作業紀錄的課別代號：L20 → S20 */
export const subKey = (lesson: number) => `S${lesson}`
/** 老師批改頁用：S20 → 這課的參考句子 */
export const subPracticeByKey = (key: string) => { const m = /^S(\d+)$/.exec(key); return m ? subPracticeOf(Number(m[1])) : undefined }
