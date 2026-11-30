import { useId } from 'react'

// 清尾音的嘴形動畫（L10 老師：只放正面，嘴形由開到合；口腔側面圖試過，太難懂，拿掉了）：先張開（念母音）→ 變成尾音的嘴形、停住 → 重複
// 列印、系統設定「減少動態效果」時只顯示最後的嘴形（不動）
export type MouthShape = 'm' | 'n' | 'y' | 'w' | 'ng'

// w／h：嘴唇外緣的半寬、半高；iw／ih：張開的半寬、半高；tongue：舌頭中心離嘴巴中心多遠（往下為正）
interface Shape { w: number; h: number; iw: number; ih: number; tongue: number; noTeeth?: boolean }
const OPEN: Shape = { w: 46, h: 40, iw: 33, ih: 27, tongue: 27 }
const END: Record<MouthShape, Shape & { alt: string }> = {
  m: { w: 46, h: 17, iw: 43, ih: .9, tongue: 20, noTeeth: true, alt: '雙唇從張開到閉起' },
  n: { w: 54, h: 20, iw: 41, ih: 9, tongue: 5, alt: '嘴形從張開到往旁邊拉，舌尖往上頂' },
  y: { w: 58, h: 17, iw: 47, ih: 6, tongue: 18, alt: '嘴形從張開到往旁邊拉，成「一」' },
  w: { w: 26, h: 24, iw: 9, ih: 9, tongue: 30, noTeeth: true, alt: '嘴形從張開到收圓，成「ㄨ」' },
  ng: { w: 42, h: 30, iw: 29, ih: 18, tongue: 13, alt: '嘴巴保持張開、不往旁邊拉，舌根往上抬' },
}
const cx = 80, cy = 80
const teethY = (s: Shape) => cy - s.ih - (s.noTeeth ? 12 : 2)  // noTeeth：最後的嘴形看不到牙齒（閉唇、圓唇）
const lipPath = ({ w, h }: Shape) => `M${cx - w} ${cy} C${cx - w * .6} ${cy - h * .9} ${cx - w * .3} ${cy - h * 1.35} ${cx} ${cy - h * .85} C${cx + w * .3} ${cy - h * 1.35} ${cx + w * .6} ${cy - h * .9} ${cx + w} ${cy} C${cx + w * .55} ${cy + h * 1.5} ${cx - w * .55} ${cy + h * 1.5} ${cx - w} ${cy} Z`

function Mouth({ end, moving }: { end: Shape; moving: boolean }) {
  const id = useId()
  const anim = (attr: string, f: (s: Shape) => string | number) => moving && (
    <animate attributeName={attr} values={[OPEN, OPEN, end, end, OPEN].map(f).join(';')} keyTimes="0;0.15;0.45;0.88;1" calcMode="spline" keySplines="0 0 1 1;.4 0 .2 1;0 0 1 1;.4 0 .2 1" dur="3.2s" repeatCount="indefinite" />
  )
  const opening = <ellipse cx={cx} cy={cy} rx={end.iw} ry={end.ih}>{anim('rx', s => s.iw)}{anim('ry', s => s.ih)}</ellipse>
  return (
    <svg className={moving ? 'mouth-moving' : 'mouth-still'} viewBox="8 22 144 112" aria-hidden="true">
      <defs><clipPath id={`${id}o`}>{opening}</clipPath></defs>
      <path d="M72 30 q8 7 16 0" fill="none" stroke="#d9a684" strokeWidth="3" strokeLinecap="round" />
      <path d={lipPath(end)} fill="#dd7474" stroke="#b95454" strokeWidth="2.5" strokeLinejoin="round">{anim('d', lipPath)}</path>
      <g fill="#5a2030">{opening}</g>
      <g clipPath={`url(#${id}o)`}>
        <ellipse cx={cx} cy={cy + end.tongue} rx="24" ry="13" fill="#ee8f99" stroke="#c9616d" strokeWidth="1.5">{anim('cy', s => cy + s.tongue)}</ellipse>
        {/* 上排牙齒：跟著開口的上緣 */}
        <rect x={cx - 50} y={teethY(end)} width="100" height="9" rx="2" fill="#fff">{anim('y', teethY)}</rect>
      </g>
    </svg>
  )
}

export default function MouthFigure({ shape }: { shape: MouthShape }) {
  const end = END[shape]
  return <div className="mouthfig" role="img" aria-label={end.alt}><Mouth end={end} moving /><Mouth end={end} moving={false} /></div>
}
