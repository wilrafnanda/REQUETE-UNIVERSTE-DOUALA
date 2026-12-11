import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.ts';
import type { AuthUser } from '../types.ts';
import {
  loadAuthUserById,
  verifyAccessToken,
} from '../services/auth.service.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { eq } from 'drizzle-orm';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(
        401,
        'UNAUTHORIZED',
        'Authentification requise (jeton manquant).',
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Jeton d’authentification vide.');
    }

    // 1. Try internal JWT first
    try {
      const payload = verifyAccessToken(token);
      const authUser = await loadAuthUserById(payload.sub);
      if (!authUser) {
        throw new AppError(401, 'UNAUTHORIZED', 'Compte introuvable ou désactivé.');
      }
      req.user = authUser;
      next();
      return;
    } catch (jwtErr) {
      if (jwtErr instanceof AppError) throw jwtErr;
      // Fall through to Firebase ID token verification
    }

    // 2. Fallback: verify Firebase ID token via firebase-admin
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.uid, decoded.uid))
        .limit(1);
      if (rows[0]) {
        const authUser = await loadAuthUserById(rows[0].id);
        if (authUser) {
          req.user = authUser;
          next();
          return;
        }
      }
    } catch {
      // Ignore and throw standard 401
    }

    throw new AppError(401, 'UNAUTHORIZED', 'Session expirée ou jeton invalide.');
  } catch (err) {
    next(err);
  }
}

export function requireNonStudent(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentification requise.'));
    return;
  }
  if (req.user.kind === 'STUDENT') {
    next(
      new AppError(
        403,
        'FORBIDDEN',
        'Accès réservé aux acteurs internes de l’université.',
      ),
    );
    return;
  }
  next();
}

export function verifyCookieMutationOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host || hasCustomHeader) {
        next();
        return;
      }
      next(new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Origine non autorisée.'));
      return;
    } catch {
      next(new AppError(403, 'CSRF_ORIGIN_INVALID', 'Origine invalide.'));
      return;
    }
  }
  next();
}
