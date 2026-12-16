import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getSong } from '../data/songRepository'
import { getVideoRepository } from '../data/videoRepository'
import type { SongQuiz } from '../song/types'
import { firstOfLines, repeatsOfLines, shownAsLines } from '../song/lines'
import { fromSong, fromVideo } from '../study/adapters'
import { NoteRow } from '../study/NoteRow'
import { clozeQuiz, vocabQuiz, type ClozeQ, type VocabQ } from '../study/quizGen'
import type { StudyDoc, StudyNote, StudyWord } from '../study/types'
import { mountPlayer, type YTPlayer } from '../video/youtube'
import { CultureList } from '../study/CultureList'
import { Rom } from '../video/Rom'
import { Volume } from '../video/Volume'
import { isLocked } from '../video/access'
import { MakingNotice } from '../video/MakingNotice'
import type { VideoLesson } from '../video/types'
import ZoomImage from './ZoomImage'
import '../video.css'
import '../song.css'

/**
 * 歌詞／影片投影片模式（線上一對一分享畫面用）。
 * 一句一頁：左邊影片，右邊大字歌詞或台詞；單字、句型在第一次出現的那句直接講解。
 * 開著講解時，台詞裡有講解的字換底色，一次只顯示一則講解（預設第一則），點別的字換成那則。
 * 講完接：單字複習 → 句型複習（只列泰文／音標／中文）→ 單字測驗（看泰文選中文）→ 閱讀測驗
 * → 填空測驗（從單字例句挑 5 句挖空，下面最多列 10 個單字讓學生選）→ 補充。測驗都是一題一頁。
 * 上方章節列可以直接跳到那一章。
 */

const RATES = [1, 0.75, 0.5]
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** 上方章節列的順序；沒有內容的章節不顯示 */
const CHAPTERS = ['台詞', '單字複習', '句型複習', '單字測驗', '閱讀測驗', '填空測驗', '補充'] as const
type Chapter = typeof CHAPTERS[number]

interface Slide {
  section: string
  chapter: Chapter
  /** 歌詞頁對應的句號；封面是 -1；其他頁 undefined（不顯示影片） */
  line?: number
  body: ReactNode
}

// 同認字課投影片：內容先用原本大小排版，再縮放到剛好放進外框
function fitInto(box: HTMLElement, el: HTMLElement, max: number) {
  el.style.zoom = '1'
  const cs = getComputedStyle(box)
  const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
  const h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
  el.style.zoom = String(Math.min(w / Math.max(el.offsetWidth, el.scrollWidth), h / Math.max(el.offsetHeight, el.scrollHeight), max))
}

export function SongPresent() {
  const { id } = useParams()
  const song = getSong(id ?? '')
  const doc = useMemo(() => (song ? fromSong(song) : null), [song])
  if (!doc) return <p>找不到這首歌。<Link to="/song">回歌曲列表</Link></p>
  return <PresentView key={doc.id} doc={doc} />
}

export function VideoPresent() {
  const { id } = useParams()
  const [video, setVideo] = useState<VideoLesson | null | undefined>(undefined)
  useEffect(() => { getVideoRepository().getVideo(id ?? '').then(v => setVideo(v ?? null)) }, [id])
  const doc = useMemo(() => (video ? fromVideo(video) : null), [video])
  if (video === undefined) return <p className="muted">載入中…</p>
  if (!video || !doc) return <p>找不到這支影片。<Link to="/video">回影片列表</Link></p>
  if (isLocked(video)) return <MakingNotice video={video} />
  return <PresentView key={doc.id} doc={doc} />
}

const baseTh = (t: string) => t.replace(/\s*ๆ/g, '').replace(/\s+/g, '')

/** 這則講解對到台詞裡的哪幾個字（斷詞的索引），對不到就是空的 */
function noteWords(words: StudyWord[], note: StudyNote): number[] {
  // 影片句型：斷詞有標 p
  if (note.kind === 'pattern') {
    const ix = words.flatMap((w, j) => (w.p === note.id ? [j] : []))
    if (ix.length) return ix
  }
  // 一個字，或連續幾個字剛好拼成這個詞（เสื้อกันหนาว＋ตัวนอก）；
  // 句型取泰文片段（เป็นที่ + 動詞 → เป็นที่），可以跨到下一個字的開頭（เป็น＋ที่ต้องการ）
  const parts = note.th.match(/[\u0E00-\u0E7F]+/g) ?? []
  for (const target of [baseTh(note.th), ...parts.map(baseTh)]) {
    if (!target) continue
    for (let a = 0; a < words.length; a++) {
      let acc = ''
      for (let b = a; b < words.length; b++) {
        acc += baseTh(words[b].th)
        if (acc === target || (b > a && acc.startsWith(target))) return Array.from({ length: b - a + 1 }, (_, k) => a + k)
        if (!target.startsWith(acc)) break
      }
    }
  }
  // 退而求其次：講解的泰文片段出現在哪些字裡
  return words.flatMap((w, j) => {
    const b = baseTh(w.th)
    return b && parts.some(x => b.includes(x) || x === b) ? [j] : []
  })
}

/** 複習頁只列泰文／音標／中文（不放例句），一頁最多幾則 */
const REVIEW_ROWS = 8

function paginate(list: StudyNote[]) {
  const out: StudyNote[][] = []
  for (let k = 0; k < list.length; k += REVIEW_ROWS) out.push(list.slice(k, k + REVIEW_ROWS))
  return out
}

function PresentView({ doc }: { doc: StudyDoc }) {
  const nav = useNavigate()
  const hostRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [follow, setFollow] = useState(false)   // 連播：整首播下去，投影片跟著換句
  const [loop, setLoop] = useState(false)       // 循環目前這句
  const [rate, setRate] = useState(1)
  const [showRom, setShowRom] = useState(true)
  const [showZh, setShowZh] = useState(true)
  const [showSeg, setShowSeg] = useState(false)
  const [showNotes, setShowNotes] = useState(true)
  const [art, setArt] = useState(false)
  const [side, setSide] = useState(false)
  const [picks, setPicks] = useState<Record<number, number>>({})
  const [vpicks, setVpicks] = useState<Record<number, number>>({})
  const [cpicks, setCpicks] = useState<Record<number, string>>({})
  /** 填空測驗：現在要填哪一題（點選字區的字就填進這題） */
  const [cAt, setCAt] = useState(0)
  /** 每句目前顯示哪一則講解（note id）；沒選過就是第一則 */
  const [sel, setSel] = useState<Record<number, string>>({})
  /** 單句播放：播到這個秒數自動暫停 */
  const stopAt = useRef<number | null>(null)

  const { lines, notes, noteAt } = doc
  const firstOf = useMemo(() => firstOfLines(lines), [lines])
  const shownAs = useMemo(() => shownAsLines(lines), [lines])
  const repeatsOf = useMemo(() => repeatsOfLines(shownAs), [shownAs])
  const isSong = doc.kind === 'song'

  const slides = useMemo<Slide[]>(() => {
    const s: Slide[] = []
    const words = notes.filter(n => n.kind === 'word')
    const pats = notes.filter(n => n.kind === 'pattern')
    s.push({ section: '封面', chapter: '台詞', line: -1, body: (
      <div className="spt-cover">
        <h1 className="th">{doc.title}</h1>
        <p className="muted">{doc.subtitle}</p>
      </div>
    ) })
    const visible = lines.map((L, k) => k).filter(k => !lines[k].hidden)
    visible.forEach((k, n) => {
      const L = lines[k]
      const rep = firstOf[k] !== k
      const here = notes.filter((_, j) => noteAt[j] === k)
      const rom = L.words.map(w => w.rom).filter(Boolean).join(' ')
      const notesOn = showNotes && here.length > 0
      const cur = notesOn ? (here.find(x => x.id === sel[k]) ?? here[0]) : null
      // 每個字屬於哪幾則講解
      const owners: StudyNote[][] = L.words.map(() => [])
      const unmatched: StudyNote[] = []
      if (notesOn) here.forEach(x => {
        const ix = noteWords(L.words, x)
        if (!ix.length) unmatched.push(x)
        ix.forEach(j => owners[j].push(x))
      })
      // 點有講解的字：換成那則；同一個字有好幾則（字和句型重疊）就輪流
      const pick = (own: StudyNote[]) => {
        if (!own.length) return
        const at = own.findIndex(x => x.id === cur?.id)
        setSel(m => ({ ...m, [k]: own[(at + 1) % own.length].id }))
      }
      const wordProps = (j: number, cls: string) => {
        const own = owners[j]
        if (!own.length) return { className: cls }
        const on = own.find(x => x.id === cur?.id)
        return {
          className: `${cls} snote nk-${(on ?? own[0]).kind}${on ? ' on' : ''}`,
          onClick: () => pick(own),
          title: own.map(x => x.th).join('、'),
        }
      }
      s.push({ section: `第 ${n + 1} 句`, chapter: '台詞', line: k, body: (
        <div className="spt-line">
          <div className="vlh">
            <span className="small muted">第 {n + 1} / {visible.length} 句・{mmss(L.start)}</span>
            {isSong && repeatsOf[k].length > 0 && <span className="schorus">副歌</span>}
            {rep && <span className="srep">重複第 {visible.indexOf(firstOf[k]) + 1} 句</span>}
          </div>
          {!showSeg ? <>
            {/* 一個字不拆到兩行（瀏覽器不認得的外來語，如 บีทาเก้น，會被切在音節中間）；只在字與字之間換行 */}
            <p className="th spt-th">{L.words.length ? L.words.map((w, j) => {
              // 字後面的空格放在底色外面
              const t = w.th.trimEnd()
              return <span key={j}>{j > 0 && <wbr />}<span {...(notesOn ? wordProps(j, 'sw') : { className: 'sw' })}>{t}</span>{w.th.slice(t.length)}</span>
            }) : L.th}</p>
            {showRom && rom && <p className="spt-rom"><Rom text={rom} /></p>}
          </> : (
            <div className="vwords spt-words">
              {L.words.map((w, j) => (
                <span key={j} {...wordProps(j, 'vw')}>
                  <span className="th vth">{w.th}</span>
                  {showRom && w.rom && <Rom text={w.rom} />}
                  {showZh && w.zh && <span className="vwzh">{w.zh}</span>}
                </span>
              ))}
            </div>
          )}
          {showZh && L.zh && <p className="spt-zh">{L.zh}</p>}
          {notesOn && <>
            {unmatched.length > 0 && (
              <div className="spt-chips">
                {unmatched.map(x => (
                  <button key={x.id} type="button" className={`snote nk-${x.kind}${x.id === cur?.id ? ' on' : ''}`} onClick={() => setSel(m => ({ ...m, [k]: x.id }))}>
                    <span className="th">{x.th}</span>
                  </button>
                ))}
              </div>
            )}
            {/* 這句的講解疊在同一格、只顯示選到的那則：高度取最高的，換講解時整頁大小不會跳 */}
            <div className="spt-stack spt-notes">
              {here.map(x => (
                <div key={x.id} className={`nlist${x.id === cur?.id ? '' : ' spt-off'}`} aria-hidden={x.id !== cur?.id}>
                  <NoteRow note={x} showRom={showRom} showZh={showZh} />
                </div>
              ))}
            </div>
          </>}
        </div>
      ) })
    })
    // 所有複習頁疊在同一格裡、只顯示目前這頁：整組高度一樣，縮放比例就一樣，每頁字和寬度都一致
    const reviewPages = ([['單字複習', words], ['句型複習', pats]] as const)
      .flatMap(([title, list]) => {
        const pages = paginate(list)
        return pages.map((part, k) => ({ title, part, start: k * REVIEW_ROWS + 1, label: pages.length > 1 ? `${k + 1} / ${pages.length}` : '' }))
      })
    reviewPages.forEach((_, cur) => s.push({ section: reviewPages[cur].title, chapter: reviewPages[cur].title, body: (
      <div className="spt-stack">
        {reviewPages.map((pg, k) => (
          <div key={k} className={`spt-review${k === cur ? '' : ' spt-off'}`} aria-hidden={k !== cur}>
            <h2>{pg.title}{pg.label && <span className="muted small">　{pg.label}</span>}</h2>
            <ol className="spt-rlist" start={pg.start}>
              {pg.part.map(x => (
                <li key={x.id} className={`nk-${x.kind}`}>
                  <span className="th spt-rth">{x.th}</span>
                  {showRom && x.rom && <Rom text={x.rom} />}
                  {showZh && <b className="spt-rzh">{x.zh}</b>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    ) }))
    const vq = vocabQuiz(words, doc.id)
    vq.forEach((q, k) => s.push({ section: `單字測驗 ${k + 1}`, chapter: '單字測驗', body: (
      <VocabQuiz q={q} n={k + 1} total={vq.length} pick={vpicks[k]} onPick={p => setVpicks(m => ({ ...m, [k]: p }))} showRom={showRom} />
    ) }))
    doc.quiz?.forEach((q, k) => s.push({ section: `閱讀測驗 ${k + 1}`, chapter: '閱讀測驗', body: (
      <Quiz q={q} n={k + 1} total={doc.quiz!.length} pick={picks[k]} onPick={p => setPicks(m => ({ ...m, [k]: p }))} />
    ) }))
    const { bank, items: cq } = clozeQuiz(words, doc.id, doc.cloze)
    if (cq.length) s.push({ section: '填空測驗', chapter: '填空測驗', body: (
      <ClozeQuiz items={cq} bank={bank} picks={cpicks} at={cAt} onAt={setCAt}
        onPick={(k, th) => {
          setCpicks(m => ({ ...m, [k]: th }))
          // 答對就跳到下一題還沒答對的
          if (th === cq[k].note.th) {
            const next = cq.findIndex((q, j) => j !== k && cpicks[j] !== q.note.th)
            if (next >= 0) setCAt(next)
          }
        }} />
    ) })
    if (doc.culture) s.push({ section: '文化補充', chapter: '補充', body: (
      <div className="spt-review spt-wide">
        <h2>文化補充：{doc.culture.title}</h2>
        {doc.culture.intro && <p>{doc.culture.intro}</p>}
        <CultureList c={doc.culture} showRom={showRom} part="main" />
      </div>
    ) })
    if (doc.culture?.table) s.push({ section: '文化補充', chapter: '補充', body: (
      <div className="spt-review">
        <h2>文化補充：{doc.culture.title}</h2>
        <CultureList c={doc.culture} showRom={showRom} part="table" />
      </div>
    ) })
    doc.images?.forEach(im => s.push({ section: '補充', chapter: '補充', body: (
      <figure className="spt-img">
        <ZoomImage src={im.src} alt={im.alt} />
        {im.caption && <figcaption className="small muted">{im.caption}</figcaption>}
      </figure>
    ) }))
    if (doc.tips?.length) s.push({ section: '注意點', chapter: '補充', body: (
      <div className="spt-review">
        <h2>華人學習者的注意點</h2>
        <ul className="plain spt-tips">{doc.tips.map(t => <li key={t.title}><b>{t.title}</b><br />{t.body}</li>)}</ul>
      </div>
    ) })
    return s
  }, [doc, isSong, lines, notes, noteAt, firstOf, repeatsOf, showRom, showZh, showSeg, showNotes, picks, vpicks, cpicks, cAt, sel])

  const n = slides.length
  const cur = slides[Math.min(i, n - 1)]
  const curLine = cur.line !== undefined && cur.line >= 0 ? cur.line : null
  /** 每一章的第一頁（章節列點了跳過去） */
  const chapterStart = useMemo(() => CHAPTERS.flatMap(c => {
    const k = slides.findIndex(x => x.chapter === c)
    return k >= 0 ? [{ c, k }] : []
  }), [slides])
  const slideOfLine = useMemo(() => {
    const m = new Map<number, number>()
    // 連播時跳到這句的第一頁
    slides.forEach((x, k) => { if (x.line !== undefined && x.line >= 0 && !m.has(x.line)) m.set(x.line, k) })
    return m
  }, [slides])

  // 播放器：只建立一次，換頁不重載（非歌詞頁只是藏起來）
  // 拆掉時要把舊播放器清掉：存檔後 Vite 熱更新會重跑所有 effect，
  // 舊的 YouTube iframe 已被移除，若還留在 playerRef，setPlaybackRate 會讀到 null.src 而整頁當掉
  useEffect(() => {
    const unmount = mountPlayer(
      hostRef.current!, doc,
      p => { playerRef.current = p; setStatus('ready') },
      msg => { playerRef.current = null; setStatus('error'); setErrorMsg(msg) },
    )
    return () => { unmount(); playerRef.current = null; setStatus('loading') }
  }, [doc.youtubeId, doc.videoSrc])

  useEffect(() => { if (status === 'ready') playerRef.current?.setPlaybackRate(rate) }, [rate, status])

  // 每 120ms：連播時投影片跟著換句；單句播放到句尾暫停；循環時回到句首
  const live = useRef({ follow, loop, curLine, slideOfLine, slides })
  live.current = { follow, loop, curLine, slideOfLine, slides }
  useEffect(() => {
    if (status !== 'ready') return
    const timer = window.setInterval(() => {
      const p = playerRef.current
      if (!p) return
      const { follow, loop, curLine, slideOfLine, slides } = live.current
      const t = p.getCurrentTime()
      const st = p.getPlayerState()
      if (loop && curLine !== null) {
        if (st === 0 || t >= lines[curLine].end - 0.05 || t < lines[curLine].start - 0.5) {
          p.seekTo(lines[curLine].start, true)
          if (st === 0) p.playVideo()
        }
      } else if (follow) {
        let idx = -1
        for (let k = 0; k < lines.length; k++) if (lines[k].start <= t + 0.05) idx = k
        const v = idx >= 0 ? shownAs[idx] : -1
        const target = v >= 0 ? slideOfLine.get(v) : undefined
        // 已經在這句（可能是講解第 2 頁）就不動
        if (target !== undefined) setI(x => (slides[x]?.line === v ? x : target))
      } else if (stopAt.current !== null && t >= stopAt.current - 0.05) {
        stopAt.current = null
        p.pauseVideo()
      }
      const on = st === 1 || st === 3
      setPlaying(v => (v === on ? v : on))
    }, 120)
    return () => window.clearInterval(timer)
  }, [status, lines, shownAs])

  /** 老師手動換頁：連播中就從那句接著播；否則停在那句開頭等老師按播放 */
  const goto = useCallback((k: number) => {
    const to = Math.min(Math.max(k, 0), n - 1)
    setI(to)
    const p = playerRef.current
    const line = slides[to].line
    if (line !== undefined && line >= 0 && line === slides[i]?.line) return  // 同一句的講解換頁：影片不動
    stopAt.current = null
    if (!p) return
    const st = p.getPlayerState()
    if (line === undefined) { if (st === 1 || st === 3) p.pauseVideo(); return }
    if (line < 0) return
    if (follow) { p.seekTo(lines[line].start, true); p.playVideo(); return }
    // 還沒播過（-1、5）時 seekTo 會直接開播，所以只在播過之後才先跳到句首
    if (st === 1 || st === 2 || st === 3) { p.seekTo(lines[line].start, true); p.pauseVideo() }
  }, [i, n, slides, follow, lines])

  /** 播放／暫停：在歌詞頁就只播這一句（播完自動停）；連播或封面就整首播 */
  const play = useCallback(() => {
    const p = playerRef.current
    if (!p) return
    const st = p.getPlayerState()
    if (st === 1 || st === 3) { p.pauseVideo(); return }
    if (follow || loop || curLine === null) { p.playVideo(); return }
    const L = lines[curLine]
    const t = p.getCurrentTime()
    if (st !== 2 || t < L.start - 0.3 || t >= L.end - 0.1) p.seekTo(L.start, true)
    stopAt.current = L.end
    p.playVideo()
  }, [follow, loop, curLine, lines])

  const toggleFollow = useCallback(() => {
    const p = playerRef.current
    if (!follow && p) {
      setLoop(false)
      stopAt.current = null
      if (curLine !== null && p.getPlayerState() !== 1) p.seekTo(lines[curLine].start, true)
      p.playVideo()
    }
    setFollow(!follow)
  }, [follow, curLine, lines])

  const toggleLoop = useCallback(() => {
    if (curLine === null) return
    const p = playerRef.current
    if (!loop && p) { setFollow(false); stopAt.current = null; p.seekTo(lines[curLine].start, true); p.playVideo() }
    setLoop(!loop)
  }, [loop, curLine, lines])

  const fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.() }
  const exit = useCallback(() => { if (document.fullscreenElement) document.exitFullscreen(); nav(doc.pagePath) }, [nav, doc.pagePath])

  // 鍵盤：← → 換頁（翻頁筆 PageUp/PageDown 也可以），空白鍵播放這句，
  // A 連播、L 循環、R 音標、Z 中文、S 斷詞、N 講解、F 全螢幕、Esc 離開
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.zoom-overlay')) return
      if ((e.target as HTMLElement).closest('input, select, textarea')) return
      const k = e.key.toLowerCase()
      if (['ArrowRight', 'PageDown', 'ArrowDown'].includes(e.key)) { e.preventDefault(); goto(i + 1) }
      else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); goto(i - 1) }
      else if (e.key === ' ') { e.preventDefault(); play() }
      else if (e.key === 'Home') goto(0)
      else if (e.key === 'End') goto(n - 1)
      else if (k === 'a') toggleFollow()
      else if (k === 'l') toggleLoop()
      else if (k === 'r') setShowRom(x => !x)
      else if (k === 'z') setShowZh(x => !x)
      else if (k === 's') setShowSeg(x => !x)
      else if (k === 'n') setShowNotes(x => !x)
      else if (k === 'f') fullscreen()
      else if (e.key === 'Escape' && !document.fullscreenElement) exit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [i, n, goto, play, toggleFollow, toggleLoop, exit])

  // 離開這句就關掉循環
  useEffect(() => { setLoop(false) }, [curLine])

  const withVideo = cur.line !== undefined
  const fit = useCallback(() => { if (stage.current && inner.current) fitInto(stage.current, inner.current, 2) }, [])
  useLayoutEffect(fit, [fit, i, slides, withVideo])
  useEffect(() => {
    // 縮放本身會改變大小，留到下一格再算，免得 ResizeObserver 一直循環
    let raf = 0
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit) })
    if (stage.current) ro.observe(stage.current)
    if (inner.current) ro.observe(inner.current)
    return () => { ro.disconnect(); cancelAnimationFrame(raf) }
  }, [fit, i])

  const tog = (on: boolean, set: (f: (x: boolean) => boolean) => void, label: string, key: string) => (
    <button className={on ? 'on' : undefined} onClick={() => set(x => !x)} title={key}>{label}</button>
  )

  return (
    <div className={`present spage spt tf-${art ? 'loopless' : 'std'}`}>
      <div className="pt-top">
        <span className="pt-where">{doc.title}｜{cur.section}</span>
        <nav className="spt-chapters" aria-label="章節">
          {chapterStart.map(({ c, k }) => (
            <button key={c} type="button" className={cur.chapter === c ? 'on' : undefined} aria-current={cur.chapter === c ? 'step' : undefined} onClick={() => goto(k)}>{c}</button>
          ))}
        </nav>
        <span className="pt-tools">
          {tog(showRom, setShowRom, '音標', 'R')}
          {tog(showZh, setShowZh, '中文', 'Z')}
          {tog(showSeg, setShowSeg, '斷詞', 'S')}
          {tog(showNotes, setShowNotes, '講解', 'N')}
          {tog(art, setArt, '藝術字', '')}
          <button onClick={fullscreen} title="F">全螢幕</button>
          <button onClick={exit} title="Esc">離開</button>
        </span>
      </div>

      <div className={`spt-body${withVideo ? '' : ' novid'}`}>
        <div className="spt-vid">
          <div className="vplayer">
            <div ref={hostRef} className="vhost" />
            {status !== 'ready' && (
              <div className="vover">
                {status === 'loading' ? <p>載入播放器…</p> : <>
                  <p>{errorMsg}</p>
                  {!doc.videoSrc && <a className="btn" href={`https://www.youtube.com/watch?v=${doc.youtubeId}`} target="_blank" rel="noopener noreferrer">在 YouTube 開啟</a>}
                </>}
              </div>
            )}
          </div>
          <div className="vctl">
            <button type="button" className="vtog" aria-pressed={playing} onClick={play} disabled={status !== 'ready'} title="空白鍵">
              {playing ? '⏸ 暫停' : curLine !== null && !follow && !loop ? '▶ 播這句' : '▶ 播放'}
            </button>
            <button type="button" className="vtog" aria-pressed={follow} onClick={toggleFollow} disabled={status !== 'ready'} title="A">連播</button>
            <button type="button" className="vtog" aria-pressed={loop} onClick={toggleLoop} disabled={status !== 'ready' || curLine === null} title="L">循環這句</button>
            <button type="button" className="vtog" aria-pressed={rate !== 1} onClick={() => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length])} disabled={status !== 'ready'}>語速 {rate}×</button>
            <Volume player={playerRef.current} ready={status === 'ready'} />
          </div>
          <p className="small muted spt-keys">← → 換句・空白鍵 播放這句・A 連播・L 循環</p>
        </div>
        <div className="pt-stage spt-stage" ref={stage}>
          <div className="pt-inner spt-inner" ref={inner} key={i}>{cur.body}</div>
        </div>
      </div>

      <div className="pt-bottom">
        <button onClick={() => goto(i - 1)} disabled={i === 0} aria-label="上一頁">‹</button>
        <span>{i + 1} / {n}</span>
        <button onClick={() => goto(i + 1)} disabled={i >= n - 1} aria-label="下一頁">›</button>
      </div>
      <button className="pt-sidebtn" onClick={() => setSide(x => !x)} aria-label="投影片列表">☰</button>
      <div className="pt-edge" onMouseEnter={() => setSide(true)} />
      {side && (
        <nav className="pt-side spt-side" onMouseLeave={() => setSide(false)} aria-label="投影片列表">
          {slides.map((x, k) => (
            <button key={k} className={k === i ? 'on' : undefined} onClick={() => { goto(k); setSide(false) }} ref={k === i ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}>
              <span>{k + 1}　{x.section}</span>
              {x.line !== undefined && x.line >= 0 && <span className="th spt-side-th">{lines[x.line].th}</span>}
            </button>
          ))}
        </nav>
      )}
      <div className="pt-progress" style={{ width: `${((i + 1) / n) * 100}%` }} />
    </div>
  )
}

/** 閱讀測驗：只出泰文，不管音標／中文開關（也不顯示解析的中文） */
function Quiz({ q, n, total, pick, onPick }: { q: SongQuiz; n: number; total: number; pick?: number; onPick: (i: number) => void }) {
  const done = pick !== undefined
  return (
    <div className="spt-quiz">
      <p className="small muted">閱讀測驗 {n} / {total}</p>
      <p className="th spt-q">{q.q}</p>
      <div className="spt-opts">
        {q.options.map((o, k) => (
          <button
            key={k}
            type="button"
            className={`vtog th${done && k === q.answer ? ' sq-ok' : ''}${pick === k && k !== q.answer ? ' sq-no' : ''}`}
            onClick={() => onPick(k)}
          >{'ABCD'[k]}　{o}</button>
        ))}
      </div>
      {done && <p role="status">{pick === q.answer ? '✓ 答對了！' : '✗ 再想想～'}{pick === q.answer && thaiOnly(q.explain) && <> <span className="th">{thaiOnly(q.explain)}</span></>}</p>}
    </div>
  )
}

/** 解析寫成「泰文原句：中文」，只留泰文那段；沒有泰文就不顯示 */
function thaiOnly(t?: string) {
  const head = (t ?? '').split(/[：:]/)[0].trim()
  return /[\u0E00-\u0E7F]/.test(head) ? head : ''
}

function VocabQuiz({ q, n, total, pick, onPick, showRom }: { q: VocabQ; n: number; total: number; pick?: number; onPick: (i: number) => void; showRom: boolean }) {
  const done = pick !== undefined
  return (
    <div className="spt-quiz">
      <p className="small muted">單字測驗 {n} / {total}・選出正確的中文意思</p>
      <p className="th spt-q spt-vq">{q.note.th}</p>
      {showRom && q.note.rom && <p className="spt-rom"><Rom text={q.note.rom} /></p>}
      <div className="spt-opts">
        {q.options.map((o, k) => (
          <button
            key={k}
            type="button"
            className={`vtog${done && k === q.answer ? ' sq-ok' : ''}${pick === k && k !== q.answer ? ' sq-no' : ''}`}
            onClick={() => onPick(k)}
          >{'ABCD'[k]}　{o}</button>
        ))}
      </div>
      {done && <p role="status">{pick === q.answer ? '✓ 答對了！' : '✗ 再想想～'}</p>}
    </div>
  )
}

/** 填空測驗：5 題放同一頁、只有泰文（不管音標／中文開關）。點句子選要填哪一題（預設第一題），再點下面的字填進去；填錯可以再點別的字換掉 */
function ClozeQuiz({ items, bank, picks, at, onAt, onPick }: {
  items: ClozeQ[]; bank: string[]; picks: Record<number, string>; at: number; onAt: (k: number) => void
  onPick: (k: number, th: string) => void
}) {
  const right = items.filter((q, k) => picks[k] === q.note.th).length
  return (
    <div className="spt-quiz spt-cloze">
      <p className="small muted">填空測驗・點一題，再從下面的單字選一個填進空格（答對 {right} / {items.length}）</p>
      <ol className="spt-clist">
        {items.map((q, k) => {
          const pick = picks[k]
          const ok = pick === q.note.th
          return (
            <li key={k} className={k === at ? 'on' : undefined} onClick={() => onAt(k)}>
              <p className="th">
                {q.before}<span className={`spt-blank${pick === undefined ? '' : ok ? ' sq-ok' : ' sq-no'}`}>{pick ?? '\u3000\u3000\u3000'}</span>{q.after}
                {pick !== undefined && <span className="spt-mark">{ok ? '✓' : '✗'}</span>}
              </p>
            </li>
          )
        })}
      </ol>
      <div className="spt-bank">
        {bank.map(th => {
          const used = items.some((q, k) => picks[k] === th && th === q.note.th)
          return <button key={th} type="button" className={`vtog th${used ? ' sq-ok' : ''}`} onClick={() => onPick(at, th)}>{th}</button>
        })}
      </div>
    </div>
  )
}
