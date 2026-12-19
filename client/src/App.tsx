import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { MotionConfig } from 'motion/react'
import { OnboardingGuide } from './components/OnboardingGuide'
import { SettingsDialog } from './components/SettingsDialog'
import { ConceptsPage } from './pages/ConceptsPage'
import { DefensePage, DefenseSessionPage } from './pages/DefensePage'
import { FeaturesPage } from './pages/FeaturesPage'
import { FeatureTracePage } from './pages/FeatureTracePage'
import { FilesPage } from './pages/FilesPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { MasteryExportPage } from './pages/MasteryExportPage'
import { MasteryPage } from './pages/MasteryPage'
import { OverviewPage } from './pages/OverviewPage'
import { ProjectPage } from './pages/ProjectPage'
import { QuizPage } from './pages/QuizPage'
import { RegisterPage } from './pages/RegisterPage'
import { TaskPage, TasksPage } from './pages/TasksPage'
import { loadSession, useSession } from './session'

export default function App() {
  return (
    // 系统开启"减少动态效果"时，motion 跳过所有位移和缩放动画，内容直接显示
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Gate />
      </BrowserRouter>
    </MotionConfig>
  )
}

// 先弄清"要不要登录、现在是谁"（见 session.ts），再决定显示什么：
//   本机模式：不用登录，直接是下面这些页面；
//   登录模式：没登录时，除了登录页和注册页，去哪儿都会被带到登录页。
function Gate() {
  const { session, failed } = useSession()
  const location = useLocation()
  useEffect(() => {
    loadSession()
  }, [])

  if (!session) return <Splash failed={failed} />
  const signedIn = !session.loginRequired || session.user !== null

  return (
    <>
      <Routes>
        {session.loginRequired && <Route path="/login" element={<LoginPage />} />}
        {session.loginRequired && <Route path="/register" element={<RegisterPage />} />}
        {signedIn ? (
          <>
            <Route path="/" element={<HomePage />} />
            <Route path="/projects/:id" element={<ProjectPage />} />
            <Route path="/projects/:id/overview" element={<OverviewPage />} />
            <Route path="/projects/:id/features" element={<FeaturesPage />} />
            <Route path="/projects/:id/features/:featureId" element={<FeatureTracePage />} />
            <Route path="/projects/:id/files" element={<FilesPage />} />
            <Route path="/projects/:id/files/:fileId" element={<FilesPage />} />
            <Route path="/projects/:id/concepts" element={<ConceptsPage />} />
            <Route path="/projects/:id/quiz" element={<QuizPage />} />
            <Route path="/projects/:id/defense" element={<DefensePage />} />
            <Route path="/projects/:id/defense/:sessionId" element={<DefenseSessionPage />} />
            <Route path="/projects/:id/tasks" element={<TasksPage />} />
            <Route path="/projects/:id/tasks/:taskId" element={<TaskPage />} />
            <Route path="/projects/:id/mastery" element={<MasteryPage />} />
            <Route path="/projects/:id/mastery/export" element={<MasteryExportPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        ) : (
          // 记下原来想去哪一页，登录后回到那里
          <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
        )}
      </Routes>
      {/* 两个全局弹窗：新手引导（第一次打开时自动弹出）和设置（填 API key），从顶栏打开。没登录时不出现 */}
      {signedIn && <OnboardingGuide />}
      {signedIn && <SettingsDialog />}
    </>
  )
}

// 还不知道登录状态时显示的一屏；问不到后端时给一个重试按钮
function Splash({ failed }: { failed: boolean }) {
  if (!failed) {
    return (
      <p role="status" className="p-8 text-center text-sm text-muted">
        正在打开…
      </p>
    )
  }
  return (
    <div role="alert" className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-2xl text-ink">连不上后端</h1>
      <p className="mt-3 text-sm text-muted">
        如果是在自己电脑上运行，请确认 server 已经启动（见 README 的“启动”一节）；如果是在网站上，请检查网络，过一会儿再试。
      </p>
      <button
        type="button"
        onClick={loadSession}
        className="mt-5 rounded-full bg-ink px-6 py-2.5 text-sm font-semibold text-paper"
      >
        重试
      </button>
    </div>
  )
}
