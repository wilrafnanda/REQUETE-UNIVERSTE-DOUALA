import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, Eye } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';

const SAMPLE_CSV = `matricule,nom,prenom,date_naissance,code_dept,code_filiere,annee
20260031,Morel,Camille,2004-05-12,DEPT_INFO,L-GL,2025-2026
20260032,Gauthier,Bastien,2003-11-03,DEPT_MATH,L-MF,2025-2026`;

export function RegistryImportPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [report, setReport] = useState<{
    dryRun: boolean;
    totalRows: number;
    validCount: number;
    importedCount: number;
    errorCount: number;
    preview: Array<{
      matricule: string;
      lastName: string;
      firstName: string;
      academicYear: string;
    }>;
    errors: Array<{ line: number; matricule?: string; reason: string }>;
  } | null>(null);

  const registryQuery = useQuery({
    queryKey: ['student-registry'],
    queryFn: () => api.listStudentRegistry(),
  });

  const importMut = useMutation({
    mutationFn: (dryRun: boolean) => api.importStudentRegistry(csvText, dryRun),
    onSuccess: (res) => {
      setReport(res.report);
      if (!res.report.dryRun) {
        notify(
          `${res.report.importedCount} étudiant(s) importé(s) ou mis à jour.`,
          'success',
        );
        queryClient.invalidateQueries({ queryKey: ['student-registry'] });
      }
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  }

  const students = registryQuery.data?.students ?? [];

  return (
    <AppShell title="Registre étudiant (Cellule Informatique)">
      <div className="space-y-8">
        {/* CSV Import Panel */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Import / mise à jour CSV du registre
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Colonnes attendues :{' '}
                <span className="font-mono">
                  matricule,nom,prenom,date_naissance,code_dept,code_filiere,annee
                </span>
              </p>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              <span>Charger un fichier CSV</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
          />

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={importMut.isPending}
              onClick={() => importMut.mutate(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-4 w-4" />
              <span>Prévisualiser & valider</span>
            </button>
            <button
              type="button"
              disabled={importMut.isPending}
              onClick={() => importMut.mutate(false)}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
            >
              <Upload className="h-4 w-4" />
              <span>Importer dans le registre</span>
            </button>
          </div>

          {report && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3 text-sm">
              <div className="flex flex-wrap gap-4 text-xs font-medium">
                <span className="tabular-nums">
                  Lignes analysées : {report.totalRows}
                </span>
                <span className="text-emerald-700 tabular-nums">
                  Valides : {report.validCount}
                </span>
                <span className="text-rose-700 tabular-nums">
                  Erreurs : {report.errorCount}
                </span>
                {!report.dryRun && (
                  <span className="text-indigo-700 tabular-nums">
                    Enregistrées : {report.importedCount}
                  </span>
                )}
              </div>

              {report.errors.length > 0 && (
                <div className="rounded border border-rose-200 bg-white p-3 space-y-1 text-xs text-rose-800">
                  <p className="font-semibold">Rapport d’erreurs :</p>
                  {report.errors.map((err, i) => (
                    <p key={i}>
                      Ligne {err.line} ({err.matricule || 'sans matricule'}) :{' '}
                      {err.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Registry Table */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Étudiants enregistrés ({students.length})
            </h2>
          </div>
          <div className="overflow-x-auto max-h-[480px]">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Matricule</th>
                  <th className="py-2.5 px-4">Nom & Prénom</th>
                  <th className="py-2.5 px-4">Département</th>
                  <th className="py-2.5 px-4">Filière</th>
                  <th className="py-2.5 px-4">Année</th>
                  <th className="py-2.5 px-4">Compte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-800">
                      {s.matricule}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {s.firstName} {s.lastName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{s.departmentName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{s.programName}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {s.academicYear}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          s.isActivated ? 'text-emerald-700' : 'text-slate-500'
                        }
                      >
                        {s.isActivated ? 'Activé' : 'En attente'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
