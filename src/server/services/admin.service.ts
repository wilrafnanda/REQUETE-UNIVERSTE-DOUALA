import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  entities,
  programs,
  requestTransfers,
  requestTypes,
  requests,
  studentRegistry,
  users,
  verificationRequests,
} from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import { can } from '../policy.ts';
import type { AuthUser, RequestTargetKind } from '../types.ts';
import { hashPassword } from '../utils/password.ts';

export async function listEntityStaff(user: AuthUser, entityId: string) {
  if (
    user.kind === 'STUDENT' ||
    (user.entityId !== entityId && user.kind !== 'ENTITY_ADMIN')
  ) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé à cette liste.');
  }
  if (user.entityId !== entityId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Vous ne pouvez consulter que les membres de votre propre service.',
    );
  }

  return db
    .select({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      kind: users.kind,
      jobTitle: users.jobTitle,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.entityId, entityId))
    .orderBy(asc(users.kind), asc(users.displayName));
}

export async function createSubcontractor(
  user: AuthUser,
  targetEntityId: string,
  input: {
    login: string;
    displayName: string;
    password: string;
    jobTitle?: string;
  },
) {
  if (
    !can(user, 'account:manage_subcontractors', {
      targetEntityId,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'administrateur du service peut créer un sous-traitant.",
    );
  }

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.login, input.login.trim()))
    .limit(1);
  if (existing.length > 0) {
    throw new AppError(409, 'LOGIN_TAKEN', 'Cet identifiant est déjà utilisé.');
  }

  const passwordHash = await hashPassword(input.password);
  const [created] = await db
    .insert(users)
    .values({
      kind: 'SUBCONTRACTOR',
      login: input.login.trim(),
      passwordHash,
      displayName: input.displayName.trim(),
      entityId: targetEntityId,
      parentAdminId: user.id,
      jobTitle: input.jobTitle?.trim() || 'Sous-traitant',
      isActive: true,
    })
    .returning({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      kind: users.kind,
      entityId: users.entityId,
      jobTitle: users.jobTitle,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  return created;
}

export async function createTeacher(
  user: AuthUser,
  departmentId: string,
  input: {
    login: string;
    displayName: string;
    password: string;
  },
) {
  if (
    !can(user, 'account:manage_teachers', {
      targetEntityId: departmentId,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'administrateur d'un département peut créer un compte enseignant.",
    );
  }

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.login, input.login.trim()))
    .limit(1);
  if (existing.length > 0) {
    throw new AppError(409, 'LOGIN_TAKEN', 'Cet identifiant est déjà utilisé.');
  }

  const passwordHash = await hashPassword(input.password);
  const [created] = await db
    .insert(users)
    .values({
      kind: 'TEACHER',
      login: input.login.trim(),
      passwordHash,
      displayName: input.displayName.trim(),
      entityId: departmentId,
      parentAdminId: user.id,
      jobTitle: 'teaching',
      isActive: true,
    })
    .returning({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      kind: users.kind,
      entityId: users.entityId,
      jobTitle: users.jobTitle,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  return created;
}

export async function updateManagedUser(
  user: AuthUser,
  targetUserId: string,
  input: { isActive?: boolean; resetPassword?: string },
) {
  const targetRows = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  const target = targetRows[0];
  if (!target) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Compte introuvable.');
  }

  if (
    !can(user, 'account:update_user', {
      targetEntityId: target.entityId ?? undefined,
      targetUserKind: target.kind,
    })
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'êtes pas autorisé à modifier ce compte.",
    );
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof input.isActive === 'boolean') {
    updates['isActive'] = input.isActive;
  }
  if (input.resetPassword) {
    updates['passwordHash'] = await hashPassword(input.resetPassword);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, targetUserId))
    .returning({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      kind: users.kind,
      jobTitle: users.jobTitle,
      isActive: users.isActive,
    });

  return updated;
}

export async function updateRequestTypeConfig(
  user: AuthUser,
  typeId: string,
  input: {
    requiresValidation?: boolean;
    targetKind?: RequestTargetKind;
    targetEntityId?: string | null;
    isActive?: boolean;
  },
) {
  if (!can(user, 'config:edit_request_types')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'administrateur de l'Administration Générale peut modifier le routage et les règles de validation.",
    );
  }

  const existing = await db
    .select()
    .from(requestTypes)
    .where(eq(requestTypes.id, typeId))
    .limit(1);
  if (!existing[0]) {
    throw new AppError(404, 'REQUEST_TYPE_NOT_FOUND', 'Type de requête introuvable.');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof input.requiresValidation === 'boolean') {
    updates['requiresValidation'] = input.requiresValidation;
  }
  if (input.targetKind) {
    updates['targetKind'] = input.targetKind;
    if (input.targetKind === 'DEPARTMENT_OF_STUDENT') {
      updates['targetEntityId'] = null;
    } else if (input.targetEntityId) {
      updates['targetEntityId'] = input.targetEntityId;
    }
  } else if (input.targetEntityId !== undefined) {
    updates['targetEntityId'] = input.targetEntityId;
  }
  if (typeof input.isActive === 'boolean') {
    updates['isActive'] = input.isActive;
  }

  const [updated] = await db
    .update(requestTypes)
    .set(updates)
    .where(eq(requestTypes.id, typeId))
    .returning();

  return updated;
}

export async function importStudentRegistryCsv(
  user: AuthUser,
  csvText: string,
  dryRun = false,
) {
  if (!can(user, 'registry:import')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Seul l'administrateur de la Cellule Informatique peut importer le registre étudiant.",
    );
  }

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'Le fichier CSV est vide.');
  }

  // Detect header
  const firstCols = lines[0]!.split(/[,;]/).map((c) => c.trim().toLowerCase());
  const startIndex = firstCols.includes('matricule') ? 1 : 0;

  const allDepartments = await db
    .select()
    .from(entities)
    .where(eq(entities.kind, 'DEPARTMENT'));
  const allPrograms = await db.select().from(programs);

  const deptByCode = new Map(allDepartments.map((d) => [d.code.toUpperCase(), d]));
  const progByCode = new Map(
    allPrograms.map((p) => [`${p.departmentId}:${p.code.toUpperCase()}`, p]),
  );

  const errors: Array<{ line: number; matricule?: string; reason: string }> = [];
  const validRows: Array<{
    matricule: string;
    lastName: string;
    firstName: string;
    birthDate: string | null;
    departmentId: string;
    programId: string;
    academicYear: string;
  }> = [];

  for (let i = startIndex; i < lines.length; i++) {
    const lineNum = i + 1;
    const cols = lines[i]!.split(/[,;]/).map((c) => c.trim());
    // Expected: matricule,last_name,first_name,birth_date,department_code,program_code,academic_year
    if (cols.length < 7) {
      errors.push({
        line: lineNum,
        matricule: cols[0],
        reason:
          'Nombre de colonnes insuffisant (attendu : matricule,nom,prenom,date_naissance,code_dept,code_filiere,annee).',
      });
      continue;
    }

    const [
      matricule,
      lastName,
      firstName,
      birthDate,
      deptCode,
      progCode,
      academicYear,
    ] = cols;

    if (!matricule || !lastName || !firstName || !academicYear) {
      errors.push({
        line: lineNum,
        matricule,
        reason: 'Champs obligatoires manquants (matricule, nom, prénom ou année).',
      });
      continue;
    }

    const dept = deptByCode.get((deptCode ?? '').toUpperCase());
    if (!dept) {
      errors.push({
        line: lineNum,
        matricule,
        reason: `Code département inconnu : ${deptCode}`,
      });
      continue;
    }

    const prog = progByCode.get(`${dept.id}:${(progCode ?? '').toUpperCase()}`);
    if (!prog) {
      errors.push({
        line: lineNum,
        matricule,
        reason: `Code filière inconnu pour ${dept.code} : ${progCode}`,
      });
      continue;
    }

    validRows.push({
      matricule,
      lastName,
      firstName,
      birthDate: birthDate || null,
      departmentId: dept.id,
      programId: prog.id,
      academicYear,
    });
  }

  let importedCount = 0;
  if (!dryRun && validRows.length > 0) {
    for (const row of validRows) {
      await db
        .insert(studentRegistry)
        .values({
          ...row,
          isActivated: false,
        })
        .onConflictDoUpdate({
          target: studentRegistry.matricule,
          set: {
            lastName: row.lastName,
            firstName: row.firstName,
            birthDate: row.birthDate,
            departmentId: row.departmentId,
            programId: row.programId,
            academicYear: row.academicYear,
            updatedAt: new Date(),
          },
        });
      importedCount++;
    }
  }

  return {
    dryRun,
    totalRows: lines.length - startIndex,
    validCount: validRows.length,
    importedCount,
    errorCount: errors.length,
    preview: validRows.slice(0, 10),
    errors,
  };
}

export async function getStatsOverview(user: AuthUser) {
  if (user.kind === 'STUDENT') {
    const myReqs = await db
      .select({ status: requests.status })
      .from(requests)
      .where(eq(requests.studentId, user.id));
    const byStatus: Record<string, number> = {};
    for (const r of myReqs) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    }
    return {
      totalRequests: myReqs.length,
      byStatus,
      byType: {},
      avgProcessingHours: 0,
      overdueVerifications: 0,
      pendingTransfersIncoming: 0,
      assignedToMe: 0,
    };
  }

  if (!can(user, 'stats:view') || !user.entityId) {
    throw new AppError(403, 'FORBIDDEN', 'Accès refusé aux statistiques.');
  }

  const scopedRequests =
    user.kind === 'TEACHER'
      ? await db
          .select({
            id: requests.id,
            status: requests.status,
            typeCode: requestTypes.code,
            assigneeId: requests.assigneeId,
            createdAt: requests.createdAt,
            closedAt: requests.closedAt,
          })
          .from(requests)
          .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
          .where(
            and(
              eq(requests.currentEntityId, user.entityId),
              eq(requests.assigneeId, user.id),
            ),
          )
      : await db
          .select({
            id: requests.id,
            status: requests.status,
            typeCode: requestTypes.code,
            assigneeId: requests.assigneeId,
            createdAt: requests.createdAt,
            closedAt: requests.closedAt,
          })
          .from(requests)
          .innerJoin(requestTypes, eq(requests.typeId, requestTypes.id))
          .where(eq(requests.currentEntityId, user.entityId));

  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  let totalHours = 0;
  let closedCount = 0;
  let assignedToMe = 0;

  for (const r of scopedRequests) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    byType[r.typeCode] = (byType[r.typeCode] ?? 0) + 1;
    if (r.assigneeId === user.id && r.status !== 'CLOSED' && r.status !== 'REJECTED') {
      assignedToMe++;
    }
    if (r.closedAt) {
      closedCount++;
      totalHours +=
        (new Date(r.closedAt).getTime() - new Date(r.createdAt).getTime()) /
        3_600_000;
    }
  }

  const now = new Date();
  const overdueRows =
    user.kind === 'TEACHER'
      ? await db
          .select({ count: sql<number>`count(*)::int` })
          .from(verificationRequests)
          .where(
            and(
              eq(verificationRequests.teacherId, user.id),
              eq(verificationRequests.status, 'PENDING'),
              sql`${verificationRequests.dueDate} < ${now}`,
            ),
          )
      : await db
          .select({ count: sql<number>`count(*)::int` })
          .from(verificationRequests)
          .innerJoin(requests, eq(verificationRequests.requestId, requests.id))
          .where(
            and(
              eq(requests.currentEntityId, user.entityId),
              eq(verificationRequests.status, 'PENDING'),
              sql`${verificationRequests.dueDate} < ${now}`,
            ),
          );

  const pendingTransfersRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(requestTransfers)
    .where(
      and(
        user.kind === 'TEACHER'
          ? eq(requestTransfers.toUserId, user.id)
          : eq(requestTransfers.toEntityId, user.entityId),
        eq(requestTransfers.status, 'PENDING'),
      ),
    );

  return {
    totalRequests: scopedRequests.length,
    byStatus,
    byType,
    avgProcessingHours:
      closedCount > 0 ? Math.round((totalHours / closedCount) * 10) / 10 : 0,
    overdueVerifications: overdueRows[0]?.count ?? 0,
    pendingTransfersIncoming: pendingTransfersRows[0]?.count ?? 0,
    assignedToMe,
  };
}

export async function listStudentRegistry(user: AuthUser) {
  if (!can(user, 'registry:import')) {
    throw new AppError(403, 'FORBIDDEN', 'Accès réservé à la Cellule Informatique.');
  }

  return db
    .select({
      id: studentRegistry.id,
      matricule: studentRegistry.matricule,
      lastName: studentRegistry.lastName,
      firstName: studentRegistry.firstName,
      birthDate: studentRegistry.birthDate,
      academicYear: studentRegistry.academicYear,
      isActivated: studentRegistry.isActivated,
      departmentName: entities.name,
      departmentCode: entities.code,
      programName: programs.name,
      programCode: programs.code,
    })
    .from(studentRegistry)
    .innerJoin(entities, eq(studentRegistry.departmentId, entities.id))
    .innerJoin(programs, eq(studentRegistry.programId, programs.id))
    .orderBy(asc(studentRegistry.matricule));
}
