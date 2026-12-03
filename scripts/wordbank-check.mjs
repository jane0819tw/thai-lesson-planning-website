// 檢查影片字庫（data/video-wordbank.json）和各影片 vocab 對不對得上：
//   npm run wordbank
// 列出：影片指到但字庫沒有的字、字庫重複的字、沒有影片用到的字、例句少於三句的字
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data')
const key = (th, sense) => (sense ? `${th}｜${sense}` : th)
const bank = JSON.parse(readFileSync(join(root, 'video-wordbank.json'), 'utf8'))
const used = new Map()
const missing = []
const keys = new Map()
for (const e of bank) keys.set(key(e.th, e.sense), (keys.get(key(e.th, e.sense)) ?? 0) + 1)
for (const f of readdirSync(join(root, 'videos')).filter(f => f.endsWith('.json'))) {
  const v = JSON.parse(readFileSync(join(root, 'videos', f), 'utf8'))
  for (const r of v.vocab ?? []) {
    const k = key(r.th, r.sense)
    if (!keys.has(k)) missing.push(`${v.id}：${k}`)
    used.set(k, [...(used.get(k) ?? []), v.id])
  }
}
const dup = [...keys].filter(([, n]) => n > 1).map(([k]) => k)
const unused = [...keys.keys()].filter(k => !used.has(k))
const few = bank.filter(e => e.examples.length < 3).map(e => `${key(e.th, e.sense)}（${e.examples.length}）`)
const shared = [...used].filter(([, ids]) => ids.length > 1).map(([k, ids]) => `${k}：${ids.join('、')}`)
const show = (title, list) => console.log(`\n${title}：${list.length ? '\n  ' + list.join('\n  ') : '無'}`)
console.log(`字庫 ${bank.length} 個字，影片用到 ${used.size} 個`)
show('❌ 影片指到、字庫沒有', missing)
show('❌ 字庫重複', dup)
show('⚠️ 沒有影片用到', unused)
show('多支影片共用', shared)
show('例句少於三句', few)
process.exitCode = missing.length || dup.length ? 1 : 0
