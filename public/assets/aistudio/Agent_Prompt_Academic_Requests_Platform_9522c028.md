# MASTER PROMPT: Academic Request Management Platform (React + Database)

You are a senior full-stack engineer. Build a complete, working web platform for processing academic administrative requests in a university. Deliver the database schema, the backend API, the React frontend, seed data, and documentation. Work in milestones (section 14), run the code and tests after each milestone, and do not stop until every acceptance criterion in section 15 passes.

All user-facing text in the interface must be in **French**. Code, comments, table names and API routes must be in **English**.

---

## 1. Purpose

Students submit administrative requests. The system automatically routes each request to the competent service according to its type. Internal actors can process, transfer, validate and discuss requests. Students can only submit requests and follow their status. All notifications are delivered inside the application (no e-mail, no SMS).

## 2. Recommended technology stack

Use this stack unless you have a strong, documented reason to change it.

- **Frontend:** React 18 + Vite + TypeScript, React Router, TanStack Query, React Hook Form + Zod, Tailwind CSS.
- **Backend:** Node.js + Express (or NestJS) + TypeScript, Zod validation.
- **Database:** PostgreSQL with Prisma ORM (migrations + seed script).
- **Auth:** JWT access token + refresh token (httpOnly cookie), password hashing with bcrypt or argon2.
- **Files:** local disk storage behind a storage interface (so it can move to S3 later); max 5 MB per file; allow PDF, JPG, PNG.
- **Infra:** `docker-compose.yml` with PostgreSQL, `.env.example`, one-command startup.
- **Tests:** Vitest/Jest for backend business rules, React Testing Library for key screens, one Playwright (or Cypress) end-to-end test of the main flow.

## 3. Actors and roles

| Code | Actor | Notes |
|---|---|---|
| AC1 | Student | Belongs to one department. Can only submit and follow requests. |
| AC2 | Department | Many departments; each student belongs to exactly one. Has an entity admin, subcontractors and teachers. |
| AC3 | Scolarité (registrar) | Single entity. |
| AC4 | Cellule informatique (IT unit) | Single entity. |
| AC5 | Administration | Single entity. Validates certain requests. |
| AC6 | Teacher | Created by a department admin. Limited rights. |

Internal user kinds to implement in the data model:
- `STUDENT`
- `ENTITY_ADMIN` (one or more per entity)
- `SUBCONTRACTOR` (created by an entity admin; same processing role as the entity, but cannot create other accounts)
- `TEACHER` (belongs to a department; limited rights)

## 4. Request types and routing

Routing must be **data-driven** (stored in a `request_types` table, editable by an Administration admin), not hard-coded.

| Code | Label (French) | Initial recipient | Type-specific fields |
|---|---|---|---|
| R1 | Obtenir un certificat de scolarité | Scolarité | academic year, number of copies, purpose |
| R2 | Réception des effets académiques | Student's department | document type (transcript, diploma, etc.), academic year |
| R3 | Manque ou erreur de note de CC | Student's department (then teacher if needed) | course/UE, session, mark shown (nullable), mark claimed (nullable) |
| R4 | Erreur de noms | Cellule informatique | current name as recorded, correct name |
| R5 | Changement de filière | Cellule informatique | current filière, requested filière, reason |
| R6 | Autre | Student's department | free subject and description |

Each type has a `requires_validation` flag (default `false` for all; R5 is the likely first candidate). The list of requests needing validation by the Administration is **not yet defined**, so it must be configurable at runtime. Store type-specific fields as validated JSON (`details`) with a Zod schema per type.

**Routing rule:** when a request is created, set `current_entity` from the type. If the target is "student's department", use the department of the student. A student can never see or target another department.

## 5. Business rules (must be enforced server-side)

- **RG1** Only students can create requests. The type determines the route automatically.
- **RG2** Requests aimed at a department go only to the student's own department.
- **RG3** Students can only: create requests, list and view their own requests, see their status history and student-visible messages, add attachments to their own request, and read their own notifications. They cannot message internal actors freely and cannot transfer.
- **RG4** All non-student actors can communicate with each other (internal messaging, see section 9).
- **RG5** All non-student actors can transfer a request to another entity or user (see transfer flow, section 8).
- **RG6** Each entity (each department, Scolarité, Cellule informatique, Administration) has at least one entity admin who can create subcontractor accounts. For Scolarité, Cellule informatique and Administration, subcontractors have the same processing rights as the entity. Subcontractors cannot create accounts.
- **RG7** Only a department entity admin can create teacher accounts (name, login, initial password, role, job = "teaching"). Teachers have **fewer** rights than the department admin: they cannot create accounts, cannot manage the entity, and only see requests transferred to them or verification requests addressed to them. Department users can message teachers and send them verification requests.
- **RG8** The Administration validates requests whose type has `requires_validation = true`. It can also receive requests by transfer.
- **RG9** Every status change, transfer, message addressed to a user, and verification request creates an in-app notification for the right recipient(s).
- **RG10** Students can attach documents when creating a request and later while the request is open. Internal actors can attach documents to a student-visible response.
- **RG11** The student database already exists. A student account can be activated only if the student's matricule is found in the `student_registry` table. Students are never created manually by departments.

## 6. Permissions matrix

| Action | Student | Dept admin | Dept subcontractor | Scolarité (admin + sub) | IT unit (admin + sub) | Administration (admin + sub) | Teacher |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Create request | yes | no | no | no | no | no | no |
| View own / assigned requests | own | entity | entity | entity | entity | entity | assigned only |
| Process request | no | yes | yes | yes | yes | yes | only verification requests / transferred R3 |
| Transfer request | no | yes | yes | yes | yes | yes | yes |
| Internal messaging | no | yes | yes | yes | yes | yes | yes |
| Validate request | no | no | no | no | no | yes (admin and sub) | no |
| Create subcontractors | no | yes | no | admin only | admin only | admin only | no |
| Create teachers | no | yes | no | no | no | no | no |
| Edit routing / validation flags | no | no | no | no | no | admin only | no |
| Import/refresh student registry | no | no | no | no | admin only | no | no |

Implement this as a central policy module (for example `can(user, action, resource)`) used by every endpoint, and cover it with unit tests. Never rely on the frontend to enforce permissions.

## 7. Request lifecycle

Statuses (enum `RequestStatus`):

`SUBMITTED` → `ROUTED` → `IN_PROGRESS` → (`PENDING_TRANSFER` while a transfer waits for acceptance) → (`IN_VALIDATION` if required) → `PROCESSED` → `CLOSED`

Additional optional statuses, behind configuration flags, because the decisions are still open:
- `REJECTED` (with mandatory reason), flag `ENABLE_REJECTION`.
- `WAITING_STUDENT` (an actor asks the student for a missing document), flag `ENABLE_STUDENT_COMPLEMENT`. When enabled, the student can reply to a complement request, in a limited, student-visible thread only.

Rules:
- Creation sets `SUBMITTED`, then the routing service immediately sets `ROUTED` and notifies the recipient entity.
- The first agent who takes charge sets `IN_PROGRESS` and becomes the assignee.
- Only valid transitions are allowed; invalid ones return HTTP 409. Put the state machine in one module with tests.
- When closing, the student is notified in the app and sees the response text and attachments.
- Every transition writes a row to `request_events` (who, when, from/to status, comment).

## 8. Transfer flow

Implement transfer **with acceptance**:

1. An internal actor opens a request and clicks **Transférer**, chooses a target entity (and optionally a specific user in it) and enters a mandatory reason.
2. A `request_transfers` row is created with status `PENDING`; the request status becomes `PENDING_TRANSFER`; the target entity (or user) is notified.
3. The target accepts: the request moves to the target entity, status returns to `IN_PROGRESS` or `ROUTED`, history is updated, the sender is notified.
4. The target refuses with a mandatory reason: the request goes back to the sender, the sender is notified.
5. A pending transfer can be cancelled by the sender.
6. Teachers can transfer back to their department only.

Each entity has a **shared queue**: any agent of the entity sees its requests and can "take charge" (assignment is atomic; two agents cannot take the same request, use a transaction or optimistic locking).

## 9. Communication

Build three mechanisms.

**9.1 Internal thread per request (visible to internal actors only, never to the student).** Comments with author, timestamp, optional attachments.

**9.2 General internal messaging.** Conversations between any non-student users, with subject, participants, unread counts, optional link to a request. Teachers can message their department users and vice versa.

**9.3 Structured verification request (for teachers, mainly R3).** A department user creates a verification request linked to an R3 request, addressed to a teacher, with: question, due date, and attachments. The teacher answers with a form: outcome (`CONFIRMED` or `TO_CORRECT`), proposed mark (nullable), justification, optional attachment. The department user is notified and records the final response to the student. Overdue verification requests are highlighted, and a reminder notification is created when the due date passes (scheduled job).

**9.4 Notifications.** In-app only: a bell with unread count, a list page with mark-as-read and mark-all-read, each notification linking to the request or conversation. Start with polling every 20 seconds; structure the code so it can switch to Server-Sent Events later.

## 10. Database design

Use PostgreSQL and Prisma. Use UUID primary keys, `created_at` / `updated_at` on every table, foreign keys with sensible `ON DELETE` rules, unique constraints and indexes on every foreign key and on filter columns (`status`, `current_entity_id`, `student_id`, `created_at`). Use soft deactivation (`is_active`) for users instead of deleting them.

Tables (adapt names if needed, but keep the structure):

- `entities` (id, kind enum: DEPARTMENT | SCOLARITE | IT_UNIT | ADMINISTRATION, name, code, is_active)
- `programs` (id, name, department_id) for filières
- `student_registry` (id, matricule UNIQUE, last_name, first_name, birth_date nullable, department_id, program_id, academic_year, is_activated)
- `users` (id, kind enum: STUDENT | ENTITY_ADMIN | SUBCONTRACTOR | TEACHER, login UNIQUE, password_hash, display_name, entity_id nullable, student_registry_id nullable UNIQUE, parent_admin_id nullable, job_title nullable, is_active, last_login_at)
- `request_types` (id, code UNIQUE R1..R6, label_fr, target_kind: DEPARTMENT_OF_STUDENT | ENTITY, target_entity_id nullable, requires_validation boolean, details_schema JSON, is_active)
- `requests` (id, reference UNIQUE human-readable such as REQ-2026-000123, student_id, department_id, type_id, subject, description, details JSON, status enum, current_entity_id, assignee_id nullable, validation_required boolean, response_text nullable, closed_at nullable)
- `request_attachments` (id, request_id, uploaded_by, original_name, stored_path, mime_type, size_bytes, visibility: INTERNAL | STUDENT)
- `request_events` (id, request_id, actor_id, event_type, from_status, to_status, payload JSON, created_at) as the full audit history
- `request_transfers` (id, request_id, from_entity_id, from_user_id, to_entity_id, to_user_id nullable, reason, status: PENDING | ACCEPTED | REFUSED | CANCELLED, resolution_reason nullable, resolved_by nullable, resolved_at nullable)
- `request_comments` (id, request_id, author_id, body, created_at) for the internal thread
- `student_messages` (id, request_id, author_id, body, direction, created_at) for student-visible replies and complement requests
- `verification_requests` (id, request_id, requested_by, teacher_id, question, due_date, status: PENDING | ANSWERED | CANCELLED, outcome nullable, proposed_mark nullable, justification nullable, answered_at nullable)
- `conversations` (id, subject, request_id nullable, created_by)
- `conversation_participants` (conversation_id, user_id, last_read_at)
- `messages` (id, conversation_id, sender_id, body, created_at)
- `notifications` (id, user_id, type, title, body, request_id nullable, conversation_id nullable, read_at nullable)
- `app_settings` (key, value JSON) for feature flags (`ENABLE_REJECTION`, `ENABLE_STUDENT_COMPLEMENT`)

Provide a Prisma schema, an initial migration, and an ER diagram in `docs/erd.md` (Mermaid).

## 11. Backend API

REST, JSON, versioned under `/api/v1`, with consistent error format `{ "error": { "code", "message", "details" } }`, pagination (`page`, `pageSize`) and filters on list endpoints. Document it with OpenAPI (Swagger UI at `/api/docs`).

- **Auth:** `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/activate-student` (matricule check, then the student sets a password), `POST /auth/change-password`.
- **Requests:** `POST /requests`, `GET /requests` (role-scoped), `GET /requests/:id`, `POST /requests/:id/take`, `POST /requests/:id/respond`, `POST /requests/:id/validate`, `POST /requests/:id/reject` (flag), `POST /requests/:id/close`, `GET /requests/:id/events`.
- **Attachments:** `POST /requests/:id/attachments`, `GET /attachments/:id` (permission-checked download).
- **Transfers:** `POST /requests/:id/transfers`, `POST /transfers/:id/accept`, `POST /transfers/:id/refuse`, `POST /transfers/:id/cancel`.
- **Internal thread:** `GET/POST /requests/:id/comments`.
- **Student replies (flag):** `GET/POST /requests/:id/student-messages`.
- **Verification:** `POST /requests/:id/verifications`, `GET /verifications` (for the teacher), `POST /verifications/:id/answer`.
- **Messaging:** `GET/POST /conversations`, `GET/POST /conversations/:id/messages`, `POST /conversations/:id/read`, `GET /users/directory` (non-student users only).
- **Accounts:** `GET/POST /entities/:id/subcontractors`, `POST /departments/:id/teachers`, `PATCH /users/:id` (activate/deactivate, reset password).
- **Admin config:** `GET/PATCH /request-types/:id` (target, `requires_validation`), `POST /student-registry/import` (CSV, IT unit admin), `GET/PATCH /settings`.
- **Dashboards:** `GET /stats/overview` (counts per status, per type, average processing time, overdue items), scoped to the user's entity.
- **Notifications:** `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`.

Security requirements: rate limiting on login, helmet, strict CORS, input validation on every endpoint, authorization check on every resource access (prevent reading another student's request by guessing an ID), upload type and size validation, no secrets in the repository.

## 12. Frontend (React)

Layout: responsive, mobile-friendly, French, with a sidebar per role, top bar with the notification bell and user menu, toasts for feedback, loading and empty states, and form validation messages in French.

**Student screens**
- Login and first-time activation (matricule, then password).
- Dashboard: counts and latest requests.
- New request: step 1 choose type (R1 to R6), step 2 type-specific form with attachments, step 3 confirmation. Show which service will receive it.
- My requests: filterable list with status badges.
- Request detail: timeline of status changes, student-visible response, attachments, complement reply (if flag enabled).
- Notifications.

**Internal screens (all non-student actors)**
- Dashboard: counters per status, overdue items, requests waiting for me, pending transfers to accept.
- Entity queue: filter by status, type, date, assignee; "Take charge" action.
- Request detail: student info, type-specific details, attachments, event timeline, internal thread, actions (take, transfer, validate, respond, close), verification requests panel.
- Transfer dialog and pending-transfer inbox (accept or refuse with reason).
- Internal messaging: conversation list, thread view, new conversation with a user directory search.
- Notifications.

**Teacher screens (restricted)**
- Assigned verification requests with due dates, the answer form, messaging with department users, and transferred R3 requests only.

**Admin screens**
- Subcontractor management (create, deactivate, reset password).
- Department admin only: teacher management.
- Administration admin only: routing and validation settings (which types require validation, target entity per type).
- IT unit admin only: student registry CSV import with a preview and error report.

Frontend architecture: feature-based folders, a typed API client generated from the OpenAPI spec or hand-written with Zod, route guards by role, a shared permission hook that mirrors server rules (for display only), accessible components (labels, keyboard navigation, focus states).

## 13. Seed data and demo accounts

The seed script must create, with documented passwords in the README (development only):
- Entities: 3 departments (for example Informatique, Mathématiques, Physique), Scolarité, Cellule informatique, Administration.
- 2 programs per department.
- For each entity: one admin and one subcontractor. For each department: 2 teachers.
- 30 registry students spread over the departments, 10 of them already activated.
- The six request types with the routing from section 4.
- 15 sample requests across all types and statuses, including one R3 with a pending verification request and one pending transfer.

## 14. Milestones

Complete in order, committing after each one, and run lint, type-check and tests each time.

1. Repository setup, docker-compose, Prisma schema, migrations, seed script, ER diagram.
2. Authentication, user model, policy module, student activation from the registry.
3. Request creation, routing service, state machine, events, attachments.
4. Queues, take charge, respond, validate, close, optional reject.
5. Transfers with acceptance.
6. Internal thread, internal messaging, verification requests for teachers.
7. Notifications (polling) and scheduled reminder job.
8. Account management (subcontractors, teachers), admin configuration, registry import, dashboards.
9. React frontend, screens by role, wired to the API.
10. Tests (unit, integration, one end-to-end), accessibility pass, README and API docs.

## 15. Acceptance criteria

The work is complete only when all of these are demonstrated and covered by tests:

1. A student activates an account with a registry matricule, submits one request of each type R1 to R6 with an attachment, and each lands in the correct entity (R2, R3, R6 in the student's own department only).
2. A student cannot read another student's request, cannot access any internal endpoint, and cannot see internal comments or internal messages.
3. A department user transfers an R3 to a teacher through a verification request; the teacher answers; the department closes the request; the student is notified and sees the response.
4. A transfer from the IT unit to the Administration can be accepted, refused (request returns to the sender with the reason) and cancelled.
5. A request type with `requires_validation = true` cannot reach `PROCESSED` without validation by the Administration; changing the flag in the admin screen takes effect immediately for new requests.
6. Entity admins create subcontractors who can process requests but cannot create accounts; a teacher cannot create accounts and sees only what is addressed to them; only a department admin can create teachers.
7. Two agents trying to take the same request at the same time: exactly one succeeds.
8. Every status change and transfer appears in the request history and triggers the right in-app notifications.
9. Invalid status transitions return 409, and unauthorized access returns 403, both tested.
10. `docker compose up` followed by the documented commands starts the database, API and frontend, runs migrations and the seed, and the README lets a new developer reach a working demo in under 10 minutes.

## 16. Working rules for you, the agent

- Ask no clarifying question unless blocked. Where this document leaves a point open, choose the simplest reasonable option, keep it configurable, and list every assumption in `docs/ASSUMPTIONS.md`.
- Do not hard-code routing, roles per user, or the validation list.
- Keep business logic in services, not in controllers or React components.
- Write clean, typed, documented code with small commits and meaningful messages.
- At the end, provide a summary of what was built, how to run it, demo credentials, and a list of known limitations and suggested next steps.

**Open decisions to keep configurable:** which requests need validation, whether rejection exists, whether students can answer complement requests, how students set their first password, and whether notifications later move from polling to real time.
