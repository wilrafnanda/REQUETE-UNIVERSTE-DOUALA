import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  timestamp,
  integer,
  jsonb,
  doublePrecision,
  primaryKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enums
export const entityKindEnum = pgEnum('entity_kind', [
  'DEPARTMENT',
  'SCOLARITE',
  'IT_UNIT',
  'ADMINISTRATION',
]);

export const userKindEnum = pgEnum('user_kind', [
  'STUDENT',
  'ENTITY_ADMIN',
  'SUBCONTRACTOR',
  'TEACHER',
]);

export const requestTargetKindEnum = pgEnum('request_target_kind', [
  'DEPARTMENT_OF_STUDENT',
  'ENTITY',
]);

export const requestStatusEnum = pgEnum('request_status', [
  'SUBMITTED',
  'ROUTED',
  'IN_PROGRESS',
  'PENDING_TRANSFER',
  'IN_VALIDATION',
  'PROCESSED',
  'CLOSED',
  'REJECTED',
  'WAITING_STUDENT',
]);

export const attachmentVisibilityEnum = pgEnum('attachment_visibility', [
  'INTERNAL',
  'STUDENT',
]);

export const transferStatusEnum = pgEnum('transfer_status', [
  'PENDING',
  'ACCEPTED',
  'REFUSED',
  'CANCELLED',
]);

export const studentMessageDirectionEnum = pgEnum('student_message_direction', [
  'TO_STUDENT',
  'FROM_STUDENT',
]);

export const verificationStatusEnum = pgEnum('verification_status', [
  'PENDING',
  'ANSWERED',
  'CANCELLED',
]);

export const verificationOutcomeEnum = pgEnum('verification_outcome', [
  'CONFIRMED',
  'TO_CORRECT',
]);

// 1. Entities (Departments, Scolarite, IT Unit, Administration)
export const entities = pgTable('entities', {
  id: uuid('id').defaultRandom().primaryKey(),
  kind: entityKindEnum('kind').notNull(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Programs (Filieres belonging to departments)
export const programs = pgTable(
  'programs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_programs_department_id').on(table.departmentId),
    uniqueIndex('uq_programs_dept_code').on(table.departmentId, table.code),
  ],
);

// 3. Student Registry (Pre-existing university database)
export const studentRegistry = pgTable(
  'student_registry',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matricule: text('matricule').notNull().unique(),
    lastName: text('last_name').notNull(),
    firstName: text('first_name').notNull(),
    birthDate: text('birth_date'),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'restrict' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    academicYear: text('academic_year').notNull(),
    isActivated: boolean('is_activated').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_student_registry_department_id').on(table.departmentId),
    index('idx_student_registry_program_id').on(table.programId),
  ],
);

// 4. Users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').unique(),
    email: text('email'),
    kind: userKindEnum('kind').notNull(),
    login: text('login').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    entityId: uuid('entity_id').references(() => entities.id, {
      onDelete: 'set null',
    }),
    studentRegistryId: uuid('student_registry_id')
      .unique()
      .references(() => studentRegistry.id, { onDelete: 'set null' }),
    parentAdminId: uuid('parent_admin_id'),
    jobTitle: text('job_title'),
    isActive: boolean('is_active').default(true).notNull(),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_entity_id').on(table.entityId),
    index('idx_users_kind').on(table.kind),
    index('idx_users_parent_admin_id').on(table.parentAdminId),
  ],
);

// 5. Request Types (Data-driven routing & validation config)
export const requestTypes = pgTable(
  'request_types',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    labelFr: text('label_fr').notNull(),
    descriptionFr: text('description_fr'),
    targetKind: requestTargetKindEnum('target_kind').notNull(),
    targetEntityId: uuid('target_entity_id').references(() => entities.id, {
      onDelete: 'set null',
    }),
    requiresValidation: boolean('requires_validation').default(false).notNull(),
    detailsSchema: jsonb('details_schema').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_request_types_target_entity_id').on(table.targetEntityId)],
);

// 6. Requests
export const requests = pgTable(
  'requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reference: text('reference').notNull().unique(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'restrict' }),
    typeId: uuid('type_id')
      .notNull()
      .references(() => requestTypes.id, { onDelete: 'restrict' }),
    subject: text('subject').notNull(),
    description: text('description').notNull(),
    details: jsonb('details').notNull(),
    status: requestStatusEnum('status').notNull(),
    currentEntityId: uuid('current_entity_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'restrict' }),
    assigneeId: uuid('assignee_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    validationRequired: boolean('validation_required').default(false).notNull(),
    validatedBy: uuid('validated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    validatedAt: timestamp('validated_at'),
    responseText: text('response_text'),
    rejectionReason: text('rejection_reason'),
    closedAt: timestamp('closed_at'),
    version: integer('version').default(1).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_requests_student_id').on(table.studentId),
    index('idx_requests_department_id').on(table.departmentId),
    index('idx_requests_type_id').on(table.typeId),
    index('idx_requests_status').on(table.status),
    index('idx_requests_current_entity_id').on(table.currentEntityId),
    index('idx_requests_assignee_id').on(table.assigneeId),
    index('idx_requests_created_at').on(table.createdAt),
  ],
);

// 7. Request Attachments
export const requestAttachments = pgTable(
  'request_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    originalName: text('original_name').notNull(),
    storedPath: text('stored_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    visibility: attachmentVisibilityEnum('visibility').notNull(),
    verificationId: uuid('verification_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_request_attachments_request_id').on(table.requestId),
    index('idx_request_attachments_uploaded_by').on(table.uploadedBy),
  ],
);

// 8. Request Events (Full Audit Trail)
export const requestEvents = pgTable(
  'request_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    eventType: text('event_type').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    payload: jsonb('payload').default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_request_events_request_id').on(table.requestId),
    index('idx_request_events_actor_id').on(table.actorId),
    index('idx_request_events_created_at').on(table.createdAt),
  ],
);

// 9. Request Transfers
export const requestTransfers = pgTable(
  'request_transfers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    fromEntityId: uuid('from_entity_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'restrict' }),
    fromUserId: uuid('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    toEntityId: uuid('to_entity_id')
      .notNull()
      .references(() => entities.id, { onDelete: 'restrict' }),
    toUserId: uuid('to_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    previousStatus: text('previous_status').notNull(),
    previousAssigneeId: uuid('previous_assignee_id'),
    reason: text('reason').notNull(),
    status: transferStatusEnum('status').notNull(),
    resolutionReason: text('resolution_reason'),
    resolvedBy: uuid('resolved_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_request_transfers_request_id').on(table.requestId),
    index('idx_request_transfers_from_entity_id').on(table.fromEntityId),
    index('idx_request_transfers_to_entity_id').on(table.toEntityId),
    index('idx_request_transfers_to_user_id').on(table.toUserId),
    index('idx_request_transfers_status').on(table.status),
  ],
);

// 10. Request Comments (Internal-only thread)
export const requestComments = pgTable(
  'request_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_request_comments_request_id').on(table.requestId),
    index('idx_request_comments_author_id').on(table.authorId),
  ],
);

// 11. Student Messages (Complement requests & student replies)
export const studentMessages = pgTable(
  'student_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    direction: studentMessageDirectionEnum('direction').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_student_messages_request_id').on(table.requestId),
    index('idx_student_messages_author_id').on(table.authorId),
  ],
);

// 12. Verification Requests (Teacher R3 workflows)
export const verificationRequests = pgTable(
  'verification_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id, { onDelete: 'cascade' }),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    teacherId: uuid('teacher_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    question: text('question').notNull(),
    dueDate: timestamp('due_date').notNull(),
    status: verificationStatusEnum('status').notNull(),
    outcome: verificationOutcomeEnum('outcome'),
    proposedMark: doublePrecision('proposed_mark'),
    justification: text('justification'),
    answeredAt: timestamp('answered_at'),
    reminderSentAt: timestamp('reminder_sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_verification_requests_request_id').on(table.requestId),
    index('idx_verification_requests_teacher_id').on(table.teacherId),
    index('idx_verification_requests_requested_by').on(table.requestedBy),
    index('idx_verification_requests_status').on(table.status),
    index('idx_verification_requests_due_date').on(table.dueDate),
  ],
);

// 13. Conversations (General internal messaging)
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subject: text('subject').notNull(),
    requestId: uuid('request_id').references(() => requests.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_conversations_request_id').on(table.requestId),
    index('idx_conversations_created_by').on(table.createdBy),
  ],
);

// 14. Conversation Participants
export const conversationParticipants = pgTable(
  'conversation_participants',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index('idx_conv_participants_user_id').on(table.userId),
  ],
);

// 15. Messages
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_messages_conversation_id').on(table.conversationId),
    index('idx_messages_sender_id').on(table.senderId),
    index('idx_messages_created_at').on(table.createdAt),
  ],
);

// 16. Notifications (In-app only)
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    requestId: uuid('request_id').references(() => requests.id, {
      onDelete: 'cascade',
    }),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_user_id').on(table.userId),
    index('idx_notifications_read_at').on(table.readAt),
    index('idx_notifications_created_at').on(table.createdAt),
  ],
);

// 17. App Settings (Feature flags)
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const entitiesRelations = relations(entities, ({ many }) => ({
  programs: many(programs),
  users: many(users),
}));

export const programsRelations = relations(programs, ({ one }) => ({
  department: one(entities, {
    fields: [programs.departmentId],
    references: [entities.id],
  }),
}));

export const studentRegistryRelations = relations(studentRegistry, ({ one }) => ({
  department: one(entities, {
    fields: [studentRegistry.departmentId],
    references: [entities.id],
  }),
  program: one(programs, {
    fields: [studentRegistry.programId],
    references: [programs.id],
  }),
}));

export const usersRelations = relations(users, ({ one }) => ({
  entity: one(entities, {
    fields: [users.entityId],
    references: [entities.id],
  }),
  studentProfile: one(studentRegistry, {
    fields: [users.studentRegistryId],
    references: [studentRegistry.id],
  }),
}));
