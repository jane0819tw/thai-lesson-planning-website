import { Link, Route, Routes, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import Home from './components/Home'
import ReadingIndex from './components/ReadingIndex'
import LessonPage from './components/LessonPage'
import StudentLink from './reservation/StudentLink'
import AdminLink from './reservation/AdminLink'
import { getSession } from './reservation/session'
import BookingPage from './reservation/BookingPage'
import AdminPage from './reservation/AdminPage'
import VideoChallengePage from './components/VideoChallengePage'
import SubtitlePracticePage from './components/SubtitlePracticePage'
import HomeworkPage from './components/HomeworkPage'
import PresentPage from './components/PresentPage'
import HandoutPage from './components/HandoutPage'
import ChartPage from './components/ChartPage'
import KeyboardPage from './components/KeyboardPage'
import StrokeEditor from './components/StrokeEditor'
import DictationReview from './components/DictationReview'
import VideoIndex from './components/VideoIndex'
import WordbankPage from './components/WordbankPage'
import VideoPage from './components/VideoPage'
import SongPage, { SongIndex } from './components/SongPage'
import { SongPresent, VideoPresent } from './components/StudyPresent'
import { NewsHandout, NewsIndex, NewsPage, NewsPresent } from './news/NewsPages'
import { ReadHandout, ReadIndex, ReadPage, ReadPresent } from './newsreading/ReadPages'
import PostMemesIndex from './postmemes/PostMemesIndex'
import { ConvHandout, ConvIndex, ConvLessonPage, ConvPresent } from './conversation/ConvPages'

export default function App() {
  const loc = useLocation() // 換頁時重置錯誤保護
  return (
    <>
      <header className="top">
        <Link to={(st => st ? `/book?t=${encodeURIComponent(st.token)}` : '/')(getSession())} className="brand"><span className="th">ก</span> 泰語學習</Link>
        <span className="topright">
          <AdminLink />
          <StudentLink />
        </span>
      </header>
      <main className="wrap">
        <ErrorBoundary key={loc.pathname + loc.search}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/reading" element={<ReadingIndex />} />
          <Route path="/reading/chart" element={<ChartPage />} />
          <Route path="/reading/keyboard" element={<KeyboardPage />} />
          <Route path="/reading/stroke-editor" element={<StrokeEditor />} />
          <Route path="/reading/dictation-review" element={<DictationReview />} />
          <Route path="/reading/lesson/:id" element={<LessonPage />} />
          <Route path="/reading/lesson/:id/present" element={<PresentPage />} />
          <Route path="/reading/handout/:unit" element={<HandoutPage />} />
          <Route path="/reading/lesson/:id/homework" element={<HomeworkPage />} />
          <Route path="/reading/lesson/:id/video" element={<VideoChallengePage />} />
          <Route path="/reading/lesson/:id/subtitle" element={<SubtitlePracticePage />} />
          <Route path="/reading/review/:unit" element={<HomeworkPage />} />
          <Route path="/conversation" element={<ConvIndex />} />
          <Route path="/conversation/:level/lesson/:n" element={<ConvLessonPage />} />
          <Route path="/conversation/:level/lesson/:n/present" element={<ConvPresent />} />
          <Route path="/conversation/:level/handout/:unit" element={<ConvHandout />} />
          <Route path="/book" element={<BookingPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/video" element={<VideoIndex />} />
          <Route path="/video/words" element={<WordbankPage />} />
          <Route path="/video/:id" element={<VideoPage />} />
          <Route path="/video/:id/present" element={<VideoPresent />} />
          <Route path="/song" element={<SongIndex />} />
          <Route path="/song/:id" element={<SongPage />} />
          <Route path="/song/:id/present" element={<SongPresent />} />
          <Route path="/news" element={<NewsIndex />} />
          <Route path="/news/:id" element={<NewsPage />} />
          <Route path="/news/:id/present" element={<NewsPresent />} />
          <Route path="/news/:id/handout" element={<NewsHandout />} />
          <Route path="/news-reading" element={<ReadIndex />} />
          <Route path="/news-reading/:id" element={<ReadPage />} />
          <Route path="/news-reading/:id/present" element={<ReadPresent />} />
          <Route path="/news-reading/:id/handout" element={<ReadHandout />} />
          <Route path="/post-memes" element={<PostMemesIndex />} />
          <Route path="*" element={<p>找不到頁面。<Link to="/">回首頁</Link></p>} />
        </Routes>
        </ErrorBoundary>
      </main>
      <footer className="foot">開發中　<span title="建置時間">v {__BUILD__}</span></footer>
    </>
  )
}
