import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  conversationParticipants,
  conversations,
  entities,
  messages,
  requests,
  users,
} from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import { can } from '../policy.ts';
import type { AuthUser } from '../types.ts';
import { createNotification } from './notification.service.ts';

export async function listInternalDirectory(user: AuthUser) {
  if (!can(user, 'messaging:use')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès réservé aux acteurs internes.');
  }

  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      login: users.login,
      kind: users.kind,
      jobTitle: users.jobTitle,
      entityId: users.entityId,
      entityName: entities.name,
      entityKind: entities.kind,
    })
    .from(users)
    .leftJoin(entities, eq(users.entityId, entities.id))
    .where(and(ne(users.kind, 'STUDENT'), eq(users.isActive, true)))
    .orderBy(asc(entities.name), asc(users.displayName));
}

export async function listConversations(user: AuthUser) {
  if (!can(user, 'messaging:use')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès réservé aux acteurs internes.');
  }

  const memberships = await db
    .select({
      conversationId: conversationParticipants.conversationId,
      lastReadAt: conversationParticipants.lastReadAt,
    })
    .from(conversationParticipants)
    .where(eq(conversationParticipants.userId, user.id));

  if (memberships.length === 0) return [];

  const convIds = memberships.map((m) => m.conversationId);
  const lastReadMap = new Map(
    memberships.map((m) => [m.conversationId, m.lastReadAt]),
  );

  const convRows = await db
    .select({
      id: conversations.id,
      subject: conversations.subject,
      requestId: conversations.requestId,
      requestReference: requests.reference,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .leftJoin(requests, eq(conversations.requestId, requests.id))
    .where(inArray(conversations.id, convIds))
    .orderBy(desc(conversations.updatedAt));

  const participantsRows = await db
    .select({
      conversationId: conversationParticipants.conversationId,
      userId: users.id,
      displayName: users.displayName,
      kind: users.kind,
      entityName: entities.name,
    })
    .from(conversationParticipants)
    .innerJoin(users, eq(conversationParticipants.userId, users.id))
    .leftJoin(entities, eq(users.entityId, entities.id))
    .where(inArray(conversationParticipants.conversationId, convIds));

  const allMessages = await db
    .select({
      id: messages.id,
      conversationId: messages.conversationId,
      senderId: messages.senderId,
      body: messages.body,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(inArray(messages.conversationId, convIds))
    .orderBy(desc(messages.createdAt));

  return convRows.map((c) => {
    const lastReadAt = lastReadMap.get(c.id) ?? null;
    const convMsgs = allMessages.filter((m) => m.conversationId === c.id);
    const unreadCount = convMsgs.filter(
      (m) =>
        m.senderId !== user.id &&
        (!lastReadAt || new Date(m.createdAt) > new Date(lastReadAt)),
    ).length;
    const lastMsg = convMsgs[0] ?? null;

    return {
      ...c,
      participants: participantsRows.filter((p) => p.conversationId === c.id),
      unreadCount,
      lastMessage: lastMsg,
    };
  });
}

export async function createConversation(
  user: AuthUser,
  input: {
    subject: string;
    participantIds: string[];
    initialMessage: string;
    requestId?: string | null;
  },
) {
  if (!can(user, 'messaging:use')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès réservé aux acteurs internes.');
  }

  const uniqueParticipants = Array.from(
    new Set([user.id, ...input.participantIds]),
  );
  if (uniqueParticipants.length < 2) {
    throw new AppError(
      400,
      'INVALID_PARTICIPANTS',
      'Veuillez sélectionner au moins un autre destinataire interne.',
    );
  }

  // Verify none of the participants is a STUDENT
  const participantUsers = await db
    .select({ id: users.id, kind: users.kind, isActive: users.isActive })
    .from(users)
    .where(inArray(users.id, uniqueParticipants));

  if (participantUsers.length !== uniqueParticipants.length) {
    throw new AppError(400, 'UNKNOWN_PARTICIPANT', 'Un destinataire est introuvable.');
  }
  if (participantUsers.some((p) => p.kind === 'STUDENT' || !p.isActive)) {
    throw new AppError(
      403,
      'FORBIDDEN_PARTICIPANT',
      'La messagerie interne est strictement réservée aux acteurs internes actifs.',
    );
  }

  const now = new Date();
  const created = await db.transaction(async (tx) => {
    const [conv] = await tx
      .insert(conversations)
      .values({
        subject: input.subject.trim(),
        requestId: input.requestId ?? null,
        createdBy: user.id,
      })
      .returning();

    await tx.insert(conversationParticipants).values(
      uniqueParticipants.map((uid) => ({
        conversationId: conv.id,
        userId: uid,
        lastReadAt: uid === user.id ? now : null,
      })),
    );

    await tx.insert(messages).values({
      conversationId: conv.id,
      senderId: user.id,
      body: input.initialMessage.trim(),
    });

    return conv;
  });

  for (const recipientId of uniqueParticipants) {
    if (recipientId === user.id) continue;
    await createNotification({
      userId: recipientId,
      type: 'NEW_MESSAGE',
      title: `Nouveau message : ${input.subject.trim()}`,
      body: `${user.displayName} : ${input.initialMessage.trim().slice(0, 100)}`,
      conversationId: created.id,
      requestId: input.requestId ?? null,
    });
  }

  return created;
}

async function assertParticipant(userId: string, conversationId: string) {
  const rows = await db
    .select()
    .from(conversationParticipants)
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        eq(conversationParticipants.userId, userId),
      ),
    )
    .limit(1);
  if (!rows[0]) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous ne participez pas à cette conversation.",
    );
  }
}

export async function getConversationDetail(
  user: AuthUser,
  conversationId: string,
) {
  if (!can(user, 'messaging:use')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé.');
  }
  await assertParticipant(user.id, conversationId);

  const convRows = await db
    .select({
      id: conversations.id,
      subject: conversations.subject,
      requestId: conversations.requestId,
      requestReference: requests.reference,
      createdAt: conversations.createdAt,
    })
    .from(conversations)
    .leftJoin(requests, eq(conversations.requestId, requests.id))
    .where(eq(conversations.id, conversationId))
    .limit(1);

  if (!convRows[0]) {
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation introuvable.');
  }

  const [participants, msgs] = await Promise.all([
    db
      .select({
        userId: users.id,
        displayName: users.displayName,
        kind: users.kind,
        entityName: entities.name,
      })
      .from(conversationParticipants)
      .innerJoin(users, eq(conversationParticipants.userId, users.id))
      .leftJoin(entities, eq(users.entityId, entities.id))
      .where(eq(conversationParticipants.conversationId, conversationId)),
    db
      .select({
        id: messages.id,
        senderId: messages.senderId,
        senderName: users.displayName,
        senderKind: users.kind,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt)),
  ]);

  await markConversationRead(user, conversationId);

  return {
    ...convRows[0],
    participants,
    messages: msgs,
  };
}

export async function sendConversationMessage(
  user: AuthUser,
  conversationId: string,
  body: string,
) {
  if (!can(user, 'messaging:use')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé.');
  }
  await assertParticipant(user.id, conversationId);

  const now = new Date();
  const [msg] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(messages)
      .values({
        conversationId,
        senderId: user.id,
        body: body.trim(),
      })
      .returning();

    await tx
      .update(conversations)
      .set({ updatedAt: now })
      .where(eq(conversations.id, conversationId));

    await tx
      .update(conversationParticipants)
      .set({ lastReadAt: now, updatedAt: now })
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          eq(conversationParticipants.userId, user.id),
        ),
      );

    return inserted;
  });

  const convRows = await db
    .select({ subject: conversations.subject, requestId: conversations.requestId })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);

  const others = await db
    .select({ userId: conversationParticipants.userId })
    .from(conversationParticipants)
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        ne(conversationParticipants.userId, user.id),
      ),
    );

  for (const other of others) {
    await createNotification({
      userId: other.userId,
      type: 'NEW_MESSAGE',
      title: `Message : ${convRows[0]?.subject ?? 'Messagerie interne'}`,
      body: `${user.displayName} : ${body.trim().slice(0, 100)}`,
      conversationId,
      requestId: convRows[0]?.requestId ?? null,
    });
  }

  return msg;
}

export async function markConversationRead(
  user: AuthUser,
  conversationId: string,
) {
  await db
    .update(conversationParticipants)
    .set({ lastReadAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        eq(conversationParticipants.userId, user.id),
      ),
    );
}
