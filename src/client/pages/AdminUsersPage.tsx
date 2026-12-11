import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, RefreshCw, Power } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth, usePermissions } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { USER_KIND_LABELS, formatDateTimeFr } from '../labels.ts';
import type { UserKind } from '../types.ts';

export function AdminUsersPage() {
  const { user } = useAuth();
  const perms = usePermissions();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [createRole, setCreateRole] = useState<'SUBCONTRACTOR' | 'TEACHER'>(
    'SUBCONTRACTOR',
  );
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [login, setLogin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [jobTitle, setJobTitle] = useState('');

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  const staffQuery = useQuery({
    queryKey: ['entity-staff', user?.entityId],
    queryFn: () => api.listEntityStaff(user!.entityId!),
    enabled: Boolean(user?.entityId),
  });

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['entity-staff', user?.entityId] });
  }

  const createMut = useMutation({
    mutationFn: () => {
      if (createRole === 'TEACHER') {
        return api.createTeacher(user!.entityId!, {
          login,
          displayName,
          password,
        });
      }
      return api.createSubcontractor(user!.entityId!, {
        login,
        displayName,
        password,
        jobTitle,
      });
    },
    onSuccess: () => {
      notify('Compte créé avec succès.', 'success');
      setShowCreateModal(false);
      setLogin('');
      setDisplayName('');
      setPassword('');
      setJobTitle('');
      refresh();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const toggleActiveMut = useMutation({
    mutationFn: (p: { id: string; isActive: boolean }) =>
      api.updateUserAccount(p.id, { isActive: p.isActive }),
    onSuccess: () => {
      notify('Statut du compte mis à jour.', 'success');
      refresh();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const resetPwdMut = useMutation({
    mutationFn: () =>
      api.updateUserAccount(resetTargetId!, { resetPassword: resetPwd }),
    onSuccess: () => {
      notify('Mot de passe réinitialisé.', 'success');
      setResetTargetId(null);
      setResetPwd('');
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const staff = staffQuery.data?.users ?? [];

  return (
    <AppShell title="Gestion des comptes du service">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Membres de : {user?.entityName}
            </h2>
            <p className="text-sm text-slate-600">
              Créez et gérez les comptes sous-traitants
              {perms.canManageTeachers ? ' et les enseignants du département' : ''}.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {perms.canManageSubcontractors && (
              <button
                type="button"
                onClick={() => {
                  setCreateRole('SUBCONTRACTOR');
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                <span>Nouveau sous-traitant</span>
              </button>
            )}
            {perms.canManageTeachers && (
              <button
                type="button"
                onClick={() => {
                  setCreateRole('TEACHER');
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-100 whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                <span>Nouvel enseignant</span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          {staffQuery.isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Nom complet</th>
                    <th className="py-2.5 px-4">Identifiant</th>
                    <th className="py-2.5 px-4">Rôle</th>
                    <th className="py-2.5 px-4">Fonction</th>
                    <th className="py-2.5 px-4">État</th>
                    <th className="py-2.5 px-4">Dernière connexion</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staff.map((m) => {
                    const isManaged =
                      m.kind === 'SUBCONTRACTOR' ||
                      (m.kind === 'TEACHER' && perms.canManageTeachers);
                    return (
                      <tr key={m.id}>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {m.displayName}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          {m.login}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {USER_KIND_LABELS[m.kind as UserKind] ?? m.kind}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {m.jobTitle ?? '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-medium ${
                              m.isActive ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {m.isActive ? 'Actif' : 'Désactivé'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">
                          {formatDateTimeFr(m.lastLoginAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isManaged ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setResetTargetId(m.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>Mot de passe</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleActiveMut.mutate({
                                    id: m.id,
                                    isActive: !m.isActive,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                              >
                                <Power className="h-3 w-3" />
                                <span>{m.isActive ? 'Désactiver' : 'Activer'}</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {createRole === 'TEACHER'
                ? 'Créer un compte enseignant'
                : 'Créer un compte sous-traitant'}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Nom complet
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Identifiant de connexion
                </label>
                <input
                  type="text"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              {createRole === 'SUBCONTRACTOR' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Fonction / poste
                  </label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="ex. Gestionnaire pédagogique"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Mot de passe initial (min. 8 caractères)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  createMut.isPending ||
                  login.trim().length < 3 ||
                  displayName.trim().length < 2 ||
                  password.length < 8
                }
                onClick={() => createMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Créer le compte
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Réinitialiser le mot de passe
            </h2>
            <input
              type="password"
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="Nouveau mot de passe (min. 8 caractères)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTargetId(null)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={resetPwdMut.isPending || resetPwd.length < 8}
                onClick={() => resetPwdMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
