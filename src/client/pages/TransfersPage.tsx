import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X, Ban } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { TRANSFER_STATUS_LABELS, formatDateTimeFr } from '../labels.ts';
import type { TransferItem } from '../types.ts';

export function TransfersPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [refuseTarget, setRefuseTarget] = useState<TransferItem | null>(null);
  const [refuseReason, setRefuseReason] = useState('');

  const query = useQuery({
    queryKey: ['transfers'],
    queryFn: () => api.listTransfers(),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['transfers'] });
    queryClient.invalidateQueries({ queryKey: ['requests'] });
    queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
  }

  const acceptMut = useMutation({
    mutationFn: (id: string) => api.acceptTransfer(id),
    onSuccess: () => {
      notify('Transfert accepté.', 'success');
      invalidate();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const refuseMut = useMutation({
    mutationFn: () => api.refuseTransfer(refuseTarget!.id, refuseReason),
    onSuccess: () => {
      notify('Transfert refusé et renvoyé au service expéditeur.', 'info');
      setRefuseTarget(null);
      setRefuseReason('');
      invalidate();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => api.cancelTransfer(id),
    onSuccess: () => {
      notify('Transfert annulé.', 'info');
      invalidate();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const transfers = query.data?.transfers ?? [];
  const incomingPending = transfers.filter(
    (t) =>
      t.status === 'PENDING' &&
      (user?.kind === 'TEACHER'
        ? t.toUserId === user.id
        : t.toEntityId === user?.entityId),
  );
  const outgoingPending = transfers.filter(
    (t) =>
      t.status === 'PENDING' &&
      (t.fromUserId === user?.id ||
        (user?.kind === 'ENTITY_ADMIN' && t.fromEntityId === user?.entityId)),
  );
  const history = transfers.filter((t) => t.status !== 'PENDING');

  return (
    <AppShell title="Transferts entre services">
      <div className="space-y-8">
        {/* Incoming Pending */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Transferts reçus en attente ({incomingPending.length})
            </h2>
          </div>
          {incomingPending.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              Aucun transfert entrant en attente d’acceptation.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {incomingPending.map((t) => (
                <div
                  key={t.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Link
                        to={`/requetes/${t.requestId}`}
                        className="font-mono font-semibold text-indigo-700 hover:underline"
                      >
                        {t.requestReference}
                      </Link>
                      <span aria-hidden="true">·</span>
                      <span>
                        De {t.fromEntityName} ({t.fromUserName})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatDateTimeFr(t.createdAt)}
                      </span>
                    </div>
                    <p className="font-medium text-slate-900">{t.requestSubject}</p>
                    <p className="text-sm text-slate-600">Motif : {t.reason}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => acceptMut.mutate(t.id)}
                      disabled={acceptMut.isPending}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Accepter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefuseTarget(t)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Refuser</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Outgoing Pending */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Transferts émis en attente ({outgoingPending.length})
            </h2>
          </div>
          {outgoingPending.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              Aucun transfert sortant en attente.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {outgoingPending.map((t) => (
                <div
                  key={t.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Link
                        to={`/requetes/${t.requestId}`}
                        className="font-mono font-semibold text-indigo-700 hover:underline"
                      >
                        {t.requestReference}
                      </Link>
                      <span aria-hidden="true">·</span>
                      <span>Vers {t.toEntityName}</span>
                    </div>
                    <p className="font-medium text-slate-900">{t.requestSubject}</p>
                    <p className="text-sm text-slate-600">Motif : {t.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => cancelMut.mutate(t.id)}
                    disabled={cancelMut.isPending}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Annuler le transfert</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* History */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Historique des transferts
            </h2>
          </div>
          {history.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">Aucun historique disponible.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Requête</th>
                    <th className="py-2.5 px-4">De → Vers</th>
                    <th className="py-2.5 px-4">Décision</th>
                    <th className="py-2.5 px-4">Commentaire / Motif</th>
                    <th className="py-2.5 px-4 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 px-4 font-mono text-xs text-indigo-700">
                        <Link to={`/requetes/${t.requestId}`} className="hover:underline">
                          {t.requestReference}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {t.fromEntityName} → {t.toEntityName}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">
                        {TRANSFER_STATUS_LABELS[t.status] ?? t.status}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {t.resolutionReason || t.reason}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums">
                        {formatDateTimeFr(t.resolvedAt ?? t.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Refuse Modal */}
      {refuseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Refuser le transfert ({refuseTarget.requestReference})
            </h2>
            <textarea
              rows={3}
              value={refuseReason}
              onChange={(e) => setRefuseReason(e.target.value)}
              placeholder="Indiquez le motif obligatoire du refus..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefuseTarget(null)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={refuseMut.isPending || refuseReason.trim().length < 3}
                onClick={() => refuseMut.mutate()}
                className="rounded-md bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-50"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
