# Hypothèses d'architecture et choix d'implémentation

Ce document recense les décisions prises pour les points ouverts du cahier des charges.

1. **Base de données et ORM (Cloud SQL PostgreSQL + Drizzle ORM)** :
   - L'environnement Cloud SQL PostgreSQL est provisionné via Drizzle ORM (`drizzle-orm` + `pg`) avec connexion par paramètres structurés (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`) et sans Prisma afin de respecter les exigences d'intégration Cloud SQL de l'environnement d'exécution.
   - Les migrations/synchronisations de schéma s'appuient sur `drizzle-kit push` (`src/db/drizzle.config.ts`). Un fichier `docker-compose.yml` est également fourni pour un démarrage PostgreSQL local autonome hors Cloud SQL.

2. **Authentification double compatibilité** :
   - L'authentification principale utilise les identifiants universitaires (`login` + mot de passe haché par `scrypt`) avec jeton d'accès JWT en mémoire côté client (`Authorization: Bearer`) et cookie de rafraîchissement `HttpOnly; SameSite=None; Secure; Partitioned`.
   - L'intégration Firebase Auth (`signInWithPopup` + vérification serveur `verifyIdToken`) est également câblée conformément à l'infrastructure Cloud SQL : un utilisateur connecté avec Google peut lier ou utiliser un compte correspondant à son adresse email si enregistré.

3. **Activation du premier compte étudiant** :
   - Lors de l'activation (`POST /api/v1/auth/activate-student`), l'étudiant saisit son matricule présent dans `student_registry`, vérifie sa date de naissance si renseignée (optionnel si vide), puis choisit son mot de passe. Son `login` correspond à son matricule (modifiable ultérieurement si besoin, unique dans `users`).

4. **Drapeaux de configuration dynamiques (`app_settings`)** :
   - `ENABLE_REJECTION` (par défaut `true`) : active ou désactive la possibilité de rejeter une requête avec motif obligatoire.
   - `ENABLE_STUDENT_COMPLEMENT` (par défaut `true`) : active ou désactive le statut `WAITING_STUDENT` et le fil de réponse complémentaire visible par l'étudiant.
   - Le drapeau `requires_validation` de chaque `request_types` est modifiable à chaud par l'administrateur de l'Administration Générale et s'applique immédiatement aux nouvelles requêtes.

5. **Notifications et rappels** :
   - Polling HTTP toutes les 20 secondes sur `GET /api/v1/notifications`. L'architecture du service (`src/server/services/notification.service.ts`) isole la création et la diffusion des notifications afin de pouvoir basculer vers Server-Sent Events (SSE) sans modifier la logique métier.
   - Un job périodique (intervalle serveur toutes les 60 secondes + déclenchement manuel possible via l'API stats/admin) détecte les demandes de vérification échues (`due_date < NOW()` et `reminder_sent_at IS NULL`) et crée une notification de rappel pour l'enseignant et le demandeur.

6. **Stockage des pièces jointes** :
   - Interface de stockage abstraite (`src/server/services/storage.service.ts`) implémentée sur disque local (`./uploads`) avec confinement strict des chemins (`path.resolve`), validation MIME/extension (`PDF`, `JPG`, `PNG`) et limite stricte de 5 Mo par fichier.
