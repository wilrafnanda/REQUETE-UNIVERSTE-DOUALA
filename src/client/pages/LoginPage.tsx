import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, LogIn, UserCheck, ChevronDown } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { signInWithGooglePopup } from '../../lib/firebase.ts';

const DEMO_ACCOUNTS = [
  { label: 'Étudiant Info (Amine Khelifi)', login: '20260001' },
  { label: 'Étudiant Math (Léa Martin)', login: '20260002' },
  { label: 'Admin Département Info', login: 'admin.info' },
  { label: 'Gestionnaire Département Info', login: 'sub.info' },
  { label: 'Enseignant Info (Dr. Dupont)', login: 'prof.dupont' },
  { label: 'Admin Scolarité', login: 'admin.scolarite' },
  { label: 'Admin Cellule Informatique', login: 'admin.it' },
  { label: 'Admin Administration Générale', login: 'admin.administration' },
];

export function LoginPage() {
  const { setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'login' | 'activate'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [matricule, setMatricule] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [activationPassword, setActivationPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.login(login, password);
      setUser(res.user);
      notify(`Bienvenue, ${res.user.displayName}.`, 'success');
      navigate('/');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Erreur lors de la connexion.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.activateStudent({
        matricule,
        birthDate: birthDate.trim() || undefined,
        password: activationPassword,
      });
      setUser(res.user);
      notify('Compte étudiant activé avec succès.', 'success');
      navigate('/');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Impossible d'activer ce matricule.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const res = await api.loginWithFirebase(idToken);
      setUser(res.user);
      notify(`Bienvenue, ${res.user.displayName}.`, 'success');
      navigate('/');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Connexion Google impossible ou non associée à un compte universitaire.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50">
      {/* Left Architectural Editorial Column */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-slate-900 text-white">
        <img
          src="/src/assets/images/university_campus_hall_1797015701802.jpg"
          alt="Hall de l'administration universitaire"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/50 to-slate-950/40" />

        <div className="relative z-10 p-10 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-white text-slate-900">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight">
            Guichet Académique Universitaire
          </span>
        </div>

        <div className="relative z-10 p-10 max-w-xl space-y-4">
          <h2 className="font-display text-3xl font-semibold leading-tight text-balance">
            Traitement centralisé et traçable des requêtes administratives.
          </h2>
          <p className="text-sm text-slate-200 leading-relaxed">
            Soumission guidée par type de démarche, routage automatique vers la
            Scolarité, les Départements ou la Cellule Informatique, suivi complet
            et notifications internes.
          </p>
          <div className="pt-2 flex items-center gap-3 text-xs text-slate-300">
            <span>R1 à R6 typés</span>
            <span aria-hidden="true">·</span>
            <span>Transferts avec acceptation</span>
            <span aria-hidden="true">·</span>
            <span>Vérification enseignants</span>
          </div>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-700 text-white">
              <GraduationCap className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-semibold text-slate-900">
              Guichet Académique
            </span>
          </div>

          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              {tab === 'login'
                ? 'Connexion à votre espace'
                : 'Activation du compte étudiant'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {tab === 'login'
                ? 'Accédez à votre tableau de bord universitaire avec votre identifiant.'
                : 'Utilisez votre matricule du registre universitaire pour définir votre premier mot de passe.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Se connecter</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('activate');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'activate'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              <span>Première activation</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {tab === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Identifiant ou matricule
                </label>
                <input
                  id="login-input"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="ex. 20260001 ou admin.info"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="password-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Mot de passe
                </label>
                <input
                  id="password-input"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-indigo-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Connexion en cours...' : 'Se connecter'}
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-400">ou</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Connexion Google (compte lié)
              </button>
            </form>
          ) : (
            <form onSubmit={handleActivate} className="space-y-4">
              <div>
                <label
                  htmlFor="matricule-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Matricule universitaire
                </label>
                <input
                  id="matricule-input"
                  type="text"
                  required
                  placeholder="ex. 20260011"
                  value={matricule}
                  onChange={(e) => setMatricule(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-600 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Matricules non activés disponibles en démonstration : 20260011 à 20260030.
                </p>
              </div>

              <div>
                <label
                  htmlFor="birthdate-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Date de naissance (optionnel selon registre)
                </label>
                <input
                  id="birthdate-input"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="act-password-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Choisir un mot de passe (min. 8 caractères)
                </label>
                <input
                  id="act-password-input"
                  type="password"
                  required
                  minLength={8}
                  value={activationPassword}
                  onChange={(e) => setActivationPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-indigo-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Activation...' : 'Activer mon compte étudiant'}
              </button>
            </form>
          )}

          {/* Demo Accounts Quick Helper */}
          <div className="border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Comptes de démonstration (mot de passe : Demo2026!)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showDemo ? 'rotate-180' : ''}`}
              />
            </button>
            {showDemo && (
              <div className="mt-3 grid grid-cols-1 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.login}
                    type="button"
                    onClick={() => {
                      setTab('login');
                      setLogin(acc.login);
                      setPassword('Demo2026!');
                      setErrorMsg(null);
                    }}
                    className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                  >
                    <span className="font-medium text-slate-800">{acc.label}</span>
                    <span className="font-mono text-slate-500">{acc.login}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
