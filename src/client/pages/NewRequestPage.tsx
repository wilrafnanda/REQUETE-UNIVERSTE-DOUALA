import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Paperclip, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import type { RequestTypeItem } from '../types.ts';

export function NewRequestPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const typesQuery = useQuery({
    queryKey: ['request-types'],
    queryFn: () => api.getRequestTypes(),
  });

  const types = (typesQuery.data?.requestTypes ?? []).filter((t) => t.isActive);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedType, setSelectedType] = useState<RequestTypeItem | null>(null);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [details, setDetails] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function getRecipientLabel(t: RequestTypeItem): string {
    if (t.targetKind === 'DEPARTMENT_OF_STUDENT') {
      return user?.studentInfo?.departmentName ?? user?.entityName ?? 'Votre département';
    }
    return t.targetEntityName ?? 'Service désigné';
  }

  function handleSelectType(t: RequestTypeItem) {
    setSelectedType(t);
    setDetails({});
    setFormError(null);
    setStep(2);
  }

  function handleFileAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    const valid: File[] = [];
    for (const f of selected) {
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(f.type)) {
        notify(`Format refusé pour ${f.name} (PDF, JPG, PNG uniquement).`, 'error');
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        notify(`${f.name} dépasse la taille maximale de 5 Mo.`, 'error');
        continue;
      }
      valid.push(f);
    }
    setFiles((prev) => [...prev, ...valid]);
    e.target.value = '';
  }

  function validateStep2(): boolean {
    setFormError(null);
    if (subject.trim().length < 3) {
      setFormError("L'objet doit contenir au moins 3 caractères.");
      return false;
    }
    if (description.trim().length < 5) {
      setFormError('La description doit contenir au moins 5 caractères.');
      return false;
    }
    if (selectedType) {
      for (const field of selectedType.detailsSchema.fields ?? []) {
        if (field.required && !(details[field.name] ?? '').trim()) {
          setFormError(`Le champ « ${field.label} » est obligatoire.`);
          return false;
        }
      }
    }
    return true;
  }

  async function handleSubmit() {
    if (!selectedType) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const payloadDetails: Record<string, unknown> = {};
      for (const field of selectedType.detailsSchema.fields ?? []) {
        const raw = details[field.name];
        if (field.type === 'number') {
          payloadDetails[field.name] =
            raw !== undefined && raw !== '' ? Number(raw) : null;
        } else {
          payloadDetails[field.name] = raw ?? '';
        }
      }

      const res = await api.createRequest({
        typeId: selectedType.id,
        subject,
        description,
        details: payloadDetails,
      });

      for (const file of files) {
        await api.uploadAttachment(res.request.id, file, 'STUDENT');
      }

      await queryClient.invalidateQueries({ queryKey: ['requests'] });
      await queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
      notify(
        `Requête ${res.request.reference} soumise et transmise à : ${getRecipientLabel(selectedType)}.`,
        'success',
      );
      navigate(`/requetes/${res.request.id}`);
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Erreur lors de la soumission de la requête.',
      );
      setStep(2);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell title="Soumettre une nouvelle requête">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Stepper */}
        <ol className="grid grid-cols-3 gap-3 text-sm">
          {[
            { num: 1, label: 'Type de démarche' },
            { num: 2, label: 'Informations & pièces' },
            { num: 3, label: 'Confirmation' },
          ].map((s) => (
            <li
              key={s.num}
              className={`flex items-center gap-2 rounded-md border px-3 py-2.5 ${
                step === s.num
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-medium'
                  : step > s.num
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <span className="font-mono text-xs font-semibold tabular-nums">
                {step > s.num ? <Check className="h-4 w-4" /> : `0${s.num}.`}
              </span>
              <span className="truncate">{s.label}</span>
            </li>
          ))}
        </ol>

        {/* Step 1: Choose Type */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Choisissez la catégorie de votre demande
            </h2>
            {typesQuery.isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-20 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {types.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectType(t)}
                    className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-indigo-700">
                          {t.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Destinataire : {getRecipientLabel(t)}</span>
                        {t.requiresValidation && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-violet-700 font-medium">
                              Validation administrative requise
                            </span>
                          </>
                        )}
                      </div>
                      <p className="font-medium text-slate-900">{t.labelFr}</p>
                      {t.descriptionFr && (
                        <p className="text-sm text-slate-600">{t.descriptionFr}</p>
                      )}
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400 mt-1 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 2: Type-specific Form & Attachments */}
        {step === 2 && selectedType && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs text-slate-500">
                  {selectedType.code} · Destinataire automatique :{' '}
                  <span className="font-medium text-slate-800">
                    {getRecipientLabel(selectedType)}
                  </span>
                </p>
                <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                  {selectedType.labelFr}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Changer de type
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
              >
                {formError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="req-subject"
                  className="block text-sm font-medium text-slate-700"
                >
                  Objet de la requête <span className="text-rose-600">*</span>
                </label>
                <input
                  id="req-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Résumé clair de votre demande"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              {/* Dynamic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(selectedType.detailsSchema.fields ?? []).map((field) => (
                  <div
                    key={field.name}
                    className={field.type === 'textarea' ? 'sm:col-span-2' : ''}
                  >
                    <label
                      htmlFor={`field-${field.name}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      {field.label}{' '}
                      {field.required && <span className="text-rose-600">*</span>}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        id={`field-${field.name}`}
                        value={details[field.name] ?? ''}
                        onChange={(e) =>
                          setDetails((d) => ({ ...d, [field.name]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="">Sélectionner...</option>
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        id={`field-${field.name}`}
                        rows={3}
                        value={details[field.name] ?? ''}
                        onChange={(e) =>
                          setDetails((d) => ({ ...d, [field.name]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    ) : (
                      <input
                        id={`field-${field.name}`}
                        type={field.type === 'number' ? 'number' : 'text'}
                        step={field.type === 'number' ? '0.25' : undefined}
                        value={details[field.name] ?? ''}
                        onChange={(e) =>
                          setDetails((d) => ({ ...d, [field.name]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label
                  htmlFor="req-description"
                  className="block text-sm font-medium text-slate-700"
                >
                  Exposé détaillé <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="req-description"
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Expliquez le contexte de votre demande..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              {/* Attachments */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-700">
                      Pièces justificatives (optionnel)
                    </p>
                    <p className="text-xs text-slate-500">
                      Formats acceptés : PDF, JPG, PNG · 5 Mo maximum par fichier.
                    </p>
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <Paperclip className="h-4 w-4" />
                    <span>Ajouter un fichier</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={handleFileAdd}
                      className="sr-only"
                    />
                  </label>
                </div>

                {files.length > 0 && (
                  <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                    {files.map((f, idx) => (
                      <li
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between px-3 py-2 text-sm"
                      >
                        <span className="truncate text-slate-800">{f.name}</span>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {Math.round(f.size / 1024)} Ko
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600"
                            aria-label={`Retirer ${f.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Retour</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateStep2()) setStep(3);
                }}
                className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
              >
                <span>Vérifier et confirmer</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Confirmation */}
        {step === 3 && selectedType && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Récapitulatif avant transmission
            </h2>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 grid grid-cols-3 gap-4">
                <dt className="text-slate-500">Type de requête</dt>
                <dd className="col-span-2 font-medium text-slate-900">
                  {selectedType.code} — {selectedType.labelFr}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-3 gap-4">
                <dt className="text-slate-500">Service destinataire</dt>
                <dd className="col-span-2 font-medium text-indigo-800">
                  {getRecipientLabel(selectedType)}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-3 gap-4">
                <dt className="text-slate-500">Objet</dt>
                <dd className="col-span-2 text-slate-900">{subject}</dd>
              </div>
              {(selectedType.detailsSchema.fields ?? []).map((field) => (
                <div key={field.name} className="py-2.5 grid grid-cols-3 gap-4">
                  <dt className="text-slate-500">{field.label}</dt>
                  <dd className="col-span-2 text-slate-900">
                    {details[field.name] || '—'}
                  </dd>
                </div>
              ))}
              <div className="py-2.5 grid grid-cols-3 gap-4">
                <dt className="text-slate-500">Description</dt>
                <dd className="col-span-2 text-slate-700 whitespace-pre-wrap">
                  {description}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-3 gap-4">
                <dt className="text-slate-500">Pièces jointes</dt>
                <dd className="col-span-2 text-slate-700">
                  {files.length === 0
                    ? 'Aucune pièce jointe'
                    : files.map((f) => f.name).join(', ')}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Modifier</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-2 rounded-md bg-indigo-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>
                  {submitting ? 'Envoi en cours...' : 'Confirmer et envoyer'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
