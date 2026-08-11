import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute.jsx';
import { Shell } from './components/Shell.jsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx';
import { UsersPage } from './pages/UsersPage.jsx';
import {
  AuditPage,
  DashboardPage,
  DocumentsPage,
  NoAccessPage,
  NotFoundPage,
  ProfilePage,
} from './pages/index.jsx';

/**
 * Route guards mirror the server's permission names so the two never drift.
 * They are a UX layer only: the API re-checks every one of them.
 */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<ProtectedRoute />}>
              <Route element={<Shell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/no-access" element={<NoAccessPage />} />

                <Route element={<ProtectedRoute permission="user:read:any" />}>
                  <Route path="/users" element={<UsersPage />} />
                </Route>

                <Route element={<ProtectedRoute permission="audit:read" />}>
                  <Route path="/audit" element={<AuditPage />} />
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
