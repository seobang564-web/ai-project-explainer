import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { MotionConfig } from 'motion/react'
import { OnboardingGuide } from './components/OnboardingGuide'
import { SettingsDialog } from './components/SettingsDialog'
import { ConceptsPage } from './pages/ConceptsPage'
import { DefensePage, DefenseSessionPage } from './pages/DefensePage'
import { FeaturesPage } from './pages/FeaturesPage'
import { FeatureTracePage } from './pages/FeatureTracePage'
import { FilesPage } from './pages/FilesPage'
import { HomePage } from './pages/HomePage'
import { MasteryExportPage } from './pages/MasteryExportPage'
import { MasteryPage } from './pages/MasteryPage'
import { OverviewPage } from './pages/OverviewPage'
import { ProjectPage } from './pages/ProjectPage'
import { QuizPage } from './pages/QuizPage'
import { TaskPage, TasksPage } from './pages/TasksPage'

export default function App() {
  return (
    // 系统开启"减少动态效果"时，motion 跳过所有位移和缩放动画，内容直接显示
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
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
        </Routes>
        {/* 两个全局弹窗：新手引导（第一次打开时自动弹出）和设置（填 API key），从顶栏打开 */}
        <OnboardingGuide />
        <SettingsDialog />
      </BrowserRouter>
    </MotionConfig>
  )
}
