import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, ArrowRight, AlertTriangle } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth, usePermissions } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { STATUS_LABELS, formatDateFr } from '../labels.ts';
import type { RequestStatus } from '../types.ts';

export function DashboardPage() {
  const { user } = useAuth();
  const perms = usePermissions();

  const statsQuery = useQuery({
    queryKey: ['stats-overview'],
    queryFn: () => api.getStatsOverview(),
  });

  const recentQuery = useQuery({
    queryKey: ['requests-recent'],
    queryFn: () => api.listRequests({ page: 1, pageSize: 6 }),
  });

  const stats = statsQuery.data?.stats;
  const recent = recentQuery.data?.items ?? [];

  return (
    <AppShell title="Tableau de bord">
      <div className="space-y-8">
        {/* Welcome / Primary Action Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900">
              Bonjour, {user?.displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {perms.isStudent && user?.studentInfo
                ? `Matricule ${user.studentInfo.matricule} · ${user.studentInfo.departmentName} · ${user.studentInfo.programName}`
                : user?.entityName
                  ? `Service : ${user.entityName}`
                  : 'Espace de gestion académique'}
            </p>
          </div>

          {perms.canCreateRequest ? (
            <Link
              to="/nouvelle-requete"
              className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Nouvelle requête</span>
            </Link>
          ) : (
            <Link
              to="/requetes"
              className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap shrink-0"
            >
              <span>
                {perms.isTeacher ? 'Voir mes dossiers R3' : 'Ouvrir la file du service'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* KPI Grid */}
        {statsQuery.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 rounded-lg border border-slate-200 bg-white p-5 animate-pulse"
              />
            ))}
          </div>
        ) : perms.isStudent ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total de mes requêtes</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {stats?.totalRequests ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">En cours / transmises</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-indigo-700">
                {(stats?.byStatus['ROUTED'] ?? 0) +
                  (stats?.byStatus['IN_PROGRESS'] ?? 0) +
                  (stats?.byStatus['PENDING_TRANSFER'] ?? 0) +
                  (stats?.byStatus['IN_VALIDATION'] ?? 0)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Compléments attendus</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
                {stats?.byStatus['WAITING_STUDENT'] ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Traitées et clôturées</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                {(stats?.byStatus['PROCESSED'] ?? 0) + (stats?.byStatus['CLOSED'] ?? 0)}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Requêtes du périmètre</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {stats?.totalRequests ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Assignées à moi (actives)</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-indigo-700">
                {stats?.assignedToMe ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Transferts à accepter</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
                {stats?.pendingTransfersIncoming ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Vérifications en retard</p>
              <p
                className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                  (stats?.overdueVerifications ?? 0) > 0
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {stats?.overdueVerifications ?? 0}
              </p>
            </div>
          </div>
        )}

        {/* Overdue Alert Banner for Staff/Teachers */}
        {!perms.isStudent && (stats?.overdueVerifications ?? 0) > 0 && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0" />
              <span>
                {stats?.overdueVerifications} demande(s) de vérification enseignant ont
                dépassé leur date d’échéance.
              </span>
            </div>
            <Link
              to="/verifications"
              className="font-medium text-rose-800 underline hover:text-rose-950 whitespace-nowrap"
            >
              Consulter
            </Link>
          </div>
        )}

        {/* Status Breakdown for Staff */}
        {!perms.isStudent && stats && Object.keys(stats.byStatus).length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Répartition par statut
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                Délai moyen de clôture : {stats.avgProcessingHours} h
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {(Object.entries(stats.byStatus) as Array<[RequestStatus, number]>).map(
                ([st, count]) => (
                  <div
                    key={st}
                    className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <span className="text-xs text-slate-700 truncate pr-2">
                      {STATUS_LABELS[st] ?? st}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {count}
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {/* Recent Requests Table */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {perms.isStudent ? 'Mes dernières requêtes' : 'Requêtes récentes'}
            </h3>
            <Link
              to="/requetes"
              className="text-sm font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap"
            >
              Tout voir
            </Link>
          </div>

          {recentQuery.isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                Aucune requête enregistrée pour le moment.
              </p>
              {perms.canCreateRequest && (
                <Link
                  to="/nouvelle-requete"
                  className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
                >
                  Soumettre ma première requête
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Référence</th>
                    <th className="py-2.5 px-4">Type & Objet</th>
                    {!perms.isStudent && <th className="py-2.5 px-4">Étudiant</th>}
                    <th className="py-2.5 px-4">Service courant</th>
                    <th className="py-2.5 px-4">Statut</th>
                    <th className="py-2.5 px-4 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recent.map((req) => (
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
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {req.studentName}
                        </td>
                      )}
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {req.currentEntityName}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateFr(req.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
