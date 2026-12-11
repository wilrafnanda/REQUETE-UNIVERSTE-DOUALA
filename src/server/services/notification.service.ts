import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  notifications,
  users,
  verificationRequests,
  requests,
} from '../../db/schema.ts';

export async function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  requestId?: string | null;
  conversationId?: string | null;
}) {
  const [row] = await db
    .insert(notifications)
    .values({
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      requestId: params.requestId ?? null,
      conversationId: params.conversationId ?? null,
    })
    .returning();
  return row;
}

export async function notifyEntityAgents(params: {
  entityId: string;
  excludeUserId?: string;
  type: string;
  title: string;
  body: string;
  requestId?: string | null;
}) {
  const agents = await db
    .select({ id: users.id, kind: users.kind })
    .from(users)
    .where(and(eq(users.entityId, params.entityId), eq(users.isActive, true)));

  const recipients = agents.filter(
    (u) =>
      (u.kind === 'ENTITY_ADMIN' || u.kind === 'SUBCONTRACTOR') &&
      u.id !== params.excludeUserId,
  );

  if (recipients.length === 0) return;

  await db.insert(notifications).values(
    recipients.map((r) => ({
      userId: r.id,
      type: params.type,
      title: params.title,
      body: params.body,
      requestId: params.requestId ?? null,
    })),
  );
}

export async function listUserNotifications(
  userId: string,
  page = 1,
  pageSize = 20,
) {
  const offset = (page - 1) * pageSize;
  const [items, countRes, unreadRes] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(eq(notifications.userId, userId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), isNull(notifications.readAt)),
      ),
  ]);

  return {
    items,
    total: countRes[0]?.count ?? 0,
    unreadCount: unreadRes[0]?.count ?? 0,
    page,
    pageSize,
  };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const [updated] = await db
    .update(notifications)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function markAllNotificationsRead(userId: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(notifications.userId, userId), isNull(notifications.readAt)),
    );
}

/**
 * Scheduled reminder job: checks overdue verification requests whose due_date
 * has passed and sends an in-app reminder notification once.
 */
export async function runOverdueVerificationReminders(): Promise<number> {
  const now = new Date();
  const overdue = await db
    .select({
      id: verificationRequests.id,
      requestId: verificationRequests.requestId,
      teacherId: verificationRequests.teacherId,
      requestedBy: verificationRequests.requestedBy,
      reference: requests.reference,
    })
    .from(verificationRequests)
    .innerJoin(requests, eq(verificationRequests.requestId, requests.id))
    .where(
      and(
        eq(verificationRequests.status, 'PENDING'),
        lt(verificationRequests.dueDate, now),
        isNull(verificationRequests.reminderSentAt),
      ),
    );

  if (overdue.length === 0) return 0;

  for (const item of overdue) {
    await db
      .update(verificationRequests)
      .set({ reminderSentAt: now, updatedAt: now })
      .where(eq(verificationRequests.id, item.id));

    await db.insert(notifications).values([
      {
        userId: item.teacherId,
        type: 'VERIFICATION_OVERDUE',
        title: 'Rappel : vérification en retard',
        body: `L'échéance de vérification pour la requête ${item.reference} est dépassée.`,
        requestId: item.requestId,
      },
      {
        userId: item.requestedBy,
        type: 'VERIFICATION_OVERDUE',
        title: 'Vérification enseignant en retard',
        body: `La vérification demandée sur ${item.reference} a dépassé son échéance.`,
        requestId: item.requestId,
      },
    ]);
  }

  return overdue.length;
}
