export type EntityKind = 'DEPARTMENT' | 'SCOLARITE' | 'IT_UNIT' | 'ADMINISTRATION';
export type UserKind = 'STUDENT' | 'ENTITY_ADMIN' | 'SUBCONTRACTOR' | 'TEACHER';
export type RequestTargetKind = 'DEPARTMENT_OF_STUDENT' | 'ENTITY';
export type RequestStatus =
  | 'SUBMITTED'
  | 'ROUTED'
  | 'IN_PROGRESS'
  | 'PENDING_TRANSFER'
  | 'IN_VALIDATION'
  | 'PROCESSED'
  | 'CLOSED'
  | 'REJECTED'
  | 'WAITING_STUDENT';

export type TransferStatus = 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'CANCELLED';
export type VerificationStatus = 'PENDING' | 'ANSWERED' | 'CANCELLED';
export type VerificationOutcome = 'CONFIRMED' | 'TO_CORRECT';
export type AttachmentVisibility = 'INTERNAL' | 'STUDENT';

export interface AuthUser {
  id: string;
  login: string;
  displayName: string;
  kind: UserKind;
  entityId: string | null;
  entityKind: EntityKind | null;
  entityName: string | null;
  studentRegistryId: string | null;
  isActive: boolean;
}
