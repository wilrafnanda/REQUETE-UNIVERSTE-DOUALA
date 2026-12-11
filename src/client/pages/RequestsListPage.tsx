import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FilePlus2, Search, Hand } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { usePermissions } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { STATUS_LABELS, formatDateFr } from '../labels.ts';
import type { RequestStatus } from '../types.ts';

export function RequestsListPage() {
  const perms = usePermissions();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState('');
  const [typeCode, setTypeCode] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const listQuery = useQuery({
    queryKey: ['requests', { status, typeCode, assigneeFilter, search, page }],
    queryFn: () =>
      api.listRequests({
        status,
        typeCode,
        assigneeId: assigneeFilter,
        search,
        page,
        pageSize: 15,
      }),
  });

  const takeMutation = useMutation({
    mutationFn: (id: string) => api.takeRequest(id),
    onSuccess: () => {
      notify('Requête prise en charge avec succès.', 'success');
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
    },
    onError: (err) => {
      notify(
        err instanceof ApiClientError
          ? err.message
          : 'Impossible de prendre en charge cette requête.',
        'error',
      );
    },
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <AppShell
      title={
        perms.isStudent
          ? 'Mes requêtes'
          : perms.isTeacher
            ? 'Mes dossiers R3'
            : 'File du service'
      }
    >
      <div className="space-y-6">
        {/* Filters Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Référence ou objet..."
                aria-label="Rechercher une requête"
                className="w-full rounded-md border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filtrer par statut"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
            >
              <option value="">Tous les statuts</option>
              {(Object.keys(STATUS_LABELS) as RequestStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            <select
              value={typeCode}
              onChange={(e) => {
                setTypeCode(e.target.value);
                setPage(1);
              }}
              aria-label="Filtrer par type"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
            >
              <option value="">Tous les types</option>
              {['R1', 'R2', 'R3', 'R4', 'R5', 'R6'].map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>

            {!perms.isStudent && !perms.isTeacher && (
              <select
                value={assigneeFilter}
                onChange={(e) => {
                  setAssigneeFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filtrer par assignation"
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Toutes les assignations</option>
                <option value="unassigned">Non assignées</option>
                <option value="me">Assignées à moi</option>
              </select>
            )}
          </div>

          {perms.canCreateRequest && (
            <Link
              to="/nouvelle-requete"
              className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Nouvelle requête</span>
            </Link>
          )}
        </div>

        {/* Table */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          {listQuery.isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                Aucune requête ne correspond à vos critères.
              </p>
              <p className="text-xs text-slate-500">
                Modifiez les filtres ou créez une nouvelle demande.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Référence</th>
                    <th className="py-2.5 px-4">Type & Objet</th>
                    {!perms.isStudent && <th className="py-2.5 px-4">Étudiant</th>}
                    <th className="py-2.5 px-4">Service / Agent</th>
                    <th className="py-2.5 px-4">Statut</th>
                    <th className="py-2.5 px-4 text-right">Date</th>
                    {!perms.isStudent && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {items.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-medium tabular-nums text-indigo-700 whitespace-nowrap">
                        <Link to={`/requetes/${req.id}`} className="hover:underline">
                          {req.reference}
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        <Link
                          to={`/requetes/${req.id}`}
                          className="font-medium text-slate-900 hover:text-indigo-700 line-clamp-1"
                        >
                          {req.subject}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {req.typeCode} · {req.typeLabelFr}
                        </p>
                      </td>
                      {!perms.isStudent && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="text-slate-900">{req.studentName}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {req.studentLogin}
                          </p>
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-700">{req.currentEntityName}</p>
                        <p className="text-xs text-slate-500">
                          {req.assigneeName ? `Agent : ${req.assigneeName}` : 'Non assignée'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateFr(req.createdAt)}
                      </td>
                      {!perms.isStudent && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {req.status === 'ROUTED' && !req.assigneeId && !perms.isTeacher ? (
                            <button
                              type="button"
                              disabled={takeMutation.isPending}
                              onClick={() => takeMutation.mutate(req.id)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                            >
                              <Hand className="h-3.5 w-3.5" />
                              <span>Prendre en charge</span>
                            </button>
                          ) : (
                            <Link
                              to={`/requetes/${req.id}`}
                              className="text-xs font-medium text-indigo-700 hover:underline"
                            >
                              Ouvrir
                            </Link>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {total > 15 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
              <span className="tabular-nums">
                Page {page} sur {totalPages} ({total} requêtes)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
