import { and, desc, eq, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  entities,
  requestEvents,
  requestTransfers,
  requests,
  users,
} from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import { can } from '../policy.ts';
import { assertValidTransition } from '../stateMachine.ts';
import type { AuthUser, RequestStatus } from '../types.ts';
import { fetchRequestWithType } from './request.service.ts';
import {
  createNotification,
  notifyEntityAgents,
} from './notification.service.ts';

export async function createTransfer(
  user: AuthUser,
  requestId: string,
  input: {
    toEntityId: string;
    toUserId?: string | null;
    reason: string;
  },
) {
  const reqRow = await fetchRequestWithType(requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  if (
    !can(user, 'request:transfer', {
      currentEntityId: reqRow.currentEntityId,
      assigneeId: reqRow.assigneeId,
      typeCode: reqRow.typeCode,
      transferToEntityId: input.toEntityId,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      user.kind === 'TEACHER'
        ? 'Un enseignant ne peut transférer une requête que vers son propre département.'
        : "Vous n'êtes pas autorisé à transférer cette requête.",
    );
  }

  assertValidTransition(reqRow.status as RequestStatus, 'PENDING_TRANSFER');

  const targetEntityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.id, input.toEntityId), eq(entities.isActive, true)))
    .limit(1);
  const targetEntity = targetEntityRows[0];
  if (!targetEntity) {
    throw new AppError(404, 'TARGET_ENTITY_NOT_FOUND', 'Service cible introuvable.');
  }

  if (input.toUserId) {
    const targetUserRows = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, input.toUserId),
          eq(users.entityId, input.toEntityId),
          eq(users.isActive, true),
        ),
      )
      .limit(1);
    if (!targetUserRows[0]) {
      throw new AppError(
        400,
        'INVALID_TARGET_USER',
        "L'utilisateur cible n'appartient pas au service sélectionné.",
      );
    }
  }

  const existingPending = await db
    .select({ id: requestTransfers.id })
    .from(requestTransfers)
    .where(
      and(
        eq(requestTransfers.requestId, requestId),
        eq(requestTransfers.status, 'PENDING'),
      ),
    )
    .limit(1);
  if (existingPending.length > 0) {
    throw new AppError(
      409,
      'TRANSFER_ALREADY_PENDING',
      'Un transfert est déjà en attente pour cette requête.',
    );
  }

  const transfer = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(requestTransfers)
      .values({
        requestId,
        fromEntityId: reqRow.currentEntityId,
        fromUserId: user.id,
        toEntityId: input.toEntityId,
        toUserId: input.toUserId ?? null,
        previousStatus: reqRow.status,
        previousAssigneeId: reqRow.assigneeId,
        reason: input.reason.trim(),
        status: 'PENDING',
      })
      .returning();

    await tx
      .update(requests)
      .set({
        status: 'PENDING_TRANSFER',
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, requestId));

    await tx.insert(requestEvents).values({
      requestId,
      actorId: user.id,
      eventType: 'TRANSFER_REQUESTED',
      fromStatus: reqRow.status,
      toStatus: 'PENDING_TRANSFER',
      payload: {
        transferId: created.id,
        toEntityId: input.toEntityId,
        toEntityName: targetEntity.name,
        toUserId: input.toUserId ?? null,
        reason: input.reason.trim(),
      },
    });

    return created;
  });

  if (input.toUserId) {
    await createNotification({
      userId: input.toUserId,
      type: 'TRANSFER_PENDING',
      title: `Transfert reçu : ${reqRow.reference}`,
      body: `${user.displayName} souhaite vous transférer cette requête. Motif : ${input.reason.trim()}`,
      requestId,
    });
  } else {
    await notifyEntityAgents({
      entityId: input.toEntityId,
      type: 'TRANSFER_PENDING',
      title: `Transfert en attente : ${reqRow.reference}`,
      body: `${user.entityName ?? 'Un service'} demande le transfert vers ${targetEntity.name}. Motif : ${input.reason.trim()}`,
      requestId,
    });
  }

  return transfer;
}

export async function listTransfersForUser(user: AuthUser) {
  if (user.kind === 'STUDENT' || !user.entityId) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé aux transferts.');
  }

  const fromEnt = db
    .select({ id: entities.id, name: entities.name })
    .from(entities)
    .as('from_ent');
  const toEnt = db
    .select({ id: entities.id, name: entities.name })
    .from(entities)
    .as('to_ent');
  const fromUsr = db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .as('from_usr');
  const toUsr = db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .as('to_usr');

  const scopeCondition =
    user.kind === 'TEACHER'
      ? or(
          eq(requestTransfers.toUserId, user.id),
          eq(requestTransfers.fromUserId, user.id),
        )
      : or(
          eq(requestTransfers.toEntityId, user.entityId),
          eq(requestTransfers.fromEntityId, user.entityId),
        );

  return db
    .select({
      id: requestTransfers.id,
      requestId: requestTransfers.requestId,
      requestReference: requests.reference,
      requestSubject: requests.subject,
      fromEntityId: requestTransfers.fromEntityId,
      fromEntityName: fromEnt.name,
      fromUserId: requestTransfers.fromUserId,
      fromUserName: fromUsr.displayName,
      toEntityId: requestTransfers.toEntityId,
      toEntityName: toEnt.name,
      toUserId: requestTransfers.toUserId,
      toUserName: toUsr.displayName,
      reason: requestTransfers.reason,
      status: requestTransfers.status,
      resolutionReason: requestTransfers.resolutionReason,
      resolvedAt: requestTransfers.resolvedAt,
      createdAt: requestTransfers.createdAt,
    })
    .from(requestTransfers)
    .innerJoin(requests, eq(requestTransfers.requestId, requests.id))
    .innerJoin(fromEnt, eq(requestTransfers.fromEntityId, fromEnt.id))
    .innerJoin(toEnt, eq(requestTransfers.toEntityId, toEnt.id))
    .innerJoin(fromUsr, eq(requestTransfers.fromUserId, fromUsr.id))
    .leftJoin(toUsr, eq(requestTransfers.toUserId, toUsr.id))
    .where(scopeCondition)
    .orderBy(desc(requestTransfers.createdAt));
}

async function getTransferOrThrow(transferId: string) {
  const rows = await db
    .select()
    .from(requestTransfers)
    .where(eq(requestTransfers.id, transferId))
    .limit(1);
  if (!rows[0]) {
    throw new AppError(404, 'TRANSFER_NOT_FOUND', 'Transfert introuvable.');
  }
  return rows[0];
}

function assertUserCanResolveTransfer(
  user: AuthUser,
  transfer: typeof requestTransfers.$inferSelect,
) {
  if (user.kind === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Action interdite aux étudiants.');
  }
  if (user.kind === 'TEACHER') {
    if (transfer.toUserId !== user.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Ce transfert ne vous est pas adressé personnellement.',
      );
    }
    return;
  }
  if (transfer.toEntityId !== user.entityId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul le service destinataire peut accepter ou refuser ce transfert.",
    );
  }
}

export async function acceptTransfer(user: AuthUser, transferId: string) {
  const transfer = await getTransferOrThrow(transferId);
  assertUserCanResolveTransfer(user, transfer);

  if (transfer.status !== 'PENDING') {
    throw new AppError(
      409,
      'TRANSFER_NOT_PENDING',
      'Ce transfert a déjà été résolu ou annulé.',
    );
  }

  const reqRow = await fetchRequestWithType(transfer.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const nextStatus: RequestStatus = transfer.toUserId ? 'IN_PROGRESS' : 'ROUTED';
  assertValidTransition(reqRow.status as RequestStatus, nextStatus);

  const updated = await db.transaction(async (tx) => {
    const [resolved] = await tx
      .update(requestTransfers)
      .set({
        status: 'ACCEPTED',
        resolvedBy: user.id,
        resolvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(requestTransfers.id, transferId),
          eq(requestTransfers.status, 'PENDING'),
        ),
      )
      .returning();

    if (!resolved) {
      throw new AppError(409, 'TRANSFER_CONFLICT', 'Ce transfert a déjà été traité.');
    }

    await tx
      .update(requests)
      .set({
        currentEntityId: transfer.toEntityId,
        assigneeId: transfer.toUserId ?? null,
        status: nextStatus,
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, transfer.requestId));

    await tx.insert(requestEvents).values({
      requestId: transfer.requestId,
      actorId: user.id,
      eventType: 'TRANSFER_ACCEPTED',
      fromStatus: reqRow.status,
      toStatus: nextStatus,
      payload: {
        transferId,
        toEntityId: transfer.toEntityId,
        toUserId: transfer.toUserId,
      },
    });

    return resolved;
  });

  await createNotification({
    userId: transfer.fromUserId,
    type: 'TRANSFER_ACCEPTED',
    title: `Transfert accepté : ${reqRow.reference}`,
    body: `${user.displayName} a accepté le transfert de la requête ${reqRow.reference}.`,
    requestId: transfer.requestId,
  });

  return updated;
}

export async function refuseTransfer(
  user: AuthUser,
  transferId: string,
  resolutionReason: string,
) {
  const transfer = await getTransferOrThrow(transferId);
  assertUserCanResolveTransfer(user, transfer);

  if (transfer.status !== 'PENDING') {
    throw new AppError(
      409,
      'TRANSFER_NOT_PENDING',
      'Ce transfert a déjà été résolu ou annulé.',
    );
  }

  const reqRow = await fetchRequestWithType(transfer.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const restoreStatus = (
    transfer.previousStatus === 'ROUTED' ? 'ROUTED' : 'IN_PROGRESS'
  ) as RequestStatus;
  assertValidTransition(reqRow.status as RequestStatus, restoreStatus);

  const updated = await db.transaction(async (tx) => {
    const [resolved] = await tx
      .update(requestTransfers)
      .set({
        status: 'REFUSED',
        resolutionReason: resolutionReason.trim(),
        resolvedBy: user.id,
        resolvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(requestTransfers.id, transferId),
          eq(requestTransfers.status, 'PENDING'),
        ),
      )
      .returning();

    if (!resolved) {
      throw new AppError(409, 'TRANSFER_CONFLICT', 'Ce transfert a déjà été traité.');
    }

    await tx
      .update(requests)
      .set({
        currentEntityId: transfer.fromEntityId,
        assigneeId: transfer.previousAssigneeId ?? transfer.fromUserId,
        status: restoreStatus,
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, transfer.requestId));

    await tx.insert(requestEvents).values({
      requestId: transfer.requestId,
      actorId: user.id,
      eventType: 'TRANSFER_REFUSED',
      fromStatus: reqRow.status,
      toStatus: restoreStatus,
      payload: {
        transferId,
        resolutionReason: resolutionReason.trim(),
      },
    });

    return resolved;
  });

  await createNotification({
    userId: transfer.fromUserId,
    type: 'TRANSFER_REFUSED',
    title: `Transfert refusé : ${reqRow.reference}`,
    body: `${user.displayName} a refusé le transfert. Motif : ${resolutionReason.trim()}`,
    requestId: transfer.requestId,
  });

  return updated;
}

export async function cancelTransfer(user: AuthUser, transferId: string) {
  const transfer = await getTransferOrThrow(transferId);

  if (user.kind === 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Action interdite.');
  }
  const canCancel =
    transfer.fromUserId === user.id ||
    (user.kind === 'ENTITY_ADMIN' && transfer.fromEntityId === user.entityId);

  if (!canCancel) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'expéditeur ou l'administrateur du service d'origine peut annuler ce transfert.",
    );
  }

  if (transfer.status !== 'PENDING') {
    throw new AppError(
      409,
      'TRANSFER_NOT_PENDING',
      'Seul un transfert en attente peut être annulé.',
    );
  }

  const reqRow = await fetchRequestWithType(transfer.requestId);
  if (!reqRow) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', 'Requête introuvable.');
  }

  const restoreStatus = (
    transfer.previousStatus === 'ROUTED' ? 'ROUTED' : 'IN_PROGRESS'
  ) as RequestStatus;
  assertValidTransition(reqRow.status as RequestStatus, restoreStatus);

  const updated = await db.transaction(async (tx) => {
    const [cancelled] = await tx
      .update(requestTransfers)
      .set({
        status: 'CANCELLED',
        resolvedBy: user.id,
        resolvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(requestTransfers.id, transferId),
          eq(requestTransfers.status, 'PENDING'),
        ),
      )
      .returning();

    if (!cancelled) {
      throw new AppError(409, 'TRANSFER_CONFLICT', 'Ce transfert a déjà été traité.');
    }

    await tx
      .update(requests)
      .set({
        status: restoreStatus,
        assigneeId: transfer.previousAssigneeId,
        version: sql`${requests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(requests.id, transfer.requestId));

    await tx.insert(requestEvents).values({
      requestId: transfer.requestId,
      actorId: user.id,
      eventType: 'TRANSFER_CANCELLED',
      fromStatus: reqRow.status,
      toStatus: restoreStatus,
      payload: { transferId },
    });

    return cancelled;
  });

  if (transfer.toUserId) {
    await createNotification({
      userId: transfer.toUserId,
      type: 'TRANSFER_CANCELLED',
      title: `Transfert annulé : ${reqRow.reference}`,
      body: `${user.displayName} a annulé la demande de transfert.`,
      requestId: transfer.requestId,
    });
  }

  return updated;
}
