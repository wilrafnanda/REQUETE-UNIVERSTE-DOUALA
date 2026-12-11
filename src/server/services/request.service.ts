import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  entities,
  requestAttachments,
  requestComments,
  requestEvents,
  requestTransfers,
  requestTypes,
  requests,
  studentMessages,
  users,
  verificationRequests,
} from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import { can, type PolicyResource } from '../policy.ts';
import { assertValidTransition } from '../stateMachine.ts';
import type { AuthUser, RequestStatus } from '../types.ts';
import { validateRequestDetails } from '../utils/requestDetailsSchemas.ts';
import { getFeatureFlags } from './settings.service.ts';
import {
  createNotification,
  notifyEntityAgents,
} from './notification.service.ts';
import { storageService } from './storage.service.ts';

async function generateReference(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
): Promise<string> {
  const year = new Date().getFullYear();
  const countRes = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(requests);
  const seq = (countRes[0]?.count ?? 0) + 1;
  const randomSuffix = Math.floor(Math.random() * 90 + 10);
  // Deterministic readable reference with collision fallback
  const candidate = `REQ-${year}-${String(seq).padStart(6, '0')}`;
  const exists = await tx
    .select({ id: requests.id })
    .from(requests)
    .where(eq(requests.reference, candidate))
    .limit(1);
  if (exists.length === 0) return candidate;
  return `REQ-${year}-${String(seq).padStart(5, '0')}${randomSuffix}`;
}

async function buildPolicyResourceForRequest(
  user: AuthUser,
  reqRow: {
    id: string;
    studentId: string;
    departmentId: string;
    currentEntityId: string;
    assigneeId: string | null;
    status: string;
    typeCode: string;
  },
): Promise<PolicyResource> {
  let hasPendingTransferToEntity = false;
  let hasPendingTransferToUser = false;
  let hasVerificationForTeacher = false;

  if (user.kind !== 'STUDENT') {
    if (user.entityId) {
      const pendingTransfers = await db
        .select({
          id: requestTransfers.id,
          toEntityId: requestTransfers.toEntityId,
          toUserId: requestTransfers.toUserId,
        })
        .from(requestTransfers)
        .where(
          and(
            eq(requestTransfers.requestId, reqRow.id),
            eq(requestTransfers.status, 'PENDING'),
          ),
        );
      for (const t of pendingTransfers) {
        if (t.toEntityId === user.entityId) hasPendingTransferToEntity = true;
        if (t.toUserId === user.id) hasPendingTransferToUser = true;
      }
    }

    if (user.kind === 'TEACHER') {
      const verifs = await db
        .select({ id: verificationRequests.id })
        .from(verificationRequests)
        .where(
          and(
            eq(verificationRequests.requestId, reqRow.id),
            eq(verificationRequests.teacherId, user.id),
          ),
        )
        .limit(1);
      hasVerificationForTeacher = verifs.length > 0;
    }
  }

  const flags = await getFeatureFlags();

  return {
    studentId: reqRow.studentId,
    departmentId: reqRow.departmentId,
    currentEntityId: reqRow.currentEntityId,
    assigneeId: reqRow.assigneeId,
    status: reqRow.status,
    typeCode: reqRow.typeCode,
    hasPendingTransferToEntity,
    hasPendingTransferToUser,
    hasVerificationForTeacher,
    isStudentComplementEnabled: flags.ENABLE_STUDENT_COMPLEMENT,
  };
}

export async function fetchRequestWithType(requestId: string) {
  const rows = await db
    .select({
      id: requests.id,
      reference: requests.reference,
      studentId: requests.studentId,
      departmentId: requests.departmentId,
      typeId: requests.typeId,
      subject: requests.subject,
      description: requests.description,
      details: requests.details,
      status: requests.status,
      currentEntityId: requests.currentEntityId,
      assigneeId: requests.assigneeId,
      validationRequired: requests.validationRequired,
      validatedBy: requests.validatedBy,
      validatedAt: requests.validatedAt,
      responseText: requests.responseText,
      rejectionReason: requests.rejectionReason,
      closedAt: requests.closedAt,
      version: requests.version,
      createdAt: requests.createdAt,
      updatedAt: requests.updatedAt,
      typeCode: requestTypes.code,
      typeLabelFr: requestTypes.labelFr,
    })
    .from(requests)
    .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
    .where(eq(requests.id, requestId))
    .limit(1);

  return rows[0] ?? null;
}

export async function createRequest(
  user: AuthUser,
  input: {
    typeId: string;
    subject: string;
    description: string;
    details: Record<string, unknown>;
  },
) {
  if (!can(user, 'request:create')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Seuls les étudiants peuvent soumettre une nouvelle requête.',
    );
  }
  if (!user.entityId) {
    throw new AppError(
      400,
      'MISSING_DEPARTMENT',
      "L'étudiant n'est rattaché à aucun département.",
    );
  }

  const typeRows = await db
    .select()
    .from(requestTypes)
    .where(
      and(eq(requestTypes.id, input.typeId), eq(requestTypes.isActive, true)),
    )
    .limit(1);

  const reqType = typeRows[0];
  if (!reqType) {
    throw new AppError(404, 'REQUEST_TYPE_NOT_FOUND', 'Type de requête introuvable.');
  }

  const validatedDetails = validateRequestDetails(reqType.code, input.details);

  // Data-driven routing rule (RG2):
  // If DEPARTMENT_OF_STUDENT -> student's own department.
  // Else -> targetEntityId from request_types.
  let targetEntityId: string;
  if (reqType.targetKind === 'DEPARTMENT_OF_STUDENT') {
    targetEntityId = user.entityId;
  } else {
    if (!reqType.targetEntityId) {
      throw new AppError(
        500,
        'MISCONFIGURED_ROUTING',
        'Ce type de requête n’a pas de service destinataire configuré.',
      );
    }
    targetEntityId = reqType.targetEntityId;
  }

  const targetEntityRows = await db
    .select()
    .from(entities)
    .where(eq(entities.id, targetEntityId))
    .limit(1);
  const targetEntity = targetEntityRows[0];
  if (!targetEntity) {
    throw new AppError(500, 'TARGET_ENTITY_NOT_FOUND', 'Entité cible introuvable.');
  }

  const created = await db.transaction(async (tx) => {
    const reference = await generateReference(tx);
    const [inserted] = await tx
      .insert(requests)
      .values({
        reference,
        studentId: user.id,
        departmentId: user.entityId!,
        typeId: reqType.id,
        subject: input.subject.trim(),
        description: input.description.trim(),
        details: validatedDetails,
        status: 'ROUTED',
        currentEntityId: targetEntityId,
        validationRequired: reqType.requiresValidation,
      })
      .returning();

    await tx.insert(requestEvents).values([
      {
        requestId: inserted.id,
        actorId: user.id,
        eventType: 'CREATED',
        fromStatus: null,
        toStatus: 'SUBMITTED',
        payload: { reference, typeCode: reqType.code },
      },
      {
        requestId: inserted.id,
        actorId: user.id,
        eventType: 'ROUTED',
        fromStatus: 'SUBMITTED',
        toStatus: 'ROUTED',
        payload: {
          targetEntityId,
          targetEntityName: targetEntity.name,
        },
      },
    ]);

    return inserted;
  });

  // Notify recipient entity agents + confirmation notification for student
  await Promise.all([
    notifyEntityAgents({
      entityId: targetEntityId,
      type: 'REQUEST_ROUTED',
      title: `Nouvelle requête ${created.reference}`,
      body: `${reqType.labelFr} — ${created.subject}`,
      requestId: created.id,
    }),
    createNotification({
      userId: user.id,
      type: 'REQUEST_SUBMITTED',
      title: `Requête ${created.reference} enregistrée`,
      body: `Votre demande a été transmise au service : ${targetEntity.name}.`,
      requestId: created.id,
    }),
  ]);

  return fetchRequestWithType(created.id);
}

export async function listRequests(
  user: AuthUser,
  filters: {
    page?: number;
    pageSize?: number;
    status?: string;
    typeCode?: string;
    assigneeId?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
  },
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];

  if (user.kind === 'STUDENT') {
    conditions.push(eq(requests.studentId, user.id));
  } else if (user.kind === 'TEACHER') {
    const teacherVerifReqs = await db
      .select({ requestId: verificationRequests.requestId })
      .from(verificationRequests)
      .where(eq(verificationRequests.teacherId, user.id));

    const teacherTransfers = await db
      .select({ requestId: requestTransfers.requestId })
      .from(requestTransfers)
      .where(
        and(
          eq(requestTransfers.toUserId, user.id),
          eq(requestTransfers.status, 'PENDING'),
        ),
      );

    const linkedIds = Array.from(
      new Set([
        ...teacherVerifReqs.map((r) => r.requestId),
        ...teacherTransfers.map((t) => t.requestId),
      ]),
    );

    const assignedCond = and(
      eq(requests.currentEntityId, user.entityId!),
      eq(requests.assigneeId, user.id),
      eq(requestTypes.code, 'R3'),
    );

    if (linkedIds.length > 0) {
      conditions.push(or(assignedCond, inArray(requests.id, linkedIds))!);
    } else {
      conditions.push(assignedCond!);
    }
  } else {
    // ENTITY_ADMIN / SUBCONTRACTOR: current entity OR pending transfer addressed to their entity
    const pendingToEntity = await db
      .select({ requestId: requestTransfers.requestId })
      .from(requestTransfers)
      .where(
        and(
          eq(requestTransfers.toEntityId, user.entityId!),
          eq(requestTransfers.status, 'PENDING'),
        ),
      );
    const pendingIds = pendingToEntity.map((t) => t.requestId);
    if (pendingIds.length > 0) {
      conditions.push(
        or(
          eq(requests.currentEntityId, user.entityId!),
          inArray(requests.id, pendingIds),
        )!,
      );
    } else {
      conditions.push(eq(requests.currentEntityId, user.entityId!));
    }
  }

  if (filters.status) {
    conditions.push(eq(requests.status, filters.status as RequestStatus));
  }
  if (filters.typeCode) {
    conditions.push(eq(requestTypes.code, filters.typeCode));
  }
  if (filters.assigneeId === 'unassigned') {
    conditions.push(sql`${requests.assigneeId} IS NULL`);
  } else if (filters.assigneeId === 'me') {
    conditions.push(eq(requests.assigneeId, user.id));
  } else if (filters.assigneeId) {
    conditions.push(eq(requests.assigneeId, filters.assigneeId));
  }
  if (filters.search) {
    const pattern = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        ilike(requests.reference, pattern),
        ilike(requests.subject, pattern),
      )!,
    );
  }
  if (filters.fromDate) {
    conditions.push(gte(requests.createdAt, new Date(filters.fromDate)));
  }
  if (filters.toDate) {
    conditions.push(lte(requests.createdAt, new Date(filters.toDate)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const studentUser = db
    .select({ id: users.id, displayName: users.displayName, login: users.login })
    .from(users)
    .as('student_user');

  const assigneeUser = db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .as('assignee_user');

  const currentEnt = db
    .select({ id: entities.id, name: entities.name, code: entities.code })
    .from(entities)
    .as('current_ent');

  const deptEnt = db
    .select({ id: entities.id, name: entities.name })
    .from(entities)
    .as('dept_ent');

  const [rows, countRes] = await Promise.all([
    db
      .select({
        id: requests.id,
        reference: requests.reference,
        subject: requests.subject,
        status: requests.status,
        validationRequired: requests.validationRequired,
        createdAt: requests.createdAt,
        updatedAt: requests.updatedAt,
        closedAt: requests.closedAt,
        typeCode: requestTypes.code,
        typeLabelFr: requestTypes.labelFr,
        studentId: requests.studentId,
        studentName: studentUser.displayName,
        studentLogin: studentUser.login,
        departmentId: requests.departmentId,
        departmentName: deptEnt.name,
        currentEntityId: requests.currentEntityId,
        currentEntityName: currentEnt.name,
        assigneeId: requests.assigneeId,
        assigneeName: assigneeUser.displayName,
      })
      .from(requests)
      .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
      .innerJoin(studentUser, eq(requests.studentId, studentUser.id))
      .innerJoin(currentEnt, eq(requests.currentEntityId, currentEnt.id))
      .innerJoin(deptEnt, eq(requests.departmentId, deptEnt.id))
      .leftJoin(assigneeUser, eq(requests.assigneeId, assigneeUser.id))
      .where(whereClause)
      .orderBy(desc(requests.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(requests)
      .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
      .where(whereClause),
  ]);

  return {
    items: rows,
    total: countRes[0]?.count ?? 0,
    page,
    pageSize,
  };
}

export async function getRequestDetail(user: AuthUser, requestId: string) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:view', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'êtes pas autorisé à consulter cette requête.",
    );
  }

  const [
    studentRows,
    deptRows,
    currentEntityRows,
    assigneeRows,
    attachmentRows,
    eventRows,
    transferRows,
    studentMsgRows,
    commentRows,
    verifRows,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        login: users.login,
      })
      .from(users)
      .where(eq(users.id, reqRow.studentId))
      .limit(1),
    db
      .select({ id: entities.id, name: entities.name })
      .from(entities)
      .where(eq(entities.id, reqRow.departmentId))
      .limit(1),
    db
      .select({ id: entities.id, name: entities.name, kind: entities.kind })
      .from(entities)
      .where(eq(entities.id, reqRow.currentEntityId))
      .limit(1),
    reqRow.assigneeId
      ? db
          .select({ id: users.id, displayName: users.displayName, kind: users.kind })
          .from(users)
          .where(eq(users.id, reqRow.assigneeId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: requestAttachments.id,
        originalName: requestAttachments.originalName,
        mimeType: requestAttachments.mimeType,
        sizeBytes: requestAttachments.sizeBytes,
        visibility: requestAttachments.visibility,
        uploadedBy: requestAttachments.uploadedBy,
        uploaderName: users.displayName,
        createdAt: requestAttachments.createdAt,
      })
      .from(requestAttachments)
      .innerJoin(users, eq(requestAttachments.uploadedBy, users.id))
      .where(
        user.kind === 'STUDENT'
          ? and(
              eq(requestAttachments.requestId, requestId),
              eq(requestAttachments.visibility, 'STUDENT'),
            )
          : eq(requestAttachments.requestId, requestId),
      )
      .orderBy(desc(requestAttachments.createdAt)),
    db
      .select({
        id: requestEvents.id,
        eventType: requestEvents.eventType,
        fromStatus: requestEvents.fromStatus,
        toStatus: requestEvents.toStatus,
        payload: requestEvents.payload,
        createdAt: requestEvents.createdAt,
        actorName: users.displayName,
        actorKind: users.kind,
      })
      .from(requestEvents)
      .innerJoin(users, eq(requestEvents.actorId, users.id))
      .where(eq(requestEvents.requestId, requestId))
      .orderBy(desc(requestEvents.createdAt)),
    user.kind === 'STUDENT'
      ? Promise.resolve([])
      : db
          .select()
          .from(requestTransfers)
          .where(eq(requestTransfers.requestId, requestId))
          .orderBy(desc(requestTransfers.createdAt)),
    db
      .select({
        id: studentMessages.id,
        body: studentMessages.body,
        direction: studentMessages.direction,
        createdAt: studentMessages.createdAt,
        authorName: users.displayName,
        authorKind: users.kind,
      })
      .from(studentMessages)
      .innerJoin(users, eq(studentMessages.authorId, users.id))
      .where(eq(studentMessages.requestId, requestId))
      .orderBy(studentMessages.createdAt),
    // RG3: Students NEVER see internal comments!
    user.kind === 'STUDENT'
      ? Promise.resolve([])
      : db
          .select({
            id: requestComments.id,
            body: requestComments.body,
            createdAt: requestComments.createdAt,
            authorId: requestComments.authorId,
            authorName: users.displayName,
            authorKind: users.kind,
          })
          .from(requestComments)
          .innerJoin(users, eq(requestComments.authorId, users.id))
          .where(eq(requestComments.requestId, requestId))
          .orderBy(requestComments.createdAt),
    user.kind === 'STUDENT'
      ? Promise.resolve([])
      : db
          .select({
            id: verificationRequests.id,
            question: verificationRequests.question,
            dueDate: verificationRequests.dueDate,
            status: verificationRequests.status,
            outcome: verificationRequests.outcome,
            proposedMark: verificationRequests.proposedMark,
            justification: verificationRequests.justification,
            answeredAt: verificationRequests.answeredAt,
            createdAt: verificationRequests.createdAt,
            teacherId: verificationRequests.teacherId,
            teacherName: users.displayName,
          })
          .from(verificationRequests)
          .innerJoin(users, eq(verificationRequests.teacherId, users.id))
          .where(eq(verificationRequests.requestId, requestId))
          .orderBy(desc(verificationRequests.createdAt)),
  ]);

  return {
    ...reqRow,
    student: studentRows[0] ?? null,
    department: deptRows[0] ?? null,
    currentEntity: currentEntityRows[0] ?? null,
    assignee: assigneeRows[0] ?? null,
    attachments: attachmentRows,
    events:
      user.kind === 'STUDENT'
        ? eventRows.map((e) => ({
            ...e,
            // Hide internal actor identities/internal payloads if needed, keep clean timeline
            actorName: e.actorKind === 'STUDENT' ? e.actorName : 'Service universitaire',
          }))
        : eventRows,
    transfers: transferRows,
    studentMessages: studentMsgRows,
    internalComments: commentRows,
    verifications: verifRows,
  };
}

/**
 * Atomic take charge (optimistic locking via version + assigneeId IS NULL).
 * Guarantees two concurrent agents cannot take the same request.
 */
export async function takeRequest(user: AuthUser, requestId: string) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:process', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'avez pas les droits pour prendre en charge cette requête.",
    );
  }

  assertValidTransition(reqRow.status as RequestStatus, 'IN_PROGRESS');

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(requests)
      .set({
        assigneeId: user.id,
        status: 'IN_PROGRESS',
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(requests.id, requestId),
          eq(requests.version, reqRow.version),
          sql`${requests.assigneeId} IS NULL`,
        ),
      )
      .returning();

    if (rows.length === 0) {
      throw new AppError(
        409,
        'ALREADY_TAKEN',
        'Cette requête vient déjà d’être prise en charge par un autre agent.',
      );
    }

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'TAKEN',
      fromStatus: reqRow.status,
      toStatus: 'IN_PROGRESS',
      payload: { assigneeId: user.id, assigneeName: user.displayName },
    });

    return rows[0];
  });

  await createNotification({
    userId: reqRow.studentId,
    type: 'REQUEST_IN_PROGRESS',
    title: `Prise en charge de ${reqRow.reference}`,
    body: `Votre requête est désormais en cours de traitement.`,
    requestId,
  });

  return updated;
}

export async function respondToRequest(
  user: AuthUser,
  requestId: string,
  responseText: string,
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }
  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:process', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'avez pas les droits pour traiter cette requête.",
    );
  }

  const nextStatus: RequestStatus =
    reqRow.validationRequired && !reqRow.validatedAt
      ? 'IN_VALIDATION'
      : 'PROCESSED';

  assertValidTransition(reqRow.status as RequestStatus, nextStatus, {
    validationRequired: reqRow.validationRequired,
    isValidated: Boolean(reqRow.validatedAt),
  });

  // If moving to IN_VALIDATION, route to Administration entity automatically
  let nextEntityId = reqRow.currentEntityId;
  let nextAssigneeId = reqRow.assigneeId;

  if (nextStatus === 'IN_VALIDATION') {
    const adminEntityRows = await db
      .select()
      .from(entities)
      .where(eq(entities.kind, 'ADMINISTRATION'))
      .limit(1);
    if (adminEntityRows[0]) {
      nextEntityId = adminEntityRows[0].id;
      nextAssigneeId = null;
    }
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(requests)
      .set({
        responseText: responseText.trim(),
        status: nextStatus,
        currentEntityId: nextEntityId,
        assigneeId: nextAssigneeId,
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId))
      .returning();

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType:
        nextStatus === 'IN_VALIDATION' ? 'SENT_FOR_VALIDATION' : 'PROCESSED',
      fromStatus: reqRow.status,
      toStatus: nextStatus,
      payload: { responseText: responseText.trim() },
    });

    return row;
  });

  if (nextStatus === 'IN_VALIDATION') {
    await notifyEntityAgents({
      entityId: nextEntityId,
      type: 'VALIDATION_REQUIRED',
      title: `Validation requise : ${reqRow.reference}`,
      body: `La requête ${reqRow.reference} attend une validation de l'Administration.`,
      requestId,
    });
  } else {
    await createNotification({
      userId: reqRow.studentId,
      type: 'REQUEST_PROCESSED',
      title: `Réponse enregistrée sur ${reqRow.reference}`,
      body: `Votre requête a été traitée. Consultez le détail pour voir la réponse.`,
      requestId,
    });
  }

  return updated;
}

export async function validateRequest(
  user: AuthUser,
  requestId: string,
  comment?: string,
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:validate', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seule l'Administration Générale peut valider cette requête.",
    );
  }

  assertValidTransition(reqRow.status as RequestStatus, 'PROCESSED', {
    validationRequired: reqRow.validationRequired,
    isValidated: true,
  });

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(requests)
      .set({
        status: 'PROCESSED',
        validatedBy: user.id,
        validatedAt: new Date(),
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId))
      .returning();

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'VALIDATED',
      fromStatus: reqRow.status,
      toStatus: 'PROCESSED',
      payload: { comment: comment?.trim() ?? 'Validation approuvée' },
    });

    return row;
  });

  await createNotification({
    userId: reqRow.studentId,
    type: 'REQUEST_VALIDATED',
    title: `Requête ${reqRow.reference} validée`,
    body: "Votre requête a été validée par l'Administration Générale.",
    requestId,
  });

  return updated;
}

export async function rejectRequest(
  user: AuthUser,
  requestId: string,
  reason: string,
) {
  const flags = await getFeatureFlags();
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:process', policyRes)) {
    throw new AppError(403, 'FORBIDDEN', 'Action non autorisée.');
  }

  assertValidTransition(reqRow.status as RequestStatus, 'REJECTED', {
    enableRejection: flags.ENABLE_REJECTION,
  });

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(requests)
      .set({
        status: 'REJECTED',
        rejectionReason: reason.trim(),
        closedAt: new Date(),
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId))
      .returning();

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'REJECTED',
      fromStatus: reqRow.status,
      toStatus: 'REJECTED',
      payload: { reason: reason.trim() },
    });

    return row;
  });

  await createNotification({
    userId: reqRow.studentId,
    type: 'REQUEST_REJECTED',
    title: `Requête ${reqRow.reference} rejetée`,
    body: `Motif : ${reason.trim()}`,
    requestId,
  });

  return updated;
}

export async function closeRequest(
  user: AuthUser,
  requestId: string,
  responseText?: string,
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:process', policyRes)) {
    throw new AppError(403, 'FORBIDDEN', 'Action non autorisée.');
  }

  assertValidTransition(reqRow.status as RequestStatus, 'CLOSED', {
    validationRequired: reqRow.validationRequired,
    isValidated: Boolean(reqRow.validatedAt),
  });

  const finalResponse = responseText?.trim() || reqRow.responseText;

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(requests)
      .set({
        status: 'CLOSED',
        responseText: finalResponse,
        closedAt: new Date(),
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId))
      .returning();

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'CLOSED',
      fromStatus: reqRow.status,
      toStatus: 'CLOSED',
      payload: { responseText: finalResponse },
    });

    return row;
  });

  await createNotification({
    userId: reqRow.studentId,
    type: 'REQUEST_CLOSED',
    title: `Requête ${reqRow.reference} clôturée`,
    body: finalResponse
      ? `Votre requête est clôturée. Réponse : ${finalResponse.slice(0, 120)}`
      : 'Votre requête a été clôturée par le service compétent.',
    requestId,
  });

  return updated;
}

export async function addInternalComment(
  user: AuthUser,
  requestId: string,
  body: string,
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:internal_comment:create', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Accès refusé aux commentaires internes.',
    );
  }

  const [comment] = await db
    .insert(requestComments)
    .values({
      requestId,
      authorId: user.id,
      body: body.trim(),
    })
    .returning();

  if (reqRow.assigneeId && reqRow.assigneeId !== user.id) {
    await createNotification({
      userId: reqRow.assigneeId,
      type: 'INTERNAL_COMMENT',
      title: `Nouveau commentaire interne sur ${reqRow.reference}`,
      body: `${user.displayName} : ${body.trim().slice(0, 100)}`,
      requestId,
    });
  }

  return comment;
}

export async function listInternalComments(user: AuthUser, requestId: string) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }
  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:internal_comment:view', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Les commentaires internes ne sont pas accessibles.',
    );
  }

  return db
    .select({
      id: requestComments.id,
      body: requestComments.body,
      createdAt: requestComments.createdAt,
      authorId: requestComments.authorId,
      authorName: users.displayName,
      authorKind: users.kind,
    })
    .from(requestComments)
    .innerJoin(users, eq(requestComments.authorId, users.id))
    .where(eq(requestComments.requestId, requestId))
    .orderBy(requestComments.createdAt);
}

export async function postStudentMessage(
  user: AuthUser,
  requestId: string,
  body: string,
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const flags = await getFeatureFlags();
  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:student_message:create', policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Impossible d’envoyer un message complémentaire sur cette requête.',
    );
  }

  const isStudent = user.kind === 'STUDENT';
  const direction = isStudent ? 'FROM_STUDENT' : 'TO_STUDENT';
  const nextStatus: RequestStatus = isStudent
    ? 'IN_PROGRESS'
    : 'WAITING_STUDENT';

  if (!isStudent) {
    assertValidTransition(reqRow.status as RequestStatus, 'WAITING_STUDENT', {
      enableStudentComplement: flags.ENABLE_STUDENT_COMPLEMENT,
    });
  } else {
    assertValidTransition(reqRow.status as RequestStatus, 'IN_PROGRESS', {
      enableStudentComplement: flags.ENABLE_STUDENT_COMPLEMENT,
    });
  }

  const created = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(studentMessages)
      .values({
        requestId,
        authorId: user.id,
        body: body.trim(),
        direction,
      })
      .returning();

    await tx
      .update(requests)
      .set({
        status: nextStatus,
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId));

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: isStudent ? 'STUDENT_COMPLEMENT_REPLIED' : 'COMPLEMENT_REQUESTED',
      fromStatus: reqRow.status,
      toStatus: nextStatus,
      payload: { excerpt: body.trim().slice(0, 120) },
    });

    return msg;
  });

  if (isStudent) {
    if (reqRow.assigneeId) {
      await createNotification({
        userId: reqRow.assigneeId,
        type: 'COMPLEMENT_RECEIVED',
        title: `Réponse de l'étudiant sur ${reqRow.reference}`,
        body: body.trim().slice(0, 120),
        requestId,
      });
    } else {
      await notifyEntityAgents({
        entityId: reqRow.currentEntityId,
        type: 'COMPLEMENT_RECEIVED',
        title: `Réponse de l'étudiant sur ${reqRow.reference}`,
        body: body.trim().slice(0, 120),
        requestId,
      });
    }
  } else {
    await createNotification({
      userId: reqRow.studentId,
      type: 'COMPLEMENT_REQUESTED',
      title: `Complément requis sur ${reqRow.reference}`,
      body: body.trim().slice(0, 120),
      requestId,
    });
  }

  return created;
}

export async function listStudentMessages(user: AuthUser, requestId: string) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }
  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:student_message:view', policyRes)) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé.');
  }

  return db
    .select({
      id: studentMessages.id,
      body: studentMessages.body,
      direction: studentMessages.direction,
      createdAt: studentMessages.createdAt,
      authorName: users.displayName,
      authorKind: users.kind,
    })
    .from(studentMessages)
    .innerJoin(users, eq(studentMessages.authorId, users.id))
    .where(eq(studentMessages.requestId, requestId))
    .orderBy(studentMessages.createdAt);
}

export async function uploadRequestAttachment(params: {
  user: AuthUser;
  requestId: string;
  file: Express.Multer.File;
  visibility?: 'INTERNAL' | 'STUDENT';
  verificationId?: string;
}) {
  const reqRow = await fetchRequestWithType(params.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const visibility =
    params.user.kind === 'STUDENT'
      ? 'STUDENT'
      : params.visibility ?? 'STUDENT';

  const policyRes = await buildPolicyResourceForRequest(params.user, reqRow);
  const action =
    visibility === 'INTERNAL'
      ? 'request:attachment:upload_internal'
      : 'request:attachment:upload_student';

  if (!can(params.user, action, policyRes)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'êtes pas autorisé à ajouter une pièce jointe à cette requête.",
    );
  }

  const saved = await storageService.saveFile({
    buffer: params.file.buffer,
    originalName: params.file.originalname,
    mimeType: params.file.mimetype,
  });

  const [attachment] = await db
    .insert(requestAttachments)
    .values({
      requestId: params.requestId,
      uploadedBy: params.user.id,
      originalName: params.file.originalname,
      storedPath: saved.storedPath,
      mimeType: params.file.mimetype,
      sizeBytes: saved.sizeBytes,
      visibility,
      verificationId: params.verificationId ?? null,
    })
    .returning();

  await db.insert(requestEvents).values({
    requestId: params.requestId,
    actorId: params.user.id,
    eventType: 'ATTACHMENT_ADDED',
    fromStatus: reqRow.status,
    toStatus: reqRow.status,
    payload: {
      originalName: params.file.originalname,
      visibility,
    },
  });

  return attachment;
}

export async function getAttachmentDownload(
  user: AuthUser,
  attachmentId: string,
) {
  const rows = await db
    .select()
    .from(requestAttachments)
    .where(eq(requestAttachments.id, attachmentId))
    .limit(1);

  const attachment = rows[0];
  if (!attachment) {
    throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Pièce jointe introuvable.');
  }

  const reqRow = await fetchRequestWithType(attachment.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête associée introuvable.');
  }

  const policyRes = await buildPolicyResourceForRequest(user, reqRow);
  if (!can(user, 'request:view', policyRes)) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé à cette pièce jointe.');
  }

  if (user.kind === 'STUDENT' && attachment.visibility === 'INTERNAL') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Cette pièce jointe interne est réservée aux services universitaires.',
    );
  }

  const buffer = await storageService.readFile(attachment.storedPath);
  return {
    attachment,
    buffer,
  };
}
