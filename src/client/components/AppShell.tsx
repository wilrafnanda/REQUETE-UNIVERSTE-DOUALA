import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  LayoutDashboard,
  FilePlus2,
  Inbox,
  ArrowRightLeft,
  ClipboardCheck,
  MessageSquare,
  Users,
  Sliders,
  Database,
  LogOut,
  KeyRound,
  Menu,
  X,
  GraduationCap,
} from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth, usePermissions } from '../auth/AuthContext.tsx';
import { USER_KIND_LABELS } from '../labels.ts';
import { useToast } from './ToastContext.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  visible: boolean;
}

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const perms = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Poll notifications every 20 seconds (structured to swap easily to SSE)
  const notifQuery = useQuery({
    queryKey: ['notifications-badge'],
    queryFn: () => api.listNotifications(1, 5),
    refetchInterval: 20_000,
    enabled: Boolean(user),
  });

  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  const navItems: NavItem[] = [
    {
      to: '/',
      label: 'Tableau de bord',
      icon: LayoutDashboard,
      visible: true,
    },
    {
      to: '/nouvelle-requete',
      label: 'Nouvelle requête',
      icon: FilePlus2,
      visible: perms.canCreateRequest,
    },
    {
      to: '/requetes',
      label: perms.isStudent
        ? 'Mes requêtes'
        : perms.isTeacher
          ? 'Mes dossiers R3'
          : 'File du service',
      icon: Inbox,
      visible: true,
    },
    {
      to: '/transferts',
      label: 'Transferts',
      icon: ArrowRightLeft,
      visible: perms.canViewTransfers,
    },
    {
      to: '/verifications',
      label: 'Vérifications',
      icon: ClipboardCheck,
      visible: perms.canViewVerifications,
    },
    {
      to: '/messagerie',
      label: 'Messagerie interne',
      icon: MessageSquare,
      visible: perms.canUseMessaging,
    },
    {
      to: '/notifications',
      label: 'Notifications',
      icon: Bell,
      visible: true,
    },
    {
      to: '/equipe',
      label: 'Gestion des comptes',
      icon: Users,
      visible: perms.canManageSubcontractors || perms.canManageTeachers,
    },
    {
      to: '/configuration',
      label: 'Routage & validation',
      icon: Sliders,
      visible: perms.canEditRoutingConfig,
    },
    {
      to: '/registre-etudiants',
      label: 'Registre étudiants',
      icon: Database,
      visible: perms.canImportRegistry,
    },
  ].filter((item) => item.visible);

  async function handleLogout() {
    await logout();
    navigate('/connexion');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPwd(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      notify('Mot de passe modifié avec succès.', 'success');
      setPwdModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Impossible de modifier le mot de passe.';
      notify(msg, 'error');
    } finally {
      setSavingPwd(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-16 items-center gap-2.5 px-5 border-b border-slate-200">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-700 text-white shrink-0">
          <GraduationCap className="h-4 w-4" aria-hidden="true" />
        </div>
        <span className="font-display text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap truncate">
          Guichet Académique
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Navigation principale">
        {navItems.map((item) => {
          const active =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(item.to);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-indigo-50 text-indigo-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-700' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
              {item.to === '/notifications' && unreadCount > 0 && (
                <span className="ml-auto font-mono text-xs font-semibold tabular-nums text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">
                  {unreadCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 text-xs text-slate-500 space-y-0.5">
        <p className="font-medium text-slate-800 truncate">{user?.displayName}</p>
        <p className="truncate">
          {user ? USER_KIND_LABELS[user.kind] : ''}
        </p>
        {user?.entityName && (
          <p className="text-slate-500 truncate">{user.entityName}</p>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-full h-full">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-md text-slate-500 hover:text-slate-900"
              aria-label="Fermer le menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/notifications"
              className="relative inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
              aria-label={`Notifications (${unreadCount} non lues)`}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="ml-1.5 font-mono text-xs font-semibold tabular-nums text-indigo-700">
                  {unreadCount}
                </span>
              )}
            </Link>

            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <span className="max-w-[140px] truncate">{user?.login}</span>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-md z-30">
                  <div className="px-3 py-2 border-b border-slate-100">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {user?.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {user?.entityName ?? 'Université'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setPwdModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <KeyRound className="h-4 w-4 text-slate-400" />
                    <span>Changer le mot de passe</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4 text-rose-500" />
                    <span>Se déconnecter</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Change Password Modal */}
      {pwdModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-lg">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Modifier votre mot de passe
            </h2>
            <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="currentPwd"
                  className="block text-sm font-medium text-slate-700"
                >
                  Mot de passe actuel
                </label>
                <input
                  id="currentPwd"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="newPwd"
                  className="block text-sm font-medium text-slate-700"
                >
                  Nouveau mot de passe (min. 8 caractères)
                </label>
                <input
                  id="newPwd"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwdModalOpen(false)}
                  className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
                >
                  {savingPwd ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
