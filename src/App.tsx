import React from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth, usePermissions } from './client/auth/AuthContext.tsx';
import { ToastProvider } from './client/components/ToastContext.tsx';
import { LoginPage } from './client/pages/LoginPage.tsx';
import { DashboardPage } from './client/pages/DashboardPage.tsx';
import { NewRequestPage } from './client/pages/NewRequestPage.tsx';
import { RequestsListPage } from './client/pages/RequestsListPage.tsx';
import { RequestDetailPage } from './client/pages/RequestDetailPage.tsx';
import { TransfersPage } from './client/pages/TransfersPage.tsx';
import { VerificationsPage } from './client/pages/VerificationsPage.tsx';
import { MessagingPage } from './client/pages/MessagingPage.tsx';
import { NotificationsPage } from './client/pages/NotificationsPage.tsx';
import { AdminUsersPage } from './client/pages/AdminUsersPage.tsx';
import { AdminConfigPage } from './client/pages/AdminConfigPage.tsx';
import { RegistryImportPage } from './client/pages/RegistryImportPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Chargement de votre session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/connexion" replace />;
  }
  return <>{children}</>;
}

function RequireCondition({
  allowed,
  children,
}: {
  allowed: boolean;
  children: React.ReactNode;
}) {
  if (!allowed) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();
  const perms = usePermissions();

  return (
    <Routes>
      <Route
        path="/connexion"
        element={user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/nouvelle-requete"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canCreateRequest}>
              <NewRequestPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/requetes"
        element={
          <RequireAuth>
            <RequestsListPage />
          </RequireAuth>
        }
      />
      <Route
        path="/requetes/:id"
        element={
          <RequireAuth>
            <RequestDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/transferts"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canViewTransfers}>
              <TransfersPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/verifications"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canViewVerifications}>
              <VerificationsPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/messagerie"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canUseMessaging}>
              <MessagingPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/notifications"
        element={
          <RequireAuth>
            <NotificationsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/equipe"
        element={
          <RequireAuth>
            <RequireCondition
              allowed={perms.canManageSubcontractors || perms.canManageTeachers}
            >
              <AdminUsersPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/configuration"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canEditRoutingConfig}>
              <AdminConfigPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route
        path="/registre-etudiants"
        element={
          <RequireAuth>
            <RequireCondition allowed={perms.canImportRegistry}>
              <RegistryImportPage />
            </RequireCondition>
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
