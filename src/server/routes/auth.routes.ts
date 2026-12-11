import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import {
  requireAuth,
  verifyCookieMutationOrigin,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  activateStudentAccount,
  authenticateWithFirebaseToken,
  changePassword,
  getUserProfile,
  loadAuthUserById,
  loginWithCredentials,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../services/auth.service.ts';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Trop de tentatives de connexion. Veuillez patienter quelques minutes.',
    },
  },
});

const COOKIE_NAME = 'ga_refresh_token';

function setRefreshCookie(res: import('express').Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
}

function clearRefreshCookie(res: import('express').Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/api/v1/auth',
  });
}

const loginSchema = z.object({
  login: z.string().min(1, "L'identifiant est requis"),
  password: z.string().min(1, 'Le mot de passe est requis'),
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Identifiants invalides.',
        parsed.error.flatten(),
      );
    }

    const result = await loginWithCredentials(
      parsed.data.login,
      parsed.data.password,
    );
    setRefreshCookie(res, result.refreshToken);
    res.json({
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/firebase', authLimiter, async (req, res, next) => {
  try {
    const bodySchema = z.object({ idToken: z.string().min(10) });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Jeton Firebase invalide.');
    }

    const result = await authenticateWithFirebaseToken(parsed.data.idToken);
    setRefreshCookie(res, result.refreshToken);
    res.json({
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
});

const activateSchema = z.object({
  matricule: z.string().min(3, 'Le matricule est requis'),
  birthDate: z.string().optional(),
  password: z
    .string()
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères'),
});

router.post('/activate-student', authLimiter, async (req, res, next) => {
  try {
    const parsed = activateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Données d’activation invalides.',
        parsed.error.flatten(),
      );
    }

    const result = await activateStudentAccount(parsed.data);
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', verifyCookieMutationOrigin, async (req, res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new AppError(401, 'NO_REFRESH_TOKEN', 'Session non trouvée.');
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      clearRefreshCookie(res);
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Session expirée.');
    }

    const authUser = await loadAuthUserById(payload.sub);
    if (!authUser) {
      clearRefreshCookie(res);
      throw new AppError(401, 'UNAUTHORIZED', 'Compte inactif ou introuvable.');
    }

    const accessToken = signAccessToken(authUser);
    const refreshToken = signRefreshToken(authUser);
    setRefreshCookie(res, refreshToken);
    const user = await getUserProfile(authUser.id);
    res.json({ accessToken, user });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', verifyCookieMutationOrigin, (_req, res) => {
  clearRefreshCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await getUserProfile(req.user!.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/change-password',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        currentPassword: z.string().min(1),
        newPassword: z
          .string()
          .min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Mot de passe invalide.',
          parsed.error.flatten(),
        );
      }
      await changePassword(
        req.user!.id,
        parsed.data.currentPassword,
        parsed.data.newPassword,
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
