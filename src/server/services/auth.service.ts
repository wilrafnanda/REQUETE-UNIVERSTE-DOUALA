import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { entities, programs, studentRegistry, users } from '../../db/schema.ts';
import { AppError } from '../errors.ts';
import type { AuthUser, EntityKind, UserKind } from '../types.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';

// Runtime-generated fallback secret when JWT_SECRET is not injected
const JWT_ACCESS_SECRET =
  process.env['JWT_SECRET'] || crypto.randomBytes(32).toString('hex');
const JWT_REFRESH_SECRET =
  process.env['JWT_REFRESH_SECRET'] || crypto.randomBytes(32).toString('hex');

export interface TokenPayload {
  sub: string;
  kind: UserKind;
  type: 'access' | 'refresh';
}

export function signAccessToken(user: AuthUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    kind: user.kind,
    type: 'access',
  };
  return jwt.sign(payload, JWT_ACCESS_SECRET, { expiresIn: '2h' });
}

export function signRefreshToken(user: AuthUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    kind: user.kind,
    type: 'refresh',
  };
  return jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, JWT_ACCESS_SECRET) as TokenPayload;
  if (decoded.type !== 'access') {
    throw new Error('Invalid token type');
  }
  return decoded;
}

export function verifyRefreshToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, JWT_REFRESH_SECRET) as TokenPayload;
  if (decoded.type !== 'refresh') {
    throw new Error('Invalid token type');
  }
  return decoded;
}

export async function loadAuthUserById(userId: string): Promise<AuthUser | null> {
  const rows = await db
    .select({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      kind: users.kind,
      entityId: users.entityId,
      studentRegistryId: users.studentRegistryId,
      isActive: users.isActive,
      entityKind: entities.kind,
      entityName: entities.name,
    })
    .from(users)
    .leftJoin(entities, eq(users.entityId, entities.id))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;

  return {
    id: row.id,
    login: row.login,
    displayName: row.displayName,
    kind: row.kind as UserKind,
    entityId: row.entityId,
    entityKind: (row.entityKind as EntityKind | null) ?? null,
    entityName: row.entityName ?? null,
    studentRegistryId: row.studentRegistryId,
    isActive: row.isActive,
  };
}

export async function getUserProfile(userId: string) {
  const authUser = await loadAuthUserById(userId);
  if (!authUser) {
    throw new AppError(401, 'UNAUTHORIZED', 'Session invalide ou compte désactivé.');
  }

  let studentInfo: {
    matricule: string;
    firstName: string;
    lastName: string;
    academicYear: string;
    departmentName: string;
    programName: string;
  } | null = null;

  if (authUser.studentRegistryId) {
    const regRows = await db
      .select({
        matricule: studentRegistry.matricule,
        firstName: studentRegistry.firstName,
        lastName: studentRegistry.lastName,
        academicYear: studentRegistry.academicYear,
        departmentName: entities.name,
        programName: programs.name,
      })
      .from(studentRegistry)
      .innerJoin(entities, eq(studentRegistry.departmentId, entities.id))
      .innerJoin(programs, eq(studentRegistry.programId, programs.id))
      .where(eq(studentRegistry.id, authUser.studentRegistryId))
      .limit(1);
    studentInfo = regRows[0] ?? null;
  }

  return {
    ...authUser,
    studentInfo,
  };
}

export async function loginWithCredentials(login: string, password: string) {
  const cleanLogin = login.trim();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.login, cleanLogin))
    .limit(1);

  const user = rows[0];
  if (!user) {
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      'Identifiant ou mot de passe incorrect.',
    );
  }
  if (!user.isActive) {
    throw new AppError(
      403,
      'ACCOUNT_DISABLED',
      "Ce compte est désactivé. Veuillez contacter l'administrateur de votre service.",
    );
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      'Identifiant ou mot de passe incorrect.',
    );
  }

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, user.id));

  const authUser = await loadAuthUserById(user.id);
  if (!authUser) {
    throw new AppError(401, 'UNAUTHORIZED', 'Impossible de charger le profil.');
  }

  return {
    user: await getUserProfile(authUser.id),
    accessToken: signAccessToken(authUser),
    refreshToken: signRefreshToken(authUser),
  };
}

export async function activateStudentAccount(params: {
  matricule: string;
  birthDate?: string;
  password: string;
}) {
  const matricule = params.matricule.trim();
  const passwordHash = await hashPassword(params.password);

  const result = await db.transaction(async (tx) => {
    const regRows = await tx
      .select()
      .from(studentRegistry)
      .where(eq(studentRegistry.matricule, matricule))
      .limit(1);

    const reg = regRows[0];
    if (!reg) {
      throw new AppError(
        404,
        'MATRICULE_NOT_FOUND',
        "Aucun étudiant trouvé dans le registre universitaire pour ce matricule.",
      );
    }
    if (reg.isActivated) {
      throw new AppError(
        409,
        'ALREADY_ACTIVATED',
        'Ce compte étudiant est déjà activé. Veuillez vous connecter.',
      );
    }
    if (params.birthDate && reg.birthDate && params.birthDate !== reg.birthDate) {
      throw new AppError(
        400,
        'BIRTH_DATE_MISMATCH',
        'La date de naissance ne correspond pas au registre universitaire.',
      );
    }

    const updatedReg = await tx
      .update(studentRegistry)
      .set({ isActivated: true, updatedAt: new Date() })
      .where(
        sql`${studentRegistry.id} = ${reg.id} AND ${studentRegistry.isActivated} = false`,
      )
      .returning();

    if (updatedReg.length === 0) {
      throw new AppError(
        409,
        'ALREADY_ACTIVATED',
        'Ce compte étudiant vient déjà d’être activé.',
      );
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        kind: 'STUDENT',
        login: reg.matricule,
        passwordHash,
        displayName: `${reg.firstName} ${reg.lastName}`,
        entityId: reg.departmentId,
        studentRegistryId: reg.id,
        jobTitle: 'Étudiant',
        isActive: true,
        lastLoginAt: new Date(),
      })
      .returning();

    return createdUser;
  });

  const authUser = await loadAuthUserById(result.id);
  if (!authUser) {
    throw new AppError(500, 'ACTIVATION_ERROR', "Erreur lors de l'activation.");
  }

  return {
    user: await getUserProfile(authUser.id),
    accessToken: signAccessToken(authUser),
    refreshToken: signRefreshToken(authUser),
  };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
) {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const user = rows[0];
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable.');
  }

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) {
    throw new AppError(
      400,
      'INVALID_CURRENT_PASSWORD',
      'Le mot de passe actuel est incorrect.',
    );
  }

  const newHash = await hashPassword(newPassword);
  await db
    .update(users)
    .set({ passwordHash: newHash, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function authenticateWithFirebaseToken(idToken: string) {
  const decoded = await adminAuth.verifyIdToken(idToken);
  const uid = decoded.uid;
  const email = decoded.email ?? null;

  // Check if user already linked by uid or email/login
  let userRows = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (userRows.length === 0 && email) {
    userRows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
  }

  let user = userRows[0];
  if (!user) {
    // Link to first unlinked active student or reject if unknown;
    // For Cloud SQL Firebase integration compatibility, upsert linked profile if email matches login prefix
    if (email) {
      const loginPrefix = email.split('@')[0];
      if (loginPrefix) {
        const byLogin = await db
          .select()
          .from(users)
          .where(eq(users.login, loginPrefix))
          .limit(1);
        user = byLogin[0];
      }
    }
  }

  if (!user) {
    throw new AppError(
      403,
      'FIREBASE_ACCOUNT_NOT_LINKED',
      "Aucun compte universitaire n'est associé à cette adresse Google. Utilisez votre identifiant universitaire ou activez votre matricule.",
    );
  }

  if (!user.isActive) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Ce compte est désactivé.');
  }

  // Atomic sync of uid & email
  await db
    .update(users)
    .set({
      uid,
      email: email ?? user.email,
      lastLoginAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  const authUser = await loadAuthUserById(user.id);
  if (!authUser) {
    throw new AppError(401, 'UNAUTHORIZED', 'Compte inaccessible.');
  }

  return {
    user: await getUserProfile(authUser.id),
    accessToken: signAccessToken(authUser),
    refreshToken: signRefreshToken(authUser),
  };
}
