export type EntityKind = 'DEPARTMENT' | 'SCOLARITE' | 'IT_UNIT' | 'ADMINISTRATION';
export type UserKind = 'STUDENT' | 'ENTITY_ADMIN' | 'SUBCONTRACTOR' | 'TEACHER';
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

export interface StudentInfo {
  matricule: string;
  firstName: string;
  lastName: string;
  academicYear: string;
  departmentName: string;
  programName: string;
}

export interface UserProfile {
  id: string;
  login: string;
  displayName: string;
  kind: UserKind;
  entityId: string | null;
  entityKind: EntityKind | null;
  entityName: string | null;
  studentRegistryId: string | null;
  isActive: boolean;
  studentInfo?: StudentInfo | null;
}

export interface EntityItem {
  id: string;
  kind: EntityKind;
  name: string;
  code: string;
  isActive: boolean;
}

export interface RequestTypeField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'textarea';
  required: boolean;
  options?: string[];
}

export interface RequestTypeItem {
  id: string;
  code: string;
  labelFr: string;
  descriptionFr: string | null;
  targetKind: 'DEPARTMENT_OF_STUDENT' | 'ENTITY';
  targetEntityId: string | null;
  targetEntityName: string | null;
  requiresValidation: boolean;
  detailsSchema: { fields: RequestTypeField[] };
  isActive: boolean;
}

export interface RequestSummary {
  id: string;
  reference: string;
  subject: string;
  status: RequestStatus;
  validationRequired: boolean;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  typeCode: string;
  typeLabelFr: string;
  studentId: string;
  studentName: string;
  studentLogin: string;
  departmentId: string;
  departmentName: string;
  currentEntityId: string;
  currentEntityName: string;
  assigneeId: string | null;
  assigneeName: string | null;
}

export interface RequestAttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  visibility: 'INTERNAL' | 'STUDENT';
  uploadedBy: string;
  uploaderName: string;
  createdAt: string;
}

export interface RequestEventItem {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
  actorName: string;
  actorKind: UserKind;
}

export interface RequestCommentItem {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorKind: UserKind;
}

export interface StudentMessageItem {
  id: string;
  body: string;
  direction: 'TO_STUDENT' | 'FROM_STUDENT';
  createdAt: string;
  authorName: string;
  authorKind: UserKind;
}

export interface VerificationItem {
  id: string;
  requestId: string;
  requestReference?: string;
  requestSubject?: string;
  requestDetails?: Record<string, unknown>;
  requestStatus?: RequestStatus;
  typeCode?: string;
  studentName?: string;
  studentLogin?: string;
  requestedBy?: string;
  requestedByName?: string;
  teacherId: string;
  teacherName: string;
  question: string;
  dueDate: string;
  status: 'PENDING' | 'ANSWERED' | 'CANCELLED';
  outcome: 'CONFIRMED' | 'TO_CORRECT' | null;
  proposedMark: number | null;
  justification: string | null;
  answeredAt: string | null;
  createdAt: string;
  isOverdue?: boolean;
}

export interface TransferItem {
  id: string;
  requestId: string;
  requestReference?: string;
  requestSubject?: string;
  fromEntityId: string;
  fromEntityName?: string;
  fromUserId: string;
  fromUserName?: string;
  toEntityId: string;
  toEntityName?: string;
  toUserId: string | null;
  toUserName?: string | null;
  reason: string;
  status: 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'CANCELLED';
  resolutionReason: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface RequestDetail extends RequestSummary {
  description: string;
  details: Record<string, unknown>;
  responseText: string | null;
  rejectionReason: string | null;
  validatedAt: string | null;
  student: { id: string; displayName: string; login: string } | null;
  department: { id: string; name: string } | null;
  currentEntity: { id: string; name: string; kind: EntityKind } | null;
  assignee: { id: string; displayName: string; kind: UserKind } | null;
  attachments: RequestAttachmentItem[];
  events: RequestEventItem[];
  transfers: TransferItem[];
  studentMessages: StudentMessageItem[];
  internalComments: RequestCommentItem[];
  verifications: VerificationItem[];
}

export interface DirectoryUser {
  id: string;
  displayName: string;
  login: string;
  kind: UserKind;
  jobTitle: string | null;
  entityId: string | null;
  entityName: string | null;
  entityKind: EntityKind | null;
}

export interface ConversationSummary {
  id: string;
  subject: string;
  requestId: string | null;
  requestReference: string | null;
  createdAt: string;
  updatedAt: string;
  unreadCount: number;
  participants: Array<{
    userId: string;
    displayName: string;
    kind: UserKind;
    entityName: string | null;
  }>;
  lastMessage: {
    id: string;
    body: string;
    createdAt: string;
    senderId: string;
  } | null;
}

export interface ConversationDetail {
  id: string;
  subject: string;
  requestId: string | null;
  requestReference: string | null;
  createdAt: string;
  participants: Array<{
    userId: string;
    displayName: string;
    kind: UserKind;
    entityName: string | null;
  }>;
  messages: Array<{
    id: string;
    senderId: string;
    senderName: string;
    senderKind: UserKind;
    body: string;
    createdAt: string;
  }>;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  requestId: string | null;
  conversationId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface StatsOverview {
  totalRequests: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  avgProcessingHours: number;
  overdueVerifications: number;
  pendingTransfersIncoming: number;
  assignedToMe: number;
}

export interface AppSettings {
  ENABLE_REJECTION: boolean;
  ENABLE_STUDENT_COMPLEMENT: boolean;
}
