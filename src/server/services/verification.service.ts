import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  entities,
  requestEvents,
  requests,
  requestTypes,
  users,
  verificationRequests,
} from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import { can } from '../policy.ts';
import type { AuthUser, VerificationOutcome } from '../types.ts';
import { fetchRequestWithType } from './request.service.ts';
import { createNotification } from './notification.service.ts';

export async function createVerificationRequest(
  user: AuthUser,
  requestId: string,
  input: {
    teacherId: string;
    question: string;
    dueDate: string;
  },
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  if (
    !can(user, 'verification:create', {
      currentEntityId: reqRow.currentEntityId,
      typeCode: reqRow.typeCode,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Seul un acteur du département concerné peut envoyer une demande de vérification sur une requête R3.',
    );
  }

  const teacherRows = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, input.teacherId),
        eq(users.kind, 'TEACHER'),
        eq(users.entityId, user.entityId!),
        eq(users.isActive, true),
      ),
    )
    .limit(1);

  const teacher = teacherRows[0];
  if (!teacher) {
    throw new AppError(
      400,
      'INVALID_TEACHER',
      "L'enseignant sélectionné est introuvable dans votre département.",
    );
  }

  const dueDate = new Date(input.dueDate);
  if (Number.isNaN(dueDate.getTime())) {
    throw new AppError(400, 'INVALID_DATE', "La date d'échéance est invalide.");
  }

  const created = await db.transaction(async (tx) => {
    const [verif] = await tx
      .insert(verificationRequests)
      .values({
        requestId,
        requestedBy: user.id,
        teacherId: teacher.id,
        question: input.question.trim(),
        dueDate,
        status: 'PENDING',
      })
      .returning();

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'VERIFICATION_REQUESTED',
      fromStatus: reqRow.status,
      toStatus: reqRow.status,
      payload: {
        verificationId: verif.id,
        teacherId: teacher.id,
        teacherName: teacher.displayName,
        dueDate: dueDate.toISOString(),
      },
    });

    return verif;
  });

  await createNotification({
    userId: teacher.id,
    type: 'VERIFICATION_ASSIGNED',
    title: `Vérification demandée : ${reqRow.reference}`,
    body: `${user.displayName} vous demande une vérification avant le ${dueDate.toLocaleDateString('fr-FR')}.`,
    requestId,
  });

  return created;
}

export async function listVerificationRequests(user: AuthUser) {
  if (user.kind === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé.');
  }

  const requester = db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .as('requester');

  const teacher = db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .as('teacher');

  const student = db
    .select({ id: users.id, displayName: users.displayName, login: users.login })
    .from(users)
    .as('student');

  const condition =
    user.kind === 'TEACHER'
      ? eq(verificationRequests.teacherId, user.id)
      : eq(requests.currentEntityId, user.entityId!);

  const rows = await db
    .select({
      id: verificationRequests.id,
      requestId: verificationRequests.requestId,
      requestReference: requests.reference,
      requestSubject: requests.subject,
      requestDetails: requests.details,
      requestStatus: requests.status,
      typeCode: requestTypes.code,
      studentName: student.displayName,
      studentLogin: student.login,
      requestedBy: verificationRequests.requestedBy,
      requestedByName: requester.displayName,
      teacherId: verificationRequests.teacherId,
      teacherName: teacher.displayName,
      question: verificationRequests.question,
      dueDate: verificationRequests.dueDate,
      status: verificationRequests.status,
      outcome: verificationRequests.outcome,
      proposedMark: verificationRequests.proposedMark,
      justification: verificationRequests.justification,
      answeredAt: verificationRequests.answeredAt,
      createdAt: verificationRequests.createdAt,
      departmentName: entities.name,
    })
    .from(verificationRequests)
    .innerJoin(requests, eq(verificationRequests.requestId, requests.id))
    .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
    .innerJoin(entities, eq(requests.departmentId, entities.id))
    .innerJoin(requester, eq(verificationRequests.requestedBy, requester.id))
    .innerJoin(teacher, eq(verificationRequests.teacherId, teacher.id))
    .innerJoin(student, eq(requests.studentId, student.id))
    .where(condition)
    .orderBy(desc(verificationRequests.createdAt));

  return rows.map((row) => ({
    ...row,
    isOverdue:
      row.status === 'PENDING' && new Date(row.dueDate).getTime() < Date.now(),
  }));
}

export async function answerVerificationRequest(
  user: AuthUser,
  verificationId: string,
  input: {
    outcome: VerificationOutcome;
    proposedMark?: number | null;
    justification: string;
  },
) {
  const rows = await db
    .select()
    .from(verificationRequests)
    .where(eq(verificationRequests.id, verificationId))
    .limit(1);

  const verif = rows[0];
  if (!verif) {
    throw new AppError(
      404,
      'VERIFICATION_NOT_FOUND',
      'Demande de vérification introuvable.',
    );
  }

  if (
    !can(user, 'verification:answer', {
      verificationTeacherId: verif.teacherId,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'enseignant destinataire peut répondre à cette vérification.",
    );
  }

  if (verif.status !== 'PENDING') {
    throw new AppError(
      409,
      'VERIFICATION_ALREADY_ANSWERED',
      'Cette demande de vérification a déjà reçu une réponse.',
    );
  }

  const reqRow = await fetchRequestWithType(verif.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête associée introuvable.');
  }

  const updated = await db.transaction(async (tx) => {
    const [answered] = await tx
      .update(verificationRequests)
      .set({
        status: 'ANSWERED',
        outcome: input.outcome,
        proposedMark: input.proposedMark ?? null,
        justification: input.justification.trim(),
        answeredAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(verificationRequests.id, verificationId),
          eq(verificationRequests.status, 'PENDING'),
        ),
      )
      .returning();

    await tx.insert(requestEvents).values({
      requestId: verif.requestId,
      actorId: user.id,
      eventType: 'VERIFICATION_ANSWERED',
      fromStatus: reqRow.status,
      toStatus: reqRow.status,
      payload: {
        verificationId,
        outcome: input.outcome,
        proposedMark: input.proposedMark ?? null,
        justification: input.justification.trim(),
      },
    });

    return answered;
  });

  await createNotification({
    userId: verif.requestedBy,
    type: 'VERIFICATION_ANSWERED',
    title: `Réponse de vérification : ${reqRow.reference}`,
    body: `${user.displayName} a répondu (${input.outcome === 'CONFIRMED' ? 'Confirmée' : 'À corriger'}).`,
    requestId: verif.requestId,
  });

  return updated;
}
