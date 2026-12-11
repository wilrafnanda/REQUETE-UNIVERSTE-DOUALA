import type { EntityKind, RequestStatus, UserKind } from './types.ts';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  SUBMITTED: 'Soumise',
  ROUTED: 'Transmise au service',
  IN_PROGRESS: 'En cours de traitement',
  PENDING_TRANSFER: 'Transfert en attente',
  IN_VALIDATION: 'En validation (Administration)',
  PROCESSED: 'Traitée',
  CLOSED: 'Clôturée',
  REJECTED: 'Rejetée',
  WAITING_STUDENT: 'Complément attendu',
};

export const USER_KIND_LABELS: Record<UserKind, string> = {
  STUDENT: 'Étudiant',
  ENTITY_ADMIN: 'Administrateur de service',
  SUBCONTRACTOR: 'Gestionnaire / Sous-traitant',
  TEACHER: 'Enseignant',
};

export const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  DEPARTMENT: 'Département',
  SCOLARITE: 'Scolarité',
  IT_UNIT: 'Cellule informatique',
  ADMINISTRATION: 'Administration',
};

export const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Requête soumise',
  ROUTED: 'Routage automatique effectué',
  TAKEN: 'Prise en charge par un agent',
  PROCESSED: 'Réponse enregistrée',
  SENT_FOR_VALIDATION: 'Envoyée pour validation administrative',
  VALIDATED: 'Validée par l’Administration Générale',
  REJECTED: 'Requête rejetée',
  CLOSED: 'Requête clôturée',
  TRANSFER_REQUESTED: 'Demande de transfert initiée',
  TRANSFER_ACCEPTED: 'Transfert accepté',
  TRANSFER_REFUSED: 'Transfert refusé',
  TRANSFER_CANCELLED: 'Transfert annulé',
  VERIFICATION_REQUESTED: 'Vérification enseignant demandée',
  VERIFICATION_ANSWERED: 'Réponse de vérification reçue',
  COMPLEMENT_REQUESTED: 'Complément demandé à l’étudiant',
  STUDENT_COMPLEMENT_REPLIED: 'Complément fourni par l’étudiant',
  ATTACHMENT_ADDED: 'Pièce jointe ajoutée',
};

export const TRANSFER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  ACCEPTED: 'Accepté',
  REFUSED: 'Refusé',
  CANCELLED: 'Annulé',
};

export function formatDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
  }).format(new Date(iso));
}
