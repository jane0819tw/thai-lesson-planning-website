"""批次產生課程發音 mp3（edge-tts，th-TH-PremwadeeNeural）。
用法：python3 scripts/gen-audio.py lesson-01 [lesson-02 ...] [--only 詞1 詞2 ...]
      會話課：python3 scripts/gen-audio.py conv1-01（＝ data/conversation/1/lesson-01.json）
      --only：只處理列出的詞，並強制重生（會覆蓋已存在的檔案）
輸出：public/audio/<hash>.mp3 與 public/audio/manifest.json（泰文文字 → 檔名）。
前端 speak(text) 會先查 manifest，有檔就播 mp3，否則退回瀏覽器語音。
已存在的檔案會略過；要重做某個詞，刪掉對應 mp3 與 manifest 條目再執行。
"""
import asyncio, hashlib, json, pathlib, re, sys, aiohttp, edge_tts
from gtts import gTTS  # pip install gTTS；非官方管道，公開／商用前見 docs/audio-rerecord.md

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "audio"
VOICE = "th-TH-PremwadeeNeural"
RATE = "-20%"
BARE_RATE = "-45%"  # 單獨「子音＋อ」音節單唸會太短促，用更慢的語速拉長

is_note = lambda s: s == "x" or s == "(x)" or "不發音" in s or s.startswith("用")
name_text = lambda s: re.sub(r"\s+", "", s)  # 同 src/audio/speak.ts 的 nameText

# 單一符號（ะ า）直接念符號本身；多個符號（เ-ะ）會被拆成兩個母音，改寫成「เอะ」（同 src/strokes.ts 的 vowelSpeech）
vowel_speech = lambda f: f.replace("-", "อ") if len(f.replace("-", "")) > 1 or f.replace("-", "") in ("อ", "ไ", "ใ", "ำ") else f.replace("-", "")  # อ ไ ใ 單念會念成符號名稱，補成 ออ ไอ ใอ

# 個別詞指定來源（優先於自動規則）：聽過覺得某個來源唸得不對時，在這裡換成另一個
FORCE_GTTS = {"ข้าวเหนียว", "หมูปิ้ง", "ชอบมาก", "นิดหน่อย", "ฤๅษี", "องุ่น", "ปริมาณ", "กรุณา", "โก๋แก่", "เออเออ", "ขอ", "ผอผึ้ง", "ฃอฃวด", "พ้า", "ยอยักษ์", "ณอเณร", "นาฬิกา", "ทำไมวะ", "แฟน", "วาฬใหญ่", "กี่น", "คี่น", "คั้น", "หรดี", "กั๊บ", "ก๊าบ", "คับ", "ค้าบ", "คิด", "จังหวัดอยุธยา", "จังหวัดอยุธยาสวยมาก", "ยักษ์", "กอล์ฟ", "ภูมิ", "ตีกอล์ฟ", "โพธิ์", "กอ", "ก่อ", "ก้อ", "ก๊อ", "ก๋อ", "จอ", "จ่อ", "จ้อ", "จ๊อ", "จ๋อ", "ฎอชฎา", "สวัสดีค่ะ ฉันชื่อเจน", "ก๊า", "ปู่", "ฉันชื่อเจนค่ะ", "ฉันมาจากไต้หวัน", "มาเลเซีย", "ข้าวหมูแดง", "ไก่ย่าง"}  # 會話 L1：edge-tts 連續三次回空音訊（2026-11-11），改 gTTS  # L1 聲調表與 ฎอ ชฎา：老師 2026-11-05 要求全部重生，改 gTTS；L2 ก๋ะ ก๊า ปู่ 老師 2026-11-07 要求重生  # 子音名稱用「連寫」當 key（กอไก่ 這種）
# 個別詞指定合成文字：含大寫數字的句子老師說要重錄的，數字直接寫成念法（L18 ฉันกินชานม ๓ แก้ว）；ฃ 是廢字，edge-tts 讀不出單獨一個，改念「ฃอ」
# ก๋ะ（L2）：edge-tts 單獨念會回空音訊、gTTS 念成長音；加驚嘆號 edge-tts 才念得出來，短、先降後升（2026-11-07）
FORCE_SYNTH = {"ก๋ะ": "ก๋ะ!", "ฃ": "ฃอ", "ฃอฃวด": "ขอ ฃวด", "ฉันกินชานม ๓ แก้ว": "ฉันกินชานม สาม แก้ว"}  # ฃอ 引擎念不好，發音時偷換成 ขอ（畫面仍顯示 ฃอ ฃวด）
FORCE_EDGE = {"ก๋ะ", "เตอ", "เตีย", "เบือะ", "เจือะ", "เจือ", "อัว", "ตัวะ"}
# 個別句子指定語速（edge-tts）：老師聽過覺得太快的
FORCE_RATE = {"ช่วงนี้เป็นยังไงบ้าง": "-40%", "ไม่ไป ฉันเหนื่อย": "-40%"}

THAI_DIGITS = re.compile("[๐-๙]")
TO_ARABIC = str.maketrans("๐๑๒๓๔๕๖๗๘๙", "0123456789")

gtts_texts = set()  # 以 อ 當載體的單獨母音（อะ、อา、เอะ…）與母音卡的短／長音例字（กะ、กา…）：edge-tts 會唸跑掉，改用 gTTS

def collect(lesson):
    texts = set()
    synth_override = {}
    for c in lesson.get("consonants", []):
        texts.add(name_text(c["name"]))
        synth_override[name_text(c["name"])] = c["name"]  # 名稱中間的空格保留，第一個音節的聲調才會正確
        texts.add(c["char"])
        texts.update(w["thai"] for w in c.get("words", []))
    for v in lesson.get("vowels", []):
        syl = v.get("shortSyllables", []) + v.get("longSyllables", [])  # 母音卡的短音／長音例字也走 gTTS
        gtts_texts.update(syl); texts.update(syl)
        vs = {vowel_speech(f) for f in (v.get("short"), v.get("long")) if f}  # 母音單獨念；同 src/strokes.ts 的 vowelSpeech
        gtts_texts.update(vs); texts.update(vs)  # 單獨母音走 gTTS
        texts.update(w["thai"] for w in v.get("words", []))
    texts.update(w["thai"] for w in lesson.get("vocab", []))
    texts.update(lesson.get("homework", []))  # 作業聽寫字（L14 有幾個不在單字、練習裡）
    for v in lesson.get("sanskritVowels", []):  # 梵文母音的念法（รึ、ริ…）同母音，走 gTTS
        snd = {r["sound"] for r in v["readings"]}
        gtts_texts.update(snd); texts.update(snd)
    for n in lesson.get("numerals", []):  # 大寫數字（L18）：念法、數字本身
        texts.update((n["word"], n["digit"]))
        synth_override[n["digit"]] = n["word"]  # 單獨一個泰文數字直接念它的念法
    for r in lesson.get("rules", []):
        texts.update(t["speak"] for t in r.get("demo", []) if t.get("speak"))
        texts.update(t["speak"] for d in r.get("demos", []) for t in d if t.get("speak"))
        if r.get("sentence"):  # 說明卡例句（L1 สวัสดีค่ะ ฉันชื่อเจน）；同 src/components/RuleExtras.tsx 的 sentenceText
            texts.add(" ".join("".join(w["th"] for w in p["words"]) for p in r["sentence"]))
    # 聲調表：獨立的 toneTables，以及放在說明卡（rules）或母音前置說明卡（preface）裡的 toneTable
    tables = list(lesson.get("toneTables", []))
    tables += [r["toneTable"] for r in lesson.get("rules", []) if r.get("toneTable")]
    tables += [t for r in lesson.get("rules", []) for t in r.get("toneTables", [])]  # 一張說明卡放好幾張聲調表（L6）
    tables += [r["toneTable"] for v in lesson.get("vowels", []) for r in v.get("preface", []) + v.get("after", []) if r.get("toneTable")]
    tables += [t for x in lesson.get("review", []) + lesson.get("extras", []) for t in x.get("toneTables", [])]  # 複習、補充卡裡的聲調總表
    for t in tables:
        for row in t["rows"]:
            texts.update(re.sub(r"\s*\(x\)", "", c) for c in row["cells"] if not is_note(c))
    for g in lesson.get("practice", []):
        texts.update(i["thai"] for i in g.get("items", []))
        synth_override.update({i["thai"]: i["thai"].replace("/", " ") for i in g.get("items", []) if "/" in i["thai"]})  # 「A / B」兩種回答：斜線不念出來
    for t in lesson.get("readingCases", []):  # 縮寫（L20 กรุงเทพฯ）：音檔念全名
        synth_override.update({w["thai"]: w["full"] for c in t["cases"] for w in c["words"] if w.get("full")})
    for t in texts:  # ฯลฯ（L20）：引擎不一定會念，換成講義教的念法 เป็นต้น
        if "ฯลฯ" in t and t not in synth_override:
            synth_override[t] = t.replace("ฯลฯ", "เป็นต้น")
    for t in texts:  # 含泰文數字的短語（๗๐ บาท）：換成阿拉伯數字再合成，引擎才會念成 เจ็ดสิบ
        if THAI_DIGITS.search(t) and t not in synth_override:
            synth_override[t] = t.translate(TO_ARABIC)
    return {t.strip() for t in texts if t and t.strip()}, synth_override

# 會話課（data/conversation/<級>/lesson-NN.json）：同 src/conversation/data.ts 的 plain()
conv_plain = lambda s: re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", "", re.sub(r"\{\{|\}\}|\[\[|\]\]", "", s)).replace("／", " ")).strip()

def collect_conv(lesson):
    """會話課有播放鈕的句子：短句、數字表的格子、句型、例句、單字、接話小工具、模板、對話串、練習提示句、補充例句、總結、複習"""
    texts = []
    for b in lesson.get("blocks", []):
        if b["type"] == "pattern": texts.append(b["th"])
        texts += [x["th"] for k in ("items", "examples", "vocab", "sideVocab", "toolbox", "lines") for x in b.get(k, [])]
        if b["type"] == "numtable": texts += [c.split("｜")[0] for r in b["rows"] for c in r["cells"] if "｜" in c]
    texts += [s["th"] for x in (lesson.get("dialogue") or {}).get("lines", []) for s in x["segs"]]
    texts += [x["th"] for p in lesson.get("practice", []) for x in p.get("hints", [])]
    texts += [x["th"] for e in lesson.get("extras", []) for x in e.get("lines", [])]
    texts += [x["th"] for x in lesson.get("recap", [])]
    texts += [x[k]["th"] for x in lesson.get("review", []) for k in ("q", "a")]
    texts = {conv_plain(t) for t in texts}
    return {t for t in texts if t}, {}

def lesson_file(i):
    m = re.fullmatch(r"conv(\d+)-(\d+)", i)
    return ROOT / "data" / "conversation" / m[1] / f"lesson-{m[2]}.json" if m else ROOT / "data" / "lessons" / f"{i}.json"

BPS, FR = 6000, 144  # edge-tts 輸出 48kbps mono mp3：每秒 6000 bytes，每個 frame 144 bytes
BARE = re.compile(r"^[ก-ฮ]อ$")  # 單獨的「子音＋อ」（กอ、จอ…）：TTS 單唸會偏低調，改取連唸三次的第一個

async def stream(text, rate):
    async def run():
        data, wb = b"", []
        async for m in edge_tts.Communicate(text, VOICE, rate=rate, boundary="WordBoundary").stream():
            if m["type"] == "audio": data += m["data"]
            else: wb.append((m["offset"] / 1e7, m["duration"] / 1e7))
        return data, wb
    return await asyncio.wait_for(run(), 45)  # 服務偶爾整個沒回應（2026-11-10 會話 L1 卡了半小時），逾時就重試

async def gen(text, f, synth=None):
    if text in gtts_texts:
        try:
            await asyncio.to_thread(lambda: gTTS(synth or text, lang="th").save(str(f)))
            return f.stat().st_size > 0
        except Exception as e:
            print("gTTS 失敗:", text, e); f.unlink(missing_ok=True); return False
    r0 = FORCE_RATE.get(text, RATE)
    for k, rate in enumerate((r0, r0, r0, "+0%")):
        if k: await asyncio.sleep(2 * k)  # 服務偶爾回 503／逾時，等一下再試
        try:
            if BARE.match(text):
                data, wb = await stream(f"{text} {text} {text}", BARE_RATE)
                start = wb[0][0]
                end = wb[1][0]  # 切到第二個字開始前，保留完整尾音
                a = int(max(0, start - 0.03) * BPS) // FR * FR
                b = -(-int(end * BPS) // FR) * FR
                f.write_bytes(data[a:b])
            else:
                f.write_bytes((await stream(synth or text, rate))[0])
            return f.stat().st_size > 0
        except (edge_tts.exceptions.NoAudioReceived, aiohttp.ClientError, asyncio.TimeoutError, TimeoutError):
            f.unlink(missing_ok=True)
    return False

async def main(ids, only=None):
    OUT.mkdir(parents=True, exist_ok=True)
    mf = OUT / "manifest.json"
    manifest = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else {}
    texts, synth = set(), {}
    for i in ids:
        t, o = (collect_conv if i.startswith("conv") else collect)(json.loads(lesson_file(i).read_text(encoding="utf-8")))
        texts |= t; synth.update(o)
    gtts_texts.update(FORCE_GTTS); gtts_texts.difference_update(FORCE_EDGE)
    synth.update(FORCE_SYNTH)
    if only:
        texts = {t for t in texts if t in only}
        missing = set(only) - texts
        if missing: print("不在所選課程中，略過:", *sorted(missing))
    new = failed = 0
    made = set()  # 這次實際生成的詞（來源標記只對它們更新）
    sf = OUT / "sources.json"  # 記錄每段音檔的來源，之後整批換成官方服務或真人錄音時用
    srcs = json.loads(sf.read_text(encoding="utf-8")) if sf.exists() else {}
    for t in sorted(texts):
        name = hashlib.sha1(t.encode()).hexdigest()[:10] + ".mp3"
        f = OUT / name
        if srcs.get(t, "").startswith("azure:") and f.exists():  # 老師在 Azure 試聽頁選定的，不要被 edge-tts／gTTS 蓋掉
            manifest[t] = name
            if only: print("已改用 Azure，略過（要重做用 scripts/gen-audio-azure.py）:", t)
            continue
        if not only and f.exists() and f.stat().st_size > 0:
            manifest[t] = name
            continue
        if await gen(t, f, synth.get(t)):
            manifest[t] = name; new += 1; made.add(t)
        else:
            failed += 1; print("FAILED:", t)
    for t in texts:
        if t in manifest and (t in made or t not in srcs):
            srcs[t] = "gtts" if t in gtts_texts else "edge-tts"
    sf.write_text(json.dumps(srcs, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    mf.write_text(json.dumps(manifest, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    print(f"{len(texts)} texts, {new} new, {failed} failed, manifest {len(manifest)} entries")

args = sys.argv[1:]
only = args[args.index("--only") + 1:] if "--only" in args else None
ids = [a for a in (args[:args.index("--only")] if only else args)] or ["lesson-01"]
asyncio.run(main(ids, only))
