import { useEffect, useMemo, useRef, useState } from 'react'
import { useThaiFont } from './thaiFont'
import { SECTIONS, KED, fourRows, label as keyLabel } from './KeyboardPage'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getRepository } from '../data/repository'
import type { Final, Lesson, PracticeGroup, PracticeItem } from '../types'
import { ListenQuiz, VowelListenQuiz, WordListenQuiz, vowelSyllables } from './Games'
import SpeakButton from './SpeakButton'
import WordList from './WordList'
import ParseQuiz from './ParseQuiz'
import { getSession } from '../reservation/session'
import { getApi, type HomeworkResult } from '../reservation/api'
import type { HomeworkRecord } from '../reservation/types'
import { reviewKey, reviewRange, reviewTitle } from '../reviews'

export const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, '')

type Result = HomeworkResult

// 作業複習：把這個單位（例如 L1–L5）每一課的字母、母音合起來；聽寫字每課取 2 個
function buildReview(ls: Lesson[], unit: number): Lesson | null {
  if (!ls.length) return null
  const sorted = [...ls].sort((a, b) => a.number - b.number)
  const pool = (l: Lesson) => [...new Set(l.homework.length ? l.homework : l.vocab.length ? l.vocab.map(w => w.thai) : l.consonants.flatMap(c => c.words.map(w => w.thai)))]
  return {
    id: `review-${unit}`, number: reviewRange(unit).to, title: reviewTitle(unit), summary: '', status: 'ready',
    rules: [], toneTables: [], vocab: [], practice: [], patterns: [], links: [], memes: [], extras: [],
    consonants: sorted.flatMap(l => l.consonants), vowels: sorted.flatMap(l => l.vowels),
    homework: [...new Set(sorted.flatMap(l => pool(l).slice(0, 2)))],
  }
}

export default function HomeworkPage() {
  const { id, unit } = useParams()
  const reviewUnit = unit ? Number(unit) : 0 // 有值＝作業複習（/reading/review/:unit），否則是一般的某一課作業
  const [sp] = useSearchParams()
  const [lesson, setLesson] = useState<Lesson | null | undefined>(undefined)
  const token = sp.get('t') ?? ''
  const api = getApi(sp.get('mock') === '1')
  const [name, setName] = useState('')
  const [res, setRes] = useState<Result>({})
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [err, setErr] = useState('')
  const [last, setLast] = useState<HomeworkRecord | null>(null) // 這課上一次送出的成績
  const [round, setRound] = useState(0) // 「再做一次」：換 key 讓題目全部重來
  const [lp, setLp] = useState<{ c?: [number, number]; v?: [number, number] }>({}) // 複習：字母、母音兩段聽音選字的成績
  const [ex, setEx] = useState<Record<string, number>>({}) // 尾音題與斷句題各自的得分
  useEffect(() => {
    if (reviewUnit) {
      const { from, to } = reviewRange(reviewUnit)
      getRepository().listLessons().then(ls => setLesson(buildReview(ls.filter(l => l.number >= from && l.number <= to), reviewUnit)))
    } else getRepository().getLesson(id ?? '').then(l => setLesson(l ?? null))
  }, [id, reviewUnit])
  const lessonNo = reviewUnit ? reviewKey(reviewUnit) : lesson?.number
  useEffect(() => {
    if (token && lessonNo) api.getHomeworkInfo(token, lessonNo).then(i => { setName(i.name); setLast(i.last) }).catch(() => setName(''))
  }, [token, lessonNo]) // eslint-disable-line react-hooks/exhaustive-deps

  // 聽寫用的詞：優先用老師指定的作業字，沒有就用單字表
  const words = useMemo(() => {
    if (!lesson) return [] as string[]
    const src = lesson.homework.length ? lesson.homework : lesson.vocab.map(w => w.thai)
    return [...new Set(src)].slice(0, reviewUnit ? 10 : lesson.homeworkCount ?? 8)
  }, [lesson, reviewUnit])

  if (lesson === undefined) return <p>載入中…</p>
  if (lesson === null) return <p>找不到這一課。<Link to="/reading">回課程列表</Link></p>
  const hasC = lesson.consonants.length >= 4
  const nV = vowelSyllables(lesson.vowels).length
  const hasV = nV >= 6
  // 沒有新子音、母音的課（例如聲調規則、尾音）改用單字出聽音選字
  const nW = new Set(lesson.vocab.map(w => w.thai)).size
  const hasW = !hasC && !hasV && nW >= 4
  const hasL = hasC || hasV || hasW
  const listenCount = Math.min(10, hasW ? nW : hasV && !hasC ? nV : lesson.consonants.length)
  // 有答案（parts）的作業練習＝短句斷句題，計分並跟著作業送出
  // 尾音選填、尾音分類（L10）：和斷句題一起算分，加總記在「斷句」那一欄送出（後端不用改）
  const quizGroups = lesson.practice.filter(g => g.homework && g.quiz)
  const parseGroup = lesson.practice.find(g => g.homework && g.items.some(i => i.parts?.length))

  // 複習的聽音選字分兩段（字母、母音），成績加總成一個「聽音選字」送出
  const onPart = (k: 'c' | 'v', score: number, total: number) => {
    const n = { ...lp, [k]: [score, total] as [number, number] }
    setLp(n)
    const a = n.c ?? [0, 0], b = n.v ?? [0, 0]
    setRes(r => ({ ...r, listen: [a[0] + b[0], a[1] + b[1]] }))
  }

  const quizTotal = (g: PracticeGroup) => g.items.length
  const parseTotal = parseGroup ? parseGroup.items.filter(i => i.parts?.length && !i.demo).reduce((a, i) => a + i.parts!.length + 1 + (i.zh ? 1 : 0), 0) : 0
  const onExtra = (k: string, score: number) => {
    const n = { ...ex, [k]: score }
    setEx(n)
    setRes(r => ({ ...r, parse: [Object.values(n).reduce((a, x) => a + x, 0), parseTotal + quizGroups.reduce((a, g) => a + quizTotal(g), 0)] }))
  }
  const nBase = (reviewUnit ? 2 : hasL ? 1 : 0) + (words.length ? 1 : 0)
  const exLabel = quizGroups.length ? '尾音・拆字' : '斷句'

  const submit = async () => {
    setState('sending'); setErr('')
    try {
      await api.submitHomework(token, lessonNo!, res)
      const f = (r?: [number, number]) => (r ? `${r[0]}/${r[1]}` : '未做')
      setLast(l => ({ time: '', listen: f(res.listen), typing: f(res.typing), ...(res.parse ? { parse: f(res.parse) } : {}), count: (l?.count ?? 0) + 1 }))
      setState('sent')
    }
    catch (e) { setErr(e instanceof Error ? e.message : '送出失敗'); setState('idle') }
  }

  return (
    <>
      <p>{(() => { const st = getSession(); return st ? <Link to={`/book?t=${encodeURIComponent(st.token)}`}>← 回到課程與作業</Link> : reviewUnit ? <Link to="/reading">← 認字課程</Link> : <Link to={`/reading/lesson/${lesson.id}`}>← 回 L{lesson.number}</Link> })()}</p>
      <h1>{reviewUnit ? lesson.title : `L${lesson.number} 作業`}</h1>
      {!reviewUnit && <p className="muted">{lesson.title}</p>}
      {name && <p className="hw-name">👤 {name}</p>}
      {last && state !== 'sent' && (
        <p className="hw-last">✅ 已完成過：聽音 {last.listen}・聽寫 {last.typing}{last.parse && `・${exLabel} ${last.parse}`}{last.time && `（${last.time.slice(0, 10).replace(/-/g, '/')}）`}。可以再做一次，老師會看到最近一次的成績。</p>
      )}

      <div className="hw-steps" key={round}>
        {reviewUnit > 0 && (
          <>
            <section className="hw-sec">
              <h2><span className="hw-n">1</span> 聽音選字（字母）{lp.c && <em className="hw-done">已完成 {lp.c[0]}/{lp.c[1]}</em>}</h2>
              <p className="muted small">聽發音，選出正確的字母。</p>
              <ListenQuiz items={lesson.consonants} onDone={(s, t) => onPart('c', s, t)} />
            </section>
            <section className="hw-sec">
              <h2><span className="hw-n">2</span> 聽音選字（母音）{lp.v && <em className="hw-done">已完成 {lp.v[0]}/{lp.v[1]}</em>}</h2>
              <p className="muted small">聽發音，選出正確的音節。</p>
              <VowelListenQuiz vowels={lesson.vowels} onDone={(s, t) => onPart('v', s, t)} />
            </section>
          </>
        )}
        {!reviewUnit && hasL && (
          <section className="hw-sec">
            <h2><span className="hw-n">1</span> 聽音選字{res.listen && <em className="hw-done">已完成 {res.listen[0]}/{res.listen[1]}</em>}</h2>
            <p className="muted small">聽發音，選出正確的{hasW ? '單字' : hasV && !hasC ? '音節' : '字母'}，共 {listenCount} 題。</p>
            {hasW
              ? <WordListenQuiz words={lesson.vocab} onDone={(s, t) => setRes(r => ({ ...r, listen: [s, t] }))} />
              : hasV && !hasC
              ? <VowelListenQuiz vowels={lesson.vowels} onDone={(s, t) => setRes(r => ({ ...r, listen: [s, t] }))} />
              : <ListenQuiz items={lesson.consonants} onDone={(s, t) => setRes(r => ({ ...r, listen: [s, t] }))} />}
          </section>
        )}

        {words.length > 0 && (
          <section className="hw-sec">
            <h2><span className="hw-n">{reviewUnit ? 3 : hasL ? 2 : 1}</span> 聽寫{res.typing && <em className="hw-done">已完成 {res.typing[0]}/{res.typing[1]}</em>}</h2>
            <p className="muted small">按喇叭聽發音，用下方的泰文鍵盤打出來。不會的題目可以按「看提示」，照著提示打一次。</p>
            <Dictation words={words} onDone={(s, t) => setRes(r => ({ ...r, typing: [s, t] }))} />
          </section>
        )}

        {quizGroups.map((g, i) => (
          <section className="hw-sec" key={g.title}>
            <h2><span className="hw-n">{nBase + i + 1}</span> {g.title}{ex[g.title] !== undefined && <em className="hw-done">已完成 {ex[g.title]}/{quizTotal(g)}</em>}</h2>
            <p className="muted small">{g.quiz === 'final' ? '看中文、聽發音，選出空格裡的尾音字母。น ณ ล ฬ ร ญ 當尾音都念 /n/，要記住每個字用的是哪一個。' : '看每個字的尾音字母，選出它念哪一個音。'}</p>
            <FinalQuiz g={g} finals={lesson.finals ?? []} onDone={s => onExtra(g.title, s)} />
          </section>
        ))}

        {parseGroup && (
          <section className="hw-sec">
            <h2><span className="hw-n">{nBase + quizGroups.length + 1}</span> {parseGroup.title}{ex.parse !== undefined && <em className="hw-done">已完成 {ex.parse}/{parseTotal}</em>}</h2>
            <p className="muted small">每句先斷句，再拆出子音＋母音{quizGroups.length > 0 && '＋尾音'}＋聲調符號、選念第幾聲，最後選中文意思。第一句是示範。</p>
            <ParseQuiz items={parseGroup.items} onDone={s => onExtra('parse', s)} />
          </section>
        )}
      </div>

      {/* 課程資料裡標 homework、但沒有答案（parts）的練習：每個字都有中文就做成聽音選中文，否則只列出來；都不計分 */}
      {lesson.practice.filter(g => g.homework && g !== parseGroup && !g.quiz).map(g => (
        <section className="hw-sec hw-extra" key={g.title}>
          <h2>{g.title}</h2>
          {g.items.length >= 2 && g.items.every(i => i.zh)
            ? <><p className="muted small">按喇叭聽發音，選出中文意思。</p><MeaningQuiz key={round} items={g.items} /></>
            : <WordList compact={g.half ? 'half' : true} words={g.items.map(i => ({ thai: i.thai, zh: i.zh ?? '', group: i.note }))} showZh showRoman={false} />}
        </section>
      ))}

      <section className="hw-sec hw-submit">
        <h2>繳交</h2>
        {!token
          ? <p className="muted small">請從預約頁的「我的課程與作業」進入作業頁，才能送出作業。</p>
          : state === 'sent'
            ? <>
              <p className="hw-sent">✅ 已完成！聽音選字 {last?.listen}・聽寫 {last?.typing}{last?.parse && `・${exLabel} ${last.parse}`}，老師會收到你的成績。</p>
              <button className="gbtn" onClick={() => { setRes({}); setLp({}); setEx({}); setState('idle'); setRound(r => r + 1); window.scrollTo({ top: 0 }) }}>再做一次</button>
            </>
            : <>
              <p className="muted small">做完以上題目後，按「送出作業」，成績會直接傳給老師。</p>
              <button className="gbtn on" disabled={state === 'sending' || (!res.listen && !res.typing && !res.parse)} onClick={submit}>{state === 'sending' ? '送出中…' : '送出作業'}</button>
              {err && <p className="bk-msg err">{err}</p>}
            </>}
      </section>
    </>
  )
}

// 尾音題（L10）：final＝選填（字裡的尾音挖空，同音的 /n/ 六個字母一起當選項），sort＝分類（選這個字的尾音念哪個音）；選了馬上對答案
function FinalQuiz({ g, finals, onDone }: { g: PracticeGroup; finals: Final[]; onDone: (score: number) => void }) {
  const items = g.items.filter(i => i.final)
  const soundOf = (f: string) => finals.find(x => x.letters.includes(f))
  const answer = (it: PracticeItem) => g.quiz === 'final' ? it.final! : soundOf(it.final!)?.sound ?? ''
  // 選填的選項：同音的字母全放；只有一個字母的音，就放每個音的第一個字母
  const choices = (it: PracticeItem) => {
    if (g.quiz === 'sort') return finals.map(f => f.sound)
    const same = soundOf(it.final!)?.letters ?? []
    return same.length > 1 ? same : finals.map(f => f.letters[0])
  }
  const [picks, setPicks] = useState<string[]>(() => items.map(() => ''))
  const pick = (i: number, x: string) => {
    const n = picks.map((y, j) => (j === i ? x : y))
    setPicks(n)
    if (n.every(Boolean)) onDone(items.filter((it, j) => n[j] === answer(it)).length)
  }
  return (
    <div className="mq">
      {items.map((it, i) => {
        const at = it.thai.lastIndexOf(it.final!), done = !!picks[i], right = answer(it)
        return (
          <div className="mq-row" key={it.thai}>
            <span className="th mq-th fq-th">{g.quiz === 'final' && !done ? <>{it.thai.slice(0, at)}<span className="fq-gap" aria-label="空格" />{it.thai.slice(at + 1)}</> : it.thai}</span>
            <SpeakButton text={it.thai} />
            <span className="fq-zh">{it.zh}</span>
            <div className="pq-zhs">
              {choices(it).map(x => <button key={x} disabled={done} onClick={() => pick(i, x)} className={`${g.quiz === 'final' ? 'th fq-opt' : ''}${done ? (x === right ? ' right' : picks[i] === x ? ' wrong' : '') : ''}`}>{x}</button>)}
            </div>
          </div>
        )
      })}
      {picks.every(Boolean) && <p className="muted small">答對 {items.filter((it, i) => picks[i] === answer(it)).length} / {items.length}</p>}
    </div>
  )
}

// 選中文意思：每題 4 選 1（其他選項取自同一組的別的字），選了馬上對答案
function MeaningQuiz({ items }: { items: PracticeItem[] }) {
  const all = [...new Set(items.map(i => i.zh!))]
  const [choices] = useState(() => items.map(i => shuffle([i.zh!, ...shuffle(all.filter(x => x !== i.zh)).slice(0, 3)])))
  const [picks, setPicks] = useState<string[]>(() => items.map(() => ''))
  return (
    <div className="mq">
      {items.map((it, i) => (
        <div className="mq-row" key={it.thai}>
          <span className="th mq-th">{it.thai}</span>
          <SpeakButton text={it.thai} />
          <div className="pq-zhs">
            {choices[i].map(x => (
              <button key={x} disabled={!!picks[i]} onClick={() => setPicks(p => p.map((y, j) => (j === i ? x : y)))}
                className={picks[i] ? (x === it.zh ? 'right' : picks[i] === x ? 'wrong' : '') : ''}>{x}</button>
            ))}
          </div>
        </div>
      ))}
      {picks.every(Boolean) && <p className="muted small">答對 {items.filter((it, i) => picks[i] === it.zh).length} / {items.length}</p>}
    </div>
  )
}

const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

// 提示按鈕的圖示和文字一致：睜眼＝看提示、閉眼＝收起提示
const EyeIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {open
      ? <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>
      : <path d="M2.5 9.5c2 3 5.4 5 9.5 5s7.5-2 9.5-5M12 14.5v3.5M6.8 13.2l-1.8 3M17.2 13.2l1.8 3" />}
  </svg>
)

function Dictation({ words, onDone }: { words: string[]; onDone: (score: number, total: number) => void }) {
  const [ans, setAns] = useState<string[]>(() => words.map(() => ''))
  const [checked, setChecked] = useState(false)
  const [active, setActive] = useState(0)
  const [font, nextFont] = useThaiFont()
  const [shown, setShown] = useState<Set<number>>(new Set()) // 正在顯示提示（答案）的題：照著自己打，框框不會自動填入
  const [peeked, setPeeked] = useState<Set<number>>(new Set()) // 看過提示的題（收起來也算），對答案時標出來；成績照算
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const peek = (i: number) => {
    const open = !shown.has(i)
    setShown(s => { const n = new Set(s); if (open) n.add(i); else n.delete(i); return n })
    if (open) setPeeked(s => new Set(s).add(i))
    setActive(i) // 網站鍵盤也打在這一題
    inputs.current[i]?.focus()
  }
  const [pad, setPad] = useState(false) // 用網站鍵盤；預設關，用手機／電腦自己的泰文輸入法
  const score = words.filter((w, i) => norm(ans[i]) === norm(w)).length
  const edit = (f: (t: string) => string) => setAns(a => a.map((x, j) => (j === active ? f(x) : x)))
  return (
    <div className={`dict tf-${font.id}`}>
      {words.map((w, i) => {
        const ok = checked && norm(ans[i]) === norm(w)
        return (
          <div className={`dict-row${checked ? (ok ? ' ok' : ' bad') : ''}${i === active && pad && !checked ? ' act' : ''}`} key={w}>
            <span className="dict-n">{i + 1}</span>
            <SpeakButton text={w} />
            <input ref={el => { inputs.current[i] = el }} className="th" value={ans[i]} disabled={checked} inputMode={pad ? 'none' : 'text'} onFocus={() => setActive(i)} onChange={e => setAns(a => a.map((x, j) => (j === i ? e.target.value : x)))} placeholder="打出泰文" aria-label={`第 ${i + 1} 題`} />
            {!checked && <button type="button" className="dict-peek" aria-expanded={shown.has(i)} onClick={() => peek(i)}><EyeIcon open={!shown.has(i)} />{shown.has(i) ? '收起提示' : '看提示'}</button>}
            {checked && <span className="dict-res">{ok ? '✅' : <>❌ <span className="th">{w}</span></>}{peeked.has(i) && <small className="muted">　看過提示</small>}</span>}
            {!checked && shown.has(i) && <p className="dict-ans">照著打一次：<span className="th">{w}</span></p>}
          </div>
        )
      })}
      {!checked && (
        <>
          <label className="hw-check"><input type="checkbox" checked={pad} onChange={e => setPad(e.target.checked)} /> 使用網站泰文鍵盤（目前輸入第 {active + 1} 題）</label>
          {pad && <Keypad fontLabel={font.label} onFont={nextFont} onKey={ch => edit(t => t + ch)} onBack={() => edit(t => Array.from(t).slice(0, -1).join(''))} />}
        </>
      )}
      {checked
        ? <p>得分 {score} / {words.length}　<button className="gbtn" onClick={() => { setChecked(false); setAns(words.map(() => '')); setActive(0); setShown(new Set()); setPeeked(new Set()) }}>重做</button></p>
        : <button className="gbtn on" onClick={() => { setChecked(true); onDone(score, words.length) }}>檢查答案</button>}
    </div>
  )
}

// 作業頁內建的泰文鍵盤（同「泰文鍵盤」頁的兩種排列），不用離開作業頁
export function Keypad({ onKey, onBack, fontLabel, onFont }: { onKey: (ch: string) => void; onBack: () => void; fontLabel: string; onFont: () => void }) {
  const [mode, setMode] = useState<'learn' | 'ked' | 'four'>('learn')
  const [shift, setShift] = useState(false)
  const press = (ch: string) => onKey(ch) // 上檔（⇧）會一直保持，要再按 ⇧ 才回到第一頁
  // 一般函式、不要寫成元件：寫成 <K /> 每按一次整排按鈕都會重建，手機上會閃兩下
  const key = (ch: string) => <button type="button" key={ch} className="key th" onClick={() => press(ch)}>{keyLabel(ch)}</button>
  return (
    <div className="hw-pad">
      <div className="tabs" role="tablist">
        <button type="button" className={mode === 'learn' ? 'on' : ''} onClick={() => setMode('learn')}>分類</button>
        <button type="button" className={mode === 'ked' ? 'on' : ''} onClick={() => setMode('ked')}>標準鍵盤</button>
        <button type="button" className={mode === 'four' ? 'on' : ''} onClick={() => setMode('four')}>四排</button>
        <button type="button" className="act" onClick={onBack}>⌫</button>
        <button type="button" className="act" onClick={onFont} title="切換字體">Aa 字體：{fontLabel}</button>
      </div>
      {mode === 'learn' && SECTIONS.map(s => <div className="krow" key={s.title}>{s.keys.split(' ').map(key)}</div>)}
      {mode === 'four' && fourRows({ shift, onShift: () => setShift(x => !x), onKey: press, onBack })}
      {mode === 'ked' && (
        <div className="hw-ked">
          {KED.map((r, i) => {
            const side = [0, 1.5, 1.8, 2.3][i]
            return (
              <div className="krow" key={i}>
                {side > 0 && <span className="kspace" style={{ flexGrow: side }} />}
                {i === 3 && <button type="button" className={`key act${shift ? ' on' : ''}`} style={{ flexGrow: 2.3 }} onClick={() => setShift(x => !x)}>⇧</button>}
                {r.map(([a, b]) => (
                  <button type="button" key={a} className="key th" onClick={() => press(shift ? b : a)}>
                    <small>{shift ? a : b}</small>{keyLabel(shift ? b : a)}
                  </button>
                ))}
                {i === 0 && <button type="button" className="key act" style={{ flexGrow: 1.6 }} onClick={onBack}>⌫</button>}
                {i === 3 && <span className="kspace" style={{ flexGrow: 2.3 }} />}
                {(i === 1 || i === 2) && <span className="kspace" style={{ flexGrow: i === 1 ? 0.1 : 1.8 }} />}
              </div>
            )
          })}
          <div className="krow">
            <span className="kspace" style={{ flexGrow: 4.3 }} />
            <button type="button" className="key act" style={{ flexGrow: 6 }} onClick={() => press(' ')}>空格</button>
            <span className="kspace" style={{ flexGrow: 4.3 }} />
          </div>
        </div>
      )}
    </div>
  )
}
