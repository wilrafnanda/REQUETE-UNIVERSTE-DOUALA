# Guichet Académique — Plateforme de Gestion des Requêtes Universitaires

Plateforme web complète en français permettant aux étudiants de soumettre des requêtes administratives typées (`R1` à `R6`), routées automatiquement vers les services universitaires compétents (Scolarité, Départements, Cellule Informatique, Administration Générale), avec prise en charge atomique, transferts avec acceptation, demandes de vérification auprès des enseignants, messagerie interne et notifications in-app.

## Architecture technique

- **Frontend** : React 19, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS v4.
- **Backend** : Node.js, Express, TypeScript, Zod, Helmet, CORS strict, Rate Limiting, OpenAPI (`/api/docs`).
- **Base de données** : PostgreSQL avec **Drizzle ORM** (`src/db/schema.ts`, `src/db/drizzle.config.ts`). *(Note : l'hébergement Cloud SQL dans AI Studio utilise Drizzle ORM sur PostgreSQL).*
- **Authentification** : Identifiants universitaires (hachage `scrypt` + JWT en mémoire + cookie `HttpOnly` de rafraîchissement), activation étudiante via `student_registry`, et compatibilité Firebase Auth (`signInWithPopup` + vérification serveur `verifyIdToken`).
- **Stockage des pièces jointes** : Interface de stockage abstraite (`StorageProvider`) sur disque local (`./uploads`), formats `PDF`, `JPG`, `PNG`, max 5 Mo.

## Démarrage rapide (local ou Cloud SQL)

### 1. Variables d'environnement

Copiez `.env.example` vers `.env` et renseignez `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`.

Pour un démarrage local avec Docker :
```bash
docker compose up -d
```

### 2. Installation, schéma et données de démonstration

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
npm run db:seed
```

### 3. Lancer l'application et les tests

```bash
npm run dev      # Lance le serveur API + Vite sur http://localhost:3000
npm test         # Exécute les tests unitaires et d'intégration (Vitest)
npm run lint     # Vérification TypeScript
npm run build    # Build de production Vite
```

Documentation API interactive (Swagger UI) : `/api/docs`

## Comptes de démonstration (développement uniquement)

Mot de passe unique pour tous les comptes de démonstration : **`Demo2026!`**

| Rôle | Service / Département | Identifiant (`login`) |
|---|---|---|
| Étudiant (activé) | Département d'Informatique | `20260001` |
| Étudiant (activé) | Département de Mathématiques | `20260002` |
| Étudiant (activé) | Département de Physique | `20260003` |
| Étudiants à activer | Registre (`student_registry`) | `20260011` à `20260030` |
| Admin Département Info | Département d'Informatique | `admin.info` |
| Sous-traitant Info | Département d'Informatique | `sub.info` |
| Enseignant Info | Département d'Informatique | `prof.dupont` |
| Admin Département Math | Département de Mathématiques | `admin.math` |
| Enseignant Math | Département de Mathématiques | `prof.bernard` |
| Admin Département Phys | Département de Physique | `admin.phys` |
| Enseignant Phys | Département de Physique | `prof.robert` |
| Admin Scolarité | Scolarité Centrale | `admin.scolarite` |
| Sous-traitant Scolarité | Scolarité Centrale | `sub.scolarite` |
| Admin Cellule IT | Cellule Informatique | `admin.it` |
| Sous-traitant IT | Cellule Informatique | `sub.it` |
| Admin Administration | Administration Générale | `admin.administration` |
| Sous-traitant Administration | Administration Générale | `sub.administration` |

## Documentation complémentaire

- Diagramme Entité-Association : `docs/erd.md`
- Hypothèses d'architecture : `docs/ASSUMPTIONS.md`
