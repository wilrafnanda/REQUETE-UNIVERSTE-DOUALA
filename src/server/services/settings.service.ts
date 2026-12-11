import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appSettings, entities, programs, requestTypes } from '../../db/schema.ts';

export interface FeatureFlags {
  ENABLE_REJECTION: boolean;
  ENABLE_STUDENT_COMPLEMENT: boolean;
}

export async function getFeatureFlags(): Promise<FeatureFlags> {
  const rows = await db.select().from(appSettings);
  const map = new Map<string, unknown>();
  for (const row of rows) {
    map.set(row.key, row.value);
  }
  return {
    ENABLE_REJECTION:
      typeof map.get('ENABLE_REJECTION') === 'boolean'
        ? (map.get('ENABLE_REJECTION') as boolean)
        : true,
    ENABLE_STUDENT_COMPLEMENT:
      typeof map.get('ENABLE_STUDENT_COMPLEMENT') === 'boolean'
        ? (map.get('ENABLE_STUDENT_COMPLEMENT') as boolean)
        : true,
  };
}

export async function updateFeatureFlags(
  updates: Partial<FeatureFlags>,
): Promise<FeatureFlags> {
  const entries = Object.entries(updates).filter(
    ([, val]) => typeof val === 'boolean',
  );
  for (const [key, value] of entries) {
    await db
      .insert(appSettings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      });
  }
  return getFeatureFlags();
}

export async function listActiveEntities() {
  return db
    .select()
    .from(entities)
    .where(eq(entities.isActive, true))
    .orderBy(asc(entities.kind), asc(entities.name));
}

export async function listPrograms() {
  return db.select().from(programs).orderBy(asc(programs.name));
}

export async function listRequestTypes() {
  return db
    .select({
      id: requestTypes.id,
      code: requestTypes.code,
      labelFr: requestTypes.labelFr,
      descriptionFr: requestTypes.descriptionFr,
      targetKind: requestTypes.targetKind,
      targetEntityId: requestTypes.targetEntityId,
      targetEntityName: entities.name,
      requiresValidation: requestTypes.requiresValidation,
      detailsSchema: requestTypes.detailsSchema,
      isActive: requestTypes.isActive,
    })
    .from(requestTypes)
    .leftJoin(entities, eq(requestTypes.targetEntityId, entities.id))
    .orderBy(asc(requestTypes.code));
}
