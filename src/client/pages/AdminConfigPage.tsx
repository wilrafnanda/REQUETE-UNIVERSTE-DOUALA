import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiClientError } from '../api.ts';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';

export function AdminConfigPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const typesQuery = useQuery({
    queryKey: ['request-types'],
    queryFn: () => api.getRequestTypes(),
  });

  const entitiesQuery = useQuery({
    queryKey: ['entities'],
    queryFn: () => api.getEntities(),
  });

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.getSettings(),
  });

  const updateTypeMut = useMutation({
    mutationFn: (p: {
      id: string;
      requiresValidation?: boolean;
      targetKind?: 'DEPARTMENT_OF_STUDENT' | 'ENTITY';
      targetEntityId?: string | null;
    }) => api.updateRequestType(p.id, p),
    onSuccess: () => {
      notify('Configuration du type mise à jour immédiatement.', 'success');
      queryClient.invalidateQueries({ queryKey: ['request-types'] });
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const updateSettingsMut = useMutation({
    mutationFn: (updates: {
      ENABLE_REJECTION?: boolean;
      ENABLE_STUDENT_COMPLEMENT?: boolean;
    }) => api.updateSettings(updates),
    onSuccess: () => {
      notify('Paramètres fonctionnels enregistrés.', 'success');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const types = typesQuery.data?.requestTypes ?? [];
  const entities = entitiesQuery.data?.entities ?? [];
  const settings = settingsQuery.data?.settings;

  return (
    <AppShell title="Configuration du routage et des validations">
      <div className="space-y-8">
        {/* Request Types Table */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Règles de routage et validation par type de requête
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Toute modification prend effet immédiatement pour les nouvelles requêtes soumises.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Libellé</th>
                  <th className="py-2.5 px-4">Mode de routage</th>
                  <th className="py-2.5 px-4">Service cible</th>
                  <th className="py-2.5 px-4">Validation Administration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {types.map((t) => (
                  <tr key={t.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-indigo-700">
                      {t.code}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {t.labelFr}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={t.targetKind}
                        onChange={(e) => {
                          const targetKind = e.target.value as
                            | 'DEPARTMENT_OF_STUDENT'
                            | 'ENTITY';
                          updateTypeMut.mutate({
                            id: t.id,
                            targetKind,
                            targetEntityId:
                              targetKind === 'ENTITY'
                                ? t.targetEntityId ?? entities[0]?.id ?? null
                                : null,
                          });
                        }}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="DEPARTMENT_OF_STUDENT">
                          Département de l’étudiant
                        </option>
                        <option value="ENTITY">Entité fixe désignée</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      {t.targetKind === 'DEPARTMENT_OF_STUDENT' ? (
                        <span className="text-xs text-slate-500">
                          Dynamique (département étudiant)
                        </span>
                      ) : (
                        <select
                          value={t.targetEntityId ?? ''}
                          onChange={(e) =>
                            updateTypeMut.mutate({
                              id: t.id,
                              targetEntityId: e.target.value,
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        >
                          {entities.map((ent) => (
                            <option key={ent.id} value={ent.id}>
                              {ent.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={t.requiresValidation}
                          onChange={(e) =>
                            updateTypeMut.mutate({
                              id: t.id,
                              requiresValidation: e.target.checked,
                            })
                          }
                        />
                        <span>
                          {t.requiresValidation ? 'Requise' : 'Non requise'}
                        </span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Feature Flags */}
        {settings && (
          <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Options du cycle de vie des requêtes
            </h2>
            <div className="space-y-3 text-sm">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={settings.ENABLE_REJECTION}
                  onChange={(e) =>
                    updateSettingsMut.mutate({
                      ENABLE_REJECTION: e.target.checked,
                    })
                  }
                />
                <div>
                  <p className="font-medium text-slate-900">
                    Autoriser le rejet des requêtes (ENABLE_REJECTION)
                  </p>
                  <p className="text-xs text-slate-500">
                    Permet aux agents de clore une requête en statut Rejetée avec un motif obligatoire.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={settings.ENABLE_STUDENT_COMPLEMENT}
                  onChange={(e) =>
                    updateSettingsMut.mutate({
                      ENABLE_STUDENT_COMPLEMENT: e.target.checked,
                    })
                  }
                />
                <div>
                  <p className="font-medium text-slate-900">
                    Demandes de complément étudiant (ENABLE_STUDENT_COMPLEMENT)
                  </p>
                  <p className="text-xs text-slate-500">
                    Active le statut Complément attendu et le fil limité de réponse de l’étudiant.
                  </p>
                </div>
              </label>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
