import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { usePermissions } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { formatDateTimeFr } from '../labels.ts';
import type { VerificationItem } from '../types.ts';

export function VerificationsPage() {
  const perms = usePermissions();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['verifications'],
    queryFn: () => api.listVerifications(),
  });

  const [answering, setAnswering] = useState<VerificationItem | null>(null);
  const [outcome, setOutcome] = useState<'CONFIRMED' | 'TO_CORRECT'>('CONFIRMED');
  const [proposedMark, setProposedMark] = useState('');
  const [justification, setJustification] = useState('');

  const answerMut = useMutation({
    mutationFn: () =>
      api.answerVerification(answering!.id, {
        outcome,
        proposedMark: proposedMark !== '' ? Number(proposedMark) : null,
        justification,
      }),
    onSuccess: () => {
      notify('Réponse de vérification transmise au département.', 'success');
      setAnswering(null);
      setProposedMark('');
      setJustification('');
      queryClient.invalidateQueries({ queryKey: ['verifications'] });
      queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const verifs = query.data?.verifications ?? [];

  return (
    <AppShell title="Vérifications de notes (R3)">
      <div className="space-y-4">
        {query.isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-28 rounded-lg border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
        ) : verifs.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Aucune demande de vérification enregistrée.
          </div>
        ) : (
          verifs.map((v) => (
            <div
              key={v.id}
              className={`rounded-lg border bg-white p-5 space-y-3 ${
                v.isOverdue ? 'border-rose-300' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Link
                    to={`/requetes/${v.requestId}`}
                    className="font-mono font-semibold text-indigo-700 hover:underline"
                  >
                    {v.requestReference}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <span>Étudiant : {v.studentName}</span>
                  <span aria-hidden="true">·</span>
                  <span>Demandé par : {v.requestedByName}</span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {v.isOverdue && (
                    <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>En retard</span>
                    </span>
                  )}
                  <span className="tabular-nums text-slate-500">
                    Échéance : {formatDateTimeFr(v.dueDate)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="font-medium text-slate-900">{v.requestSubject}</h3>
                <p className="mt-1 text-sm text-slate-700">{v.question}</p>
              </div>

              {v.status === 'ANSWERED' ? (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    <span>
                      {v.outcome === 'CONFIRMED'
                        ? 'Note confirmée'
                        : 'Correction demandée'}
                      {v.proposedMark !== null
                        ? ` — Note proposée : ${v.proposedMark}/20`
                        : ''}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-900">{v.justification}</p>
                </div>
              ) : (
                perms.isTeacher && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAnswering(v);
                        setOutcome('CONFIRMED');
                        setProposedMark('');
                        setJustification('');
                      }}
                      className="rounded-md bg-indigo-700 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-800"
                    >
                      Répondre à la vérification
                    </button>
                  </div>
                )
              )}
            </div>
          ))
        )}
      </div>

      {/* Teacher Answer Modal */}
      {answering && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Réponse de vérification ({answering.requestReference})
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Résultat de la vérification
                </label>
                <select
                  value={outcome}
                  onChange={(e) =>
                    setOutcome(e.target.value as 'CONFIRMED' | 'TO_CORRECT')
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="CONFIRMED">Note confirmée (aucune erreur)</option>
                  <option value="TO_CORRECT">À corriger (erreur ou oubli avéré)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Note proposée /20 (optionnel)
                </label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={20}
                  value={proposedMark}
                  onChange={(e) => setProposedMark(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Justification détaillée (obligatoire)
                </label>
                <textarea
                  rows={3}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Observations sur la copie ou la feuille de présence..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAnswering(null)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={answerMut.isPending || justification.trim().length < 3}
                onClick={() => answerMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Transmettre la réponse
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
