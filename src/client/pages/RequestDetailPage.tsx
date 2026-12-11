import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  Paperclip,
  Hand,
  CheckCircle2,
  ShieldCheck,
  XCircle,
  ArrowRightLeft,
  ClipboardCheck,
  Send,
  Lock,
  MessageSquareMore,
} from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth, usePermissions } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useToast } from '../components/ToastContext.tsx';
import {
  EVENT_LABELS,
  USER_KIND_LABELS,
  formatDateTimeFr,
} from '../labels.ts';

export function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const perms = usePermissions();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ['request', id],
    queryFn: () => api.getRequest(id!),
    enabled: Boolean(id),
  });

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.getSettings(),
  });

  const entitiesQuery = useQuery({
    queryKey: ['entities'],
    queryFn: () => api.getEntities(),
    enabled: perms.isInternal,
  });

  const directoryQuery = useQuery({
    queryKey: ['directory'],
    queryFn: () => api.getDirectory(),
    enabled: perms.isInternal,
  });

  const [internalComment, setInternalComment] = useState('');
  const [studentReply, setStudentReply] = useState('');
  const [responseText, setResponseText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRespondModal, setShowRespondModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showVerifModal, setShowVerifModal] = useState(false);
  const [showComplementModal, setShowComplementModal] = useState(false);
  const [complementText, setComplementText] = useState('');

  // Transfer form
  const [transferEntityId, setTransferEntityId] = useState('');
  const [transferUserId, setTransferUserId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  // Verification form
  const [verifTeacherId, setVerifTeacherId] = useState('');
  const [verifQuestion, setVerifQuestion] = useState('');
  const [verifDueDate, setVerifDueDate] = useState('');

  const req = detailQuery.data?.request;
  const settings = settingsQuery.data?.settings;
  const entitiesList = entitiesQuery.data?.entities ?? [];
  const directory = directoryQuery.data?.users ?? [];

  function refreshAll() {
    queryClient.invalidateQueries({ queryKey: ['request', id] });
    queryClient.invalidateQueries({ queryKey: ['requests'] });
    queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
    queryClient.invalidateQueries({ queryKey: ['transfers'] });
  }

  const takeMut = useMutation({
    mutationFn: () => api.takeRequest(id!),
    onSuccess: () => {
      notify('Requête prise en charge.', 'success');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const respondMut = useMutation({
    mutationFn: () => api.respondRequest(id!, responseText),
    onSuccess: () => {
      notify('Réponse enregistrée.', 'success');
      setShowRespondModal(false);
      setResponseText('');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const validateMut = useMutation({
    mutationFn: () => api.validateRequest(id!, 'Validation approuvée'),
    onSuccess: () => {
      notify('Requête validée par l’Administration Générale.', 'success');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const closeMut = useMutation({
    mutationFn: () => api.closeRequest(id!),
    onSuccess: () => {
      notify('Requête clôturée et étudiant notifié.', 'success');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const rejectMut = useMutation({
    mutationFn: () => api.rejectRequest(id!, rejectReason),
    onSuccess: () => {
      notify('Requête rejetée.', 'success');
      setShowRejectModal(false);
      setRejectReason('');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const commentMut = useMutation({
    mutationFn: () => api.addInternalComment(id!, internalComment),
    onSuccess: () => {
      setInternalComment('');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const studentMsgMut = useMutation({
    mutationFn: (body: string) => api.postStudentMessage(id!, body),
    onSuccess: () => {
      setStudentReply('');
      setComplementText('');
      setShowComplementModal(false);
      notify('Message envoyé.', 'success');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const transferMut = useMutation({
    mutationFn: () =>
      api.createTransfer(id!, {
        toEntityId: transferEntityId,
        toUserId: transferUserId || null,
        reason: transferReason,
      }),
    onSuccess: () => {
      notify('Demande de transfert envoyée.', 'success');
      setShowTransferModal(false);
      setTransferEntityId('');
      setTransferUserId('');
      setTransferReason('');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const verifMut = useMutation({
    mutationFn: () =>
      api.createVerification(id!, {
        teacherId: verifTeacherId,
        question: verifQuestion,
        dueDate: verifDueDate,
      }),
    onSuccess: () => {
      notify("Demande de vérification envoyée à l'enseignant.", 'success');
      setShowVerifModal(false);
      setVerifTeacherId('');
      setVerifQuestion('');
      setVerifDueDate('');
      refreshAll();
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  async function handleUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    visibility: 'STUDENT' | 'INTERNAL',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !id) return;
    try {
      await api.uploadAttachment(id, file, visibility);
      notify('Pièce jointe ajoutée.', 'success');
      refreshAll();
    } catch (err) {
      notify(
        err instanceof ApiClientError
          ? err.message
          : "Échec de l'envoi du fichier.",
        'error',
      );
    }
  }

  if (detailQuery.isLoading) {
    return (
      <AppShell title="Chargement...">
        <div className="space-y-4">
          <div className="h-28 rounded-lg border border-slate-200 bg-white animate-pulse" />
          <div className="h-64 rounded-lg border border-slate-200 bg-white animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (detailQuery.isError || !req) {
    return (
      <AppShell title="Requête introuvable">
        <div className="rounded-lg border border-rose-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-rose-800">
            Impossible d’afficher cette requête (accès refusé ou dossier inexistant).
          </p>
          <Link
            to="/requetes"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour à la liste</span>
          </Link>
        </div>
      </AppShell>
    );
  }

  const isCurrentEntityMember =
    perms.isInternal && req.currentEntityId === user?.entityId;
  const canProcessHere =
    isCurrentEntityMember &&
    (!perms.isTeacher ||
      (req.assigneeId === user?.id && req.typeCode === 'R3'));
  const isClosedOrRejected =
    req.status === 'CLOSED' || req.status === 'REJECTED';

  const departmentTeachers = directory.filter(
    (d) => d.kind === 'TEACHER' && d.entityId === user?.entityId,
  );

  const transferTargetEntities = perms.isTeacher
    ? entitiesList.filter((e) => e.id === user?.entityId)
    : entitiesList;

  const transferTargetUsers = directory.filter(
    (u) => u.entityId === transferEntityId && u.id !== user?.id,
  );

  const pendingTransfer = req.transfers.find((t) => t.status === 'PENDING');

  return (
    <AppShell title={`Requête ${req.reference}`}>
      <div className="space-y-6">
        {/* Back link & Action Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <Link
            to="/requetes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour aux requêtes</span>
          </Link>

          {perms.isInternal && !isClosedOrRejected && (
            <div className="flex flex-wrap items-center gap-2">
              {req.status === 'ROUTED' && !req.assigneeId && !perms.isTeacher && (
                <button
                  type="button"
                  onClick={() => takeMut.mutate()}
                  disabled={takeMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap"
                >
                  <Hand className="h-4 w-4" />
                  <span>Prendre en charge</span>
                </button>
              )}

              {canProcessHere &&
                (req.status === 'IN_PROGRESS' || req.status === 'WAITING_STUDENT') && (
                  <button
                    type="button"
                    onClick={() => setShowRespondModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-800 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Enregistrer une réponse</span>
                  </button>
                )}

              {req.status === 'IN_VALIDATION' && perms.canValidateRequests && (
                <button
                  type="button"
                  onClick={() => validateMut.mutate()}
                  disabled={validateMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-violet-800 whitespace-nowrap"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Valider</span>
                </button>
              )}

              {canProcessHere && req.status === 'PROCESSED' && (
                <button
                  type="button"
                  onClick={() => closeMut.mutate()}
                  disabled={closeMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Clôturer le dossier</span>
                </button>
              )}

              {canProcessHere &&
                req.typeCode === 'R3' &&
                user?.entityKind === 'DEPARTMENT' &&
                !perms.isTeacher && (
                  <button
                    type="button"
                    onClick={() => setShowVerifModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    <span>Vérifier (enseignant)</span>
                  </button>
                )}

              {canProcessHere &&
                settings?.ENABLE_STUDENT_COMPLEMENT &&
                !perms.isTeacher &&
                req.status === 'IN_PROGRESS' && (
                  <button
                    type="button"
                    onClick={() => setShowComplementModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <MessageSquareMore className="h-4 w-4" />
                    <span>Demander complément</span>
                  </button>
                )}

              {canProcessHere &&
                (req.status === 'ROUTED' ||
                  req.status === 'IN_PROGRESS' ||
                  req.status === 'IN_VALIDATION') && (
                  <button
                    type="button"
                    onClick={() => setShowTransferModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ArrowRightLeft className="h-4 w-4" />
                    <span>Transférer</span>
                  </button>
                )}

              {canProcessHere &&
                settings?.ENABLE_REJECTION &&
                (req.status === 'IN_PROGRESS' ||
                  req.status === 'IN_VALIDATION' ||
                  req.status === 'WAITING_STUDENT') && (
                  <button
                    type="button"
                    onClick={() => setShowRejectModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Rejeter</span>
                  </button>
                )}
            </div>
          )}
        </div>

        {/* Pending Transfer Banner */}
        {perms.isInternal && pendingTransfer && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-sm text-amber-950">
              <p className="font-medium">
                Transfert en attente d’acceptation
              </p>
              <p className="text-xs text-amber-800">
                Motif : {pendingTransfer.reason}
              </p>
            </div>
            <Link
              to="/transferts"
              className="rounded-md bg-amber-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-800 whitespace-nowrap self-start sm:self-center"
            >
              Gérer le transfert
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left 2 Columns: Request Body, Response, Attachments, Threads */}
          <div className="lg:col-span-2 space-y-6">
            {/* Main Card */}
            <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-indigo-700">
                      {req.reference}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {req.typeCode} — {req.typeLabelFr}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Créée le {formatDateTimeFr(req.createdAt)}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    {req.subject}
                  </h2>
                </div>
                <StatusBadge status={req.status} />
              </div>

              <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                {req.description}
              </p>

              {/* Typed Details */}
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold text-slate-500 mb-3">
                  Informations spécifiques
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {Object.entries(req.details ?? {}).map(([k, v]) => (
                    <div key={k} className="rounded-md bg-slate-50 px-3 py-2">
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {v === null || v === undefined || v === ''
                          ? 'Non renseigné'
                          : String(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Official Response / Rejection */}
              {req.responseText && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 space-y-1">
                  <p className="text-xs font-semibold text-emerald-900">
                    Réponse officielle du service
                  </p>
                  <p className="text-sm text-emerald-950 whitespace-pre-wrap">
                    {req.responseText}
                  </p>
                </div>
              )}

              {req.rejectionReason && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-4 space-y-1">
                  <p className="text-xs font-semibold text-rose-900">
                    Motif du rejet
                  </p>
                  <p className="text-sm text-rose-950 whitespace-pre-wrap">
                    {req.rejectionReason}
                  </p>
                </div>
              )}
            </section>

            {/* Attachments */}
            <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Pièces jointes ({req.attachments.length})
                </h3>
                {!isClosedOrRejected && (
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>
                        {perms.isStudent
                          ? 'Joindre un document'
                          : 'Joindre (visible étudiant)'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={(e) => handleUpload(e, 'STUDENT')}
                        className="sr-only"
                      />
                    </label>
                    {perms.isInternal && (
                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Joindre (interne)</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          onChange={(e) => handleUpload(e, 'INTERNAL')}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              {req.attachments.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Aucune pièce jointe sur cette requête.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {req.attachments.map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="font-medium text-slate-800 truncate">
                          {att.originalName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {Math.round(att.sizeBytes / 1024)} Ko ·{' '}
                          {att.visibility === 'INTERNAL'
                            ? 'Interne uniquement'
                            : 'Visible étudiant'}{' '}
                          · {formatDateTimeFr(att.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          api.downloadAttachment(att.id, att.originalName)
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Télécharger</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Student Complement Thread */}
            {settings?.ENABLE_STUDENT_COMPLEMENT &&
              (req.studentMessages.length > 0 ||
                (perms.isStudent && req.status === 'WAITING_STUDENT')) && (
                <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Demandes de complément (visible par l’étudiant)
                  </h3>
                  <div className="space-y-3">
                    {req.studentMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-md border p-3.5 text-sm ${
                          m.direction === 'TO_STUDENT'
                            ? 'border-amber-200 bg-amber-50'
                            : 'border-indigo-200 bg-indigo-50'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                          <span className="font-medium">
                            {m.direction === 'TO_STUDENT'
                              ? 'Service universitaire'
                              : m.authorName}
                          </span>
                          <span className="tabular-nums">
                            {formatDateTimeFr(m.createdAt)}
                          </span>
                        </div>
                        <p className="text-slate-900 whitespace-pre-wrap">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  {perms.isStudent && req.status === 'WAITING_STUDENT' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        studentMsgMut.mutate(studentReply);
                      }}
                      className="space-y-2 pt-2 border-t border-slate-100"
                    >
                      <label
                        htmlFor="student-reply"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Votre réponse complémentaire
                      </label>
                      <textarea
                        id="student-reply"
                        rows={3}
                        required
                        value={studentReply}
                        onChange={(e) => setStudentReply(e.target.value)}
                        placeholder="Précisez les informations demandées..."
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={studentMsgMut.isPending}
                        className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Envoyer le complément</span>
                      </button>
                    </form>
                  )}
                </section>
              )}

            {/* Internal Verifications Panel (Non-Students) */}
            {perms.isInternal && req.verifications.length > 0 && (
              <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Vérifications pédagogiques
                  </h3>
                  <Link
                    to="/verifications"
                    className="text-xs font-medium text-indigo-700 hover:underline"
                  >
                    Ouvrir l’espace vérifications
                  </Link>
                </div>
                <div className="space-y-3">
                  {req.verifications.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-medium text-slate-800">
                          Enseignant : {v.teacherName}
                        </span>
                        <span className="tabular-nums">
                          Échéance : {formatDateTimeFr(v.dueDate)}
                        </span>
                      </div>
                      <p className="text-slate-700">{v.question}</p>
                      {v.status === 'ANSWERED' && (
                        <div className="border-t border-slate-200 pt-2 text-xs text-slate-800 space-y-1">
                          <p className="font-semibold">
                            Issue :{' '}
                            {v.outcome === 'CONFIRMED'
                              ? 'Note confirmée'
                              : 'Correction proposée'}
                            {v.proposedMark !== null ? ` (${v.proposedMark}/20)` : ''}
                          </p>
                          <p>{v.justification}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Internal-only Comment Thread (Never visible to Students) */}
            {perms.isInternal && (
              <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-slate-500" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Fil interne (invisible pour l’étudiant)
                  </h3>
                </div>

                {req.internalComments.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Aucun commentaire interne pour le moment.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {req.internalComments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm"
                      >
                        <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                          <span className="font-medium text-slate-800">
                            {c.authorName} ({USER_KIND_LABELS[c.authorKind]})
                          </span>
                          <span className="tabular-nums">
                            {formatDateTimeFr(c.createdAt)}
                          </span>
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap">{c.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!internalComment.trim()) return;
                    commentMut.mutate();
                  }}
                  className="flex gap-2 pt-2"
                >
                  <input
                    type="text"
                    value={internalComment}
                    onChange={(e) => setInternalComment(e.target.value)}
                    placeholder="Ajouter une note interne entre services..."
                    aria-label="Ajouter un commentaire interne"
                    className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={commentMut.isPending}
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    Publier
                  </button>
                </form>
              </section>
            )}
          </div>

          {/* Right Column: Metadata + Audit Timeline */}
          <div className="space-y-6">
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-sm">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Informations de suivi
              </h3>
              <dl className="space-y-2.5 text-xs">
                <div>
                  <dt className="text-slate-500">Étudiant</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {req.student?.displayName}{' '}
                    <span className="font-mono text-slate-500">
                      ({req.student?.login})
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Département de rattachement</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {req.department?.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Service actuellement chargé</dt>
                  <dd className="font-medium text-indigo-800 mt-0.5">
                    {req.currentEntity?.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Agent assigné</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {req.assignee?.displayName ?? 'En file partagée'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Validation administrative</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {req.validationRequired
                      ? req.validatedAt
                        ? `Validée le ${formatDateTimeFr(req.validatedAt)}`
                        : 'Requise avant clôture'
                      : 'Non requise'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Audit Timeline */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Historique des événements
              </h3>
              <ol className="space-y-3">
                {req.events.map((ev) => (
                  <li
                    key={ev.id}
                    className="border-b border-slate-100 pb-3 last:border-b-0 last:pb-0 text-xs"
                  >
                    <p className="font-medium text-slate-900">
                      {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      {ev.actorName} ·{' '}
                      <span className="tabular-nums">
                        {formatDateTimeFr(ev.createdAt)}
                      </span>
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </div>

      {/* Respond Modal */}
      {showRespondModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Enregistrer la réponse de traitement
            </h2>
            <p className="text-xs text-slate-600">
              {req.validationRequired && !req.validatedAt
                ? "Ce type de requête exige une validation : la requête passera en statut « En validation (Administration) »."
                : 'La requête passera en statut « Traitée » et pourra être clôturée.'}
            </p>
            <textarea
              rows={4}
              value={responseText}
              onChange={(e) => setResponseText(e.target.value)}
              placeholder="Saisissez la réponse destinée à l'étudiant..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRespondModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={respondMut.isPending || responseText.trim().length < 3}
                onClick={() => respondMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Rejeter la requête
            </h2>
            <textarea
              rows={4}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Motif obligatoire du rejet (min. 5 caractères)..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={rejectMut.isPending || rejectReason.trim().length < 5}
                onClick={() => rejectMut.mutate()}
                className="rounded-md bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-50"
              >
                Confirmer le rejet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complement Request Modal */}
      {showComplementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Demander un complément à l’étudiant
            </h2>
            <textarea
              rows={4}
              value={complementText}
              onChange={(e) => setComplementText(e.target.value)}
              placeholder="Précisez la pièce manquante ou l'information attendue..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowComplementModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={studentMsgMut.isPending || complementText.trim().length < 2}
                onClick={() => studentMsgMut.mutate(complementText)}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Envoyer la demande
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Transférer la requête
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Service destinataire
                </label>
                <select
                  value={transferEntityId}
                  onChange={(e) => {
                    setTransferEntityId(e.target.value);
                    setTransferUserId('');
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Choisir un service...</option>
                  {transferTargetEntities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
              </div>
              {transferEntityId && (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Utilisateur spécifique (optionnel)
                  </label>
                  <select
                    value={transferUserId}
                    onChange={(e) => setTransferUserId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">File partagée du service</option>
                    {transferTargetUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} ({USER_KIND_LABELS[u.kind]})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Motif du transfert (obligatoire)
                </label>
                <textarea
                  rows={3}
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Expliquez la raison du transfert..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  transferMut.isPending ||
                  !transferEntityId ||
                  transferReason.trim().length < 3
                }
                onClick={() => transferMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Envoyer le transfert
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Verification Modal */}
      {showVerifModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Demander une vérification à un enseignant
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Enseignant du département
                </label>
                <select
                  value={verifTeacherId}
                  onChange={(e) => setVerifTeacherId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Sélectionner un enseignant...</option>
                  {departmentTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Date d’échéance
                </label>
                <input
                  type="date"
                  value={verifDueDate}
                  onChange={(e) => setVerifDueDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Question / consigne de vérification
                </label>
                <textarea
                  rows={3}
                  value={verifQuestion}
                  onChange={(e) => setVerifQuestion(e.target.value)}
                  placeholder="Précisez la note ou copie à vérifier..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowVerifModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  verifMut.isPending ||
                  !verifTeacherId ||
                  !verifDueDate ||
                  verifQuestion.trim().length < 5
                }
                onClick={() => verifMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Envoyer la demande
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
