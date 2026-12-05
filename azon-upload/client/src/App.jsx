import React from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LangProvider } from './context/LangContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ErrorBoundary } from './components/UiShared.jsx';
import AppShell from './components/AppShell.jsx';
import AuthPage from './pages/AuthPage.jsx';
import MainMenuPage from './pages/MainMenuPage.jsx';
import DungeonsListPage from './pages/DungeonsListPage.jsx';
import CreateDungeonPage from './pages/CreateDungeonPage.jsx';
import DungeonEditorPage from './pages/DungeonEditorPage.jsx';
import QuizzesListPage from './pages/QuizzesListPage.jsx';
import QuizEditorPage from './pages/QuizEditorPage.jsx';
import SharedProjectsPage from './pages/SharedProjectsPage.jsx';
import InviteAcceptPage from './pages/InviteAcceptPage.jsx';
import JoinGamePage from './pages/JoinGamePage.jsx';
import HostGamePage from './pages/HostGamePage.jsx';
import PlayGamePage from './pages/PlayGamePage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

function ProtectedShell({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="arcane-panel" style={{ padding: '22px 34px' }}>AZONS...</div></div>;
  if (!user) return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  return <AppShell>{children}</AppShell>;
}

function OptionalShell({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="arcane-panel" style={{ padding: '22px 34px' }}>AZONS...</div></div>;
  return user ? <AppShell>{children}</AppShell> : <div style={{ padding: 14 }}>{children}</div>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <LangProvider>
        <ToastProvider>
          <AuthProvider>
            <HashRouter>
              <Routes>
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/join" element={<OptionalShell><JoinGamePage /></OptionalShell>} />
                <Route path="/play/:pin" element={<OptionalShell><PlayGamePage /></OptionalShell>} />
                <Route path="/invite/:token" element={<OptionalShell><InviteAcceptPage /></OptionalShell>} />
                <Route path="/" element={<ProtectedShell><MainMenuPage /></ProtectedShell>} />
                <Route path="/dungeons" element={<ProtectedShell><DungeonsListPage /></ProtectedShell>} />
                <Route path="/dungeons/new" element={<ProtectedShell><CreateDungeonPage /></ProtectedShell>} />
                <Route path="/dungeons/:id" element={<ProtectedShell><DungeonEditorPage /></ProtectedShell>} />
                <Route path="/quizzes" element={<ProtectedShell><QuizzesListPage /></ProtectedShell>} />
                <Route path="/quizzes/:id" element={<ProtectedShell><QuizEditorPage /></ProtectedShell>} />
                <Route path="/shared" element={<ProtectedShell><SharedProjectsPage /></ProtectedShell>} />
                <Route path="/host/:pin" element={<ProtectedShell><HostGamePage /></ProtectedShell>} />
                <Route path="/profile" element={<ProtectedShell><ProfilePage /></ProtectedShell>} />
                <Route path="/settings" element={<ProtectedShell><SettingsPage /></ProtectedShell>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </HashRouter>
          </AuthProvider>
        </ToastProvider>
      </LangProvider>
    </ErrorBoundary>
  );
}
