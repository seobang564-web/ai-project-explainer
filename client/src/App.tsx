import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { MotionConfig } from 'motion/react'
import { AuthProvider, RequireAuth } from './auth'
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

export default function App() {
  return (
    // 系统开启"减少动态效果"时，motion 跳过所有位移和缩放动画，内容直接显示
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/"
              element={
                <RequireAuth>
                  <HomePage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id"
              element={
                <RequireAuth>
                  <ProjectPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/overview"
              element={
                <RequireAuth>
                  <OverviewPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/features"
              element={
                <RequireAuth>
                  <FeaturesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/features/:featureId"
              element={
                <RequireAuth>
                  <FeatureTracePage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/files"
              element={
                <RequireAuth>
                  <FilesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/files/:fileId"
              element={
                <RequireAuth>
                  <FilesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/concepts"
              element={
                <RequireAuth>
                  <ConceptsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/quiz"
              element={
                <RequireAuth>
                  <QuizPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/defense"
              element={
                <RequireAuth>
                  <DefensePage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/defense/:sessionId"
              element={
                <RequireAuth>
                  <DefenseSessionPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/tasks"
              element={
                <RequireAuth>
                  <TasksPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/tasks/:taskId"
              element={
                <RequireAuth>
                  <TaskPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/mastery"
              element={
                <RequireAuth>
                  <MasteryPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:id/mastery/export"
              element={
                <RequireAuth>
                  <MasteryExportPage />
                </RequireAuth>
              }
            />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  )
}
