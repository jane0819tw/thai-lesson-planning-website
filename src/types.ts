// 資料型別：日後若改接資料庫/API，只要回傳同樣的形狀，前端不用改。
// 內容來源：泰語認字講義 L1–L10（拼音、解釋、單元規劃皆依講義）。
export type ConsonantGroup = 'mid' | 'high' | 'lcp' | 'lcs'

/** noQuiz：補充用的字（L16 ประวัติศาสตร์），課程頁照常顯示、有音檔，但不出現在聽音選字（作業、互動練習） */
export interface WordItem { thai: string; zh: string; roman?: string; star?: boolean; noQuiz?: boolean; group?: string; audioUrl?: string | null; image?: ExtraImage }
export interface DemoTile { th: string; sub?: string; op?: string; icon?: string; speak?: string }
/** 例句：一個 part＝空格隔開的一段（words＝段裡的詞，下方逐詞標中文；zh＝整段的意思） */
export interface SentencePart { words: { th: string; zh: string }[]; zh?: string }
export interface Rule { id: string; title: string; body: string; demo?: DemoTile[]; parts?: { body: string; demo?: DemoTile[] }[]; toneTable?: ToneTable; toneTables?: ToneTable[]; unit?: string; at?: 'concept' | 'consonants' | 'top'; afterLetter?: string; sentence?: SentencePart[]; noSlide?: boolean }  // toneTable：說明卡內直接顯示聲調表；toneTables：好幾張聲調表放同一張說明卡（L6：LCp 表＋高子音對照表，和說明合成一頁）；title 留空＝不顯示標題；unit：放進這個小單元的區塊（見 Lesson.clusters）；parts：接在 demo 後面的「說明＋圖解」段落，讓每段說明緊接著自己的圖解（L1 子音怎麼念：第 1、2 點配 ก＋อ，第 3 點配 กอ＋ไก่）；sentence：例句（L1 文字系統：สวัสดีค่ะ ฉันชื่อเจน，標出空格分句、詞與詞不空格），整句有音檔；noSlide：課程頁顯示、投影片不放；afterLetter：搭配 at:'consonants'，改排在這個字母（char）後面（L1：看完 ก 再解釋）；at：concept＝放在「基本概念」區塊（和音節組成圖一起，L1），consonants＝放在「子音」區塊最上面，top＝放在所屬小單元（unit）區塊的最上面、結構圖前面（L16-1）
export interface Consonant {
  id: string; char: string; name: string; roman: string; zh: string
  sound: string; group: ConsonantGroup; sameHigh: string; words: WordItem[]; audioUrl?: string | null
  /** 取代「發音 X」的說明（L1 อ：當子音不發音，當母音發 or 音） */
  soundNote?: string
  /** 列印講義從這個字母開始換到下一頁（L6 ภ） */
  printBreak?: boolean
}
export interface Vowel {
  id: string; ipa: string; short: string; long: string
  shortSyllables: string[]; longSyllables: string[]; words: WordItem[]; note: string
  /** 顯示在這個母音卡「前面」的說明卡（例如拼讀範例） */
  preface?: Rule[]
  /** 顯示在這張母音卡「後面」的說明卡（L2：先看第一組母音 /a/，再看拼讀規則聲調表） */
  after?: Rule[]
  /** 顯示在這張母音卡「前面」的小標題（例如把複合母音、特殊母音分成兩組） */
  heading?: string
  /** 連續幾張標 inRow 的母音卡會排在同一列（特殊母音只有短音，卡片很小） */
  inRow?: boolean
}
/** 尾音卡：一個尾音一張卡；group 對應 vocab 的 group，那幾個單字就排在這張卡裡 */
export interface Final { id: string; sound: string; letters: string[]; group: string; mouth: string; splitMain?: boolean; mouthFig?: 'm' | 'n' | 'y' | 'w' | 'ng'; lines?: string[] }  // lines：字母分組、一組一列顯示（每列用空白分隔，例：["ก", "ค ฆ ข"]），有填就取代 letters 的排法
/** 母音加尾音後的寫法（L11 母音變形）：finals＝加尾音的寫法（x＝尾音位置，可有兩種，例：เ-ย、เ-ิx），沒填＝講義的「/」；words 的字要在 vocab 裡才有中文；changed＝寫法會變（講義橘底） */
export interface VowelShift { vowel: string; finals?: string[]; words: string[]; changed?: boolean; note?: string }
/** heads：左右兩組的標題（例如短母音、長母音）；rows：同一列左右對照。一種母音有兩種變形時分兩列：下一列那一邊填 null＝和上一列合併；vowel 填空字串＝只合併母音那一格 */
export interface VowelShiftTable { title?: string; heads: [string, string]; rows: [VowelShift | null, VowelShift | null][] }
export interface ToneRow { label: string; cells: string[]; fill?: boolean; group?: string; mark?: boolean }  // fill：ห 補齊的那一列（黃底、藍字），空字串＝空白格；group：最左側多一欄子音類型，相鄰同 group 的列合併成一格；mark：講義整列橘底標示的重點列（例如濁尾音裡的低子音＋長母音）
export interface ToneTable { title: string; note?: string; rows: ToneRow[]; corner?: boolean; tint?: boolean | 'long' | 'short' }  // corner：標題放在表格左上角那一格（同講義排版）；tint：短母音列淺藍底、長母音列淺黃底；'long'＝全部淺黃底（例如有清尾音時一律依長母音的規則）；'short'＝全部淺藍底（有濁尾音時一律依短母音的規則）
/** 短句斷句作業的一個音節：c 子音、v 母音（用 - 標子音位置，例如 เ-า）、m 聲調符號（沒有就省略）、t 念第幾聲（1–5） */
export interface Syllable { syl: string; c: string; v: string; m?: string; f?: string; t: number }
/** f：尾音（L10）；final：這個字的尾音字母（尾音選填、尾音分類）。parts：有填就變成作業頁的斷句題；demo：示範題（答案直接顯示、不計分） */
export interface PracticeItem { thai: string; zh?: string; note?: string; parts?: Syllable[]; demo?: boolean; image?: ExtraImage; final?: string }
export interface PracticeGroup { title: string; items: PracticeItem[]; homework?: boolean; half?: boolean; third?: boolean; images?: boolean; qa?: boolean; unit?: string; quiz?: 'final' | 'sort' }  // unit：放進這個小單元的區塊、不放「練習」；qa：問答排法，第一個 item 是問句放左邊、其他是回答排在右邊；homework：改放在作業頁、不顯示在課程頁；half：每格佔半列（一列兩個）；third：一列三個；images：每個字配一張示意圖（沒圖顯示「圖片待補」）
export interface Pattern { thai: string; zh: string }
export interface LinkItem { title: string; url: string }
/** imageUrl：沒填＝顯示「圖片待補」；明確填 null＝這張卡本來就不需要圖（只有文字） */
export interface Meme { title: string; desc: string; imageUrl?: string | null; big?: string; half?: boolean }  // big：標題下方用大字顯示的泰文；half：只佔半列（兩張 half 卡並排，圖片縮小）
export interface ExtraImage { src: string; alt: string; credit?: string }  // credit：網路公開圖片的作者／授權標示（目前只記錄、不顯示在頁面上）
/** 二選一題：options 兩個寫法，answer＝正確的是第幾個（0 或 1） */
export interface Choice { options: [string, string]; answer: 0 | 1 }
export interface Extra { title: string; tab?: string; lines: string[]; images?: ExtraImage[]; toneTables?: ToneTable[]; choices?: Choice[]; finals?: { sound: string; main: string; others?: string }[] }  // finals：尾音字母小表（一個音一列，main 加底線、others 放括號裡），放在聲調表上面；tab：複習有好幾張卡時用分頁切換，分頁按鈕的短名稱（沒填用 title）；toneTables：補充卡內直接顯示聲調表（例如複習總表）；choices：二選一表格（點選後顯示對錯）

export interface DiagramTile { label: string; count?: string; color: 'pink' | 'yellow' | 'green' | 'blue'; dashed?: boolean; wide?: boolean; sub: { t?: string; b?: string; th?: string; i?: boolean }[] }
export interface Diagram { title: string; intro: string; tiles: DiagramTile[]; result: string; after?: string }  // after：「基本概念」區塊裡，組成圖排在這張說明卡（id）之後；沒填＝排最前面

/** 尾音總表（講義「N 音 M 字」）：kind＝清／濁；rule＝有這種尾音時依長音（long）或短音（short）的規則；rows 一個音一列，main＝主要字母、others＝同音的其他字母（空白分隔）；
 *  或用 lines 分組、一組一列顯示（第一列的第一個字母當主要字母，例：["ก", "ค ฆ ข"]）。音數、字數自動計算 */
export interface FinalsIntroConfig { kind: string; rule: 'long' | 'short'; rows: ({ sound: string; main: string; others?: string } | { sound: string; lines: string[] })[] }

/** 複合子音組合表（L13）：rows 一個 C1 一列，group＝子音類型（中／低／高），tint＝列底色（同講義分色：yellow／gray／pink），combos＝組合，crossed＝講義劃掉、不存在的組合；
 *  c2＝可以當 C2 的字母（合併成一格）；rules＝右邊的規則句；words＝例字拆解（parts＝拆法，用＋分段，母音用 - 標 อ 的位置，例：คร＋-ู；＝後面寫整個字怎麼分音節；tint 同上），中文從 vocab 帶 */
export interface ClusterRow { c1: string; group: string; tint: 'yellow' | 'gray' | 'pink'; combos: string[]; crossed?: string[] }
export interface ClusterWord { thai: string; parts: string; tint: ClusterRow['tint'] }
export interface ClusterIntroConfig { c2: string[]; rows: ClusterRow[]; rules: string[]; words: ClusterWord[]; unit?: string }  // unit：小單元名稱（例「L13-1 複合子音」），有填就自成一個區塊，同 unit 的說明卡、練習也排進來

/** Grouping（L15）：一個小單元一組「結構圖＋音節表＋例字表」。unit＝小單元名稱（自成一個區塊，同 unit 的說明卡、練習也排進來）；
 *  subtitle＝區塊標題下方的副標，直接講規則（例「MC/HC＋LCs：加 ห」），講義的小單元名稱容易混淆時用；c1／c2＝結構圖 C1、C2 下面的小字（例 MC/HC、LCs），空字串＝不寫；caption＝結構圖下方的補充；
 *  consonants＝音節表「子音」列：兩格＝第 1、第 2 個音節各一格，一格＝兩個音節合併；pron＝「音節發音」列，**文字**＝紅字（例 **ห**C2V(F)），\n 後面另起一行；
 *  note＝音節表最下面跨兩欄的紅字（例「＊不以複合子音發音」）；words＝例字，split＝講義「第1個音節-第2個音節」的念法（**文字**＝紅字，L17 標 F1，例 ผ**น**-**ละ**-ไม้；結構圖 boxes 的 big 也可以用），mark＝講義標紅的念法，中文從 vocab 帶
 *  L16 起可以有三個音節（Double Grouping）：pron 幾格就有幾個音節欄；vowels／finals＝「母音」「尾音」列（沒填＝ะ、V／/、(F)），null＝和上一列同一格（上下合併，例 L16-1 第 2 個音節「ร發ระ」跨子音、母音兩列）；
 *  boxes＝自訂結構圖（沒填＝C1｜C2 V (F)）：一個 box 一個框，cells 一格一個記號（label 上方小字、big 大字、sub 下方小字），pink＝講義的粉紅框（L16-2 的 C1ำ、ประ）；
 *  heading／body＝同一個小單元分好幾種情況時（L16-1 情況一 บ＋ริ、情況二 其他子音＋ร），每組結構圖上方的情況標題與說明（body 用 \n 分行列點，**文字**＝紅字）；
 *  pronOnly＝音節表只有「音節發音」一列（L16-2 ประ 那張表）；同一個 unit 可以有好幾組（依序排在同一個區塊）；star＝例字前面的＊（講義標註） */
export interface GroupingWord { thai: string; split: string; mark?: boolean; star?: boolean; group?: string }  // group：例字分組的標題（L16-1「C1 是 บ：บริ-」），換 group 就另起一張例字表
export interface GroupingCell { label?: string; big: string; sub?: string }
export interface GroupingUnit { unit: string; subtitle?: string; heading?: string; body?: string; c1: string; c2: string; caption?: string; boxes?: { cells: GroupingCell[]; pink?: boolean }[]; consonants: string[]; vowels?: (string | null)[]; finals?: string[]; pron: string[]; pronOnly?: boolean; note?: string; words: GroupingWord[] }

/** 情境讀法表（L19 รร 讀法、ร 特殊結合）：講義「情境｜讀法｜範例（例字｜[念法]｜意思）」一張表。unit＝小單元名稱（自成一個區塊），沒填＝放在「說明」；
 *  caseHead／readHead＝前兩欄的欄名（沒填＝情境／讀法，**文字**＝紅字，例「原→**念法**」）；cases 一個情境一組，case＝情境說明、reading＝讀法（\n 分行，**文字**＝紅字），
 *  沒有任何 reading＝不顯示讀法欄（L19「ร 已經扮演的角色」）；words＝例字，read＝講義方括號裡的念法，mark＝講義標紅；中文從 vocab 帶；note＝表格下方的補充說明
 *  full＝縮寫的全名（L20 กรุงเทพฯ → กรุงเทพมหานคร），顯示在念法上面，音檔也念全名；沒有 read／full 的例字（例句）會跨過念法欄；symbol＝情境格最上面的大字符號（L20 ฯ、ๆ、์） */
export interface ReadingCaseWord { thai: string; read?: string; mark?: boolean; full?: string }
export interface ReadingCase { case: string; symbol?: string; reading?: string; image?: ExtraImage; boxes?: GroupingCell[][]; words: ReadingCaseWord[] }  // image：情境格裡、說明文字下方的講義框圖（L19-b 的 ทร V (F) → ซ V (F)）；boxes：講義沒有框圖時用網頁畫（L19-a），一個陣列一個框、上下排，cells 同 Grouping 結構圖（label 小字、big 大字，**文字**＝紅字）
export interface ReadingCaseTable { unit?: string; title?: string; caseHead?: string; readHead?: string; cases: ReadingCase[]; note?: string }

/** 梵文母音表（L14）：一個字母一組，readings 一個念法一列（字母那一格自動合併）；sound＝念法（例 รึ），word＝例字（中文從 vocab 帶），split＝講義的分音節念法（例 รึ-ดู），
 *  沒有 word＝講義的「/」；unused＝講義「現今不使用」；mark＝講義淺黃底的格子（常用的念法） */
export interface SanskritReading { sound: string; word?: string; split?: string; unused?: boolean; mark?: boolean }
export interface SanskritVowel { char: string; readings: SanskritReading[] }

/** 母音種類說明卡：focus＝這課要學（紅）、done＝學過（灰）、notes:false＝不顯示下方補充說明 */
export interface Numeral { digit: string; arabic: string; word: string }  // 大寫數字（L18）：digit 泰文數字 ๑、arabic 阿拉伯數字 1、word 念法 หนึ่ง

export interface VowelIntroConfig { focus: ('single' | 'compound' | 'special' | 'sanskrit')[]; done?: ('single' | 'compound' | 'special' | 'sanskrit')[]; notes?: boolean }

/** 講義作業（列印 PDF，排在這課內容後面）：
 *  spell＝拼字表（consonants 一列一個子音，橫欄是這課的母音短音、長音；第一列示範填好）；
 *  toneFill＝聲調填空（pairs：子音＋這課某個母音 id，短音、長音各一列；不加符號那格給好，沒有的聲調打 ✕，規則同中子音）；
 *  toneJudge＝判斷聲調（圈中／高子音、長／短母音，寫聲調符號和念第幾聲；answer 是答案，講義不印）；
 *  split＝拆字（一個音節一列：子音、母音、聲調符號、第幾聲；demo＝示範題，答案直接印出） */
/** join：不換頁，接在上一份作業下面（L3 拼字表＋抄寫單字同一頁） */
export type Worksheet = (
  | { kind: 'spell'; consonants: string[] }
  | { kind: 'toneFill'; pairs: { c: string; vowel: string }[] }
  | { kind: 'toneJudge'; words: { thai: string; zh?: string; answer: { group: 'mid' | 'high'; long: boolean; mark?: string; t: number } }[] }
  | { kind: 'split'; words: { thai: string; zh: string; parts: Syllable[]; demo?: boolean }[] }
  /** 抄寫單字／習字帖：一個字一列，左邊字＋中文，右邊練字格（描 2–3 個，其餘空白）；words 沒填＝這課的單字（L3、L5 老師） */
  | { kind: 'copy'; title?: string; words?: { thai: string; zh?: string }[] }
  /** 子母音與拼讀規則總填空（L9 老師）：到這課為止所有子音、母音一頁，聲調總表（這課補充卡的表）填空一頁 */
  | { kind: 'allRules' }
) & { join?: boolean }

export interface RecapPoint { point: string; items?: string[]; toneTable?: ToneTable }

export interface Lesson {
  id: string; number: number; title: string; summary: string; status: 'draft' | 'ready'  // summary：標題下方的說明，用 \n 分行會列點
  rules: Rule[]; consonants: Consonant[]; vowels: Vowel[]; toneTables: ToneTable[]
  vocab: WordItem[]; practice: PracticeGroup[]; patterns: Pattern[]
  /** 顯示在「母音」區塊最上面（種類說明卡之後）的說明卡 */
  vowelNotes?: Rule[]
  /** 設了母音卡的 id：「單字」清單改放在「母音」區塊裡、這張卡所屬的那一組之後（不再單獨一個區塊） */
  vocabAfterVowel?: string
  /** 有設：「單字」清單改成依尾音分卡（vocab 依 group 排進對應的尾音卡），不再單獨一個區塊 */
  finals?: Final[]
  /** 複習上一課：放在最前面的「複習」分頁（上課一開始先做），格式同補充卡 */
  review?: Extra[]
  /** 「複習」區塊的名稱（例：複習拼讀規則），沒填就叫「複習」 */
  reviewLabel?: string
  /** 母音加尾音的變形表（放在「說明」最上面）；有設就不另開「單字」分頁，例字的中文從 vocab 帶 */
  vowelShifts?: VowelShiftTable[]
  /** 複合子音組合表＋例字拆解（放在「說明」最上面）；有設就不另開「單字」分頁，例字的中文從 vocab 帶 */
  clusters?: ClusterIntroConfig
  /** Grouping 小單元（L15）：每個小單元自成一個區塊；有設就不另開「單字」分頁，例字的中文從 vocab 帶 */
  grouping?: GroupingUnit[]
  /** 情境讀法表（L19）：有 unit 的自成一個區塊，沒 unit 的放「說明」；有設就不另開「單字」分頁，例字的中文從 vocab 帶 */
  readingCases?: ReadingCaseTable[]
  /** 梵文母音表（L14，放在「母音」區塊）；有設就不另開「單字」分頁，例字的中文從 vocab 帶 */
  sanskritVowels?: SanskritVowel[]
  // 大寫數字對照表（L18）：自成「大寫數字」區塊，每 5 個一張表；有填就不另開「單字」分頁
  numerals?: Numeral[]
  /** 「說明」區塊（聲調總覽、聲調表）改排在子音後面、改叫「聲調」（L1：先概念、再子音、最後聲調） */
  tonesAfterConsonants?: boolean
  /** 小結（放在單字、練習之後、補充之前）：一點對一個 summary 的點（point 照抄、開頭綠色勾），items＝底下的細項（**文字**＝重點），toneTable＝直接放一小張聲調表（L1：ก 那一列） */
  recap?: RecapPoint[]
  /** 列印講義的作業（見 Worksheet） */
  worksheets?: Worksheet[]
  /** 開放投影片模式（課程頁出現「▶ 投影片模式」按鈕，見 lesson-slides skill） */
  slides?: boolean
  /** 投影片「複習」只考一部分（L8、L9 老師）。cover：要蓋黑遮罩的類別，其他類別直接顯示；rules：拼讀規則頁只列這些（reading-chart.json 的 id），聲調表直接顯示、說明的填空照樣蓋住；toneTable：換掉規則頁的聲調表（L9 改成 มา）；ask：規則頁最下面的提問，答案在下一頁的說明（L9）。沒設＝全部列、全部蓋 */
  reviewSlide?: { /** 不放自動的複習頁，只放 review 卡（L10） */ off?: boolean; cover?: ('mid' | 'high' | 'lcp' | 'lcs' | 'long' | 'short' | 'compound' | 'special')[]; rules?: string[]; toneTable?: ToneTable; ask?: string }
  /** 列印講義：這些區塊（Tab）不換頁，接在前一個區塊後面（L6：多音節練習接在子音後面） */
  printJoin?: string[]
  /** 作業頁聽寫取前幾個作業字，沒設＝8（L14 講義作業頁 10 個字都要放） */
  homeworkCount?: number
  /** 作業頁「延伸影片挑戰」按鈕的連結（站內路徑，例如 /video/xxx）；沒設就顯示「即將開放」 */
  videoChallenge?: string
  homework: string[]; links: LinkItem[]; memes: Meme[]; extras: Extra[]; diagram?: Diagram; toneIntro?: boolean; vowelIntro?: boolean | VowelIntroConfig; finalsIntro?: boolean | FinalsIntroConfig  // true＝清尾音總表（L10 的 5 音 10 字）
}
