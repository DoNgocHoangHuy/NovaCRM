import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/useAuth'
import { ErrorBoundary } from './components/ErrorBoundary'
import Layout from './components/Layout'
import { Loading } from './components/ui'
import Login, { ForgotPasswordPage, ResetPasswordPage } from './pages/Login'
import { ForbiddenPage, NotFoundPage } from './pages/StatusPages'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Customers = lazy(() => import('./pages/Customers'))
const Pipeline = lazy(() => import('./pages/Pipeline'))
const Quotes = lazy(() => import('./pages/Quotes'))
const Contracts = lazy(() => import('./pages/Contracts'))
const Activities = lazy(() => import('./pages/Activities'))
const Products = lazy(() => import('./pages/Products'))
const Kpi = lazy(() => import('./pages/Kpi'))
const Reports = lazy(() => import('./pages/Reports'))
const Employees = lazy(() => import('./pages/Employees'))
const AuditLogs = lazy(() => import('./pages/AuditLogs'))
const RecycleBin = lazy(() => import('./pages/RecycleBin'))

export default function App() {
  const { user, initializing, isManager } = useAuth()

  if (initializing) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <Loading />
      </div>
    )
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="customers" element={<Customers />} />
            <Route path="pipeline" element={<Pipeline />} />
            <Route path="quotes" element={<Quotes />} />
            <Route path="contracts" element={<Contracts />} />
            <Route path="activities" element={<Activities />} />
            <Route path="products" element={<Products />} />
            <Route path="kpi" element={<Kpi />} />
            <Route path="reports" element={<Reports />} />
            <Route path="employees" element={<Employees />} />
            <Route path="audit-logs" element={isManager ? <AuditLogs /> : <ForbiddenPage />} />
            <Route path="recycle-bin" element={isManager ? <RecycleBin /> : <ForbiddenPage />} />
            <Route path="403" element={<ForbiddenPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}
