import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import {
  requireAuth,
  requireNonStudent,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  createSubcontractor,
  createTeacher,
  getStatsOverview,
  importStudentRegistryCsv,
  listEntityStaff,
  listStudentRegistry,
  updateManagedUser,
  updateRequestTypeConfig,
} from '../services/admin.service.ts';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  runOverdueVerificationReminders,
} from '../services/notification.service.ts';
import {
  getFeatureFlags,
  listActiveEntities,
  listPrograms,
  listRequestTypes,
  updateFeatureFlags,
} from '../services/settings.service.ts';

const router = Router();

// Reference data (authenticated)
router.get('/entities', requireAuth, async (_req, res, next) => {
  try {
    const items = await listActiveEntities();
    res.json({ entities: items });
  } catch (err) {
    next(err);
  }
});

router.get('/programs', requireAuth, async (_req, res, next) => {
  try {
    const items = await listPrograms();
    res.json({ programs: items });
  } catch (err) {
    next(err);
  }
});

router.get('/request-types', requireAuth, async (_req, res, next) => {
  try {
    const items = await listRequestTypes();
    res.json({ requestTypes: items });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/request-types/:id',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        requiresValidation: z.boolean().optional(),
        targetKind: z.enum(['DEPARTMENT_OF_STUDENT', 'ENTITY']).optional(),
        targetEntityId: z.string().uuid().nullable().optional(),
        isActive: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Configuration invalide.',
          parsed.error.flatten(),
        );
      }
      const updated = await updateRequestTypeConfig(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.json({ requestType: updated });
    } catch (err) {
      next(err);
    }
  },
);

// Accounts
router.get(
  '/entities/:id/subcontractors',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const staff = await listEntityStaff(req.user!, String(req.params['id']));
      res.json({ users: staff });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/entities/:id/subcontractors',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        login: z.string().trim().min(3, "L'identifiant est requis."),
        displayName: z.string().trim().min(2, 'Le nom complet est requis.'),
        password: z
          .string()
          .min(8, 'Le mot de passe doit contenir au moins 8 caractères.'),
        jobTitle: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Données de sous-traitant invalides.',
          parsed.error.flatten(),
        );
      }
      const created = await createSubcontractor(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.status(201).json({ user: created });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/departments/:id/teachers',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        login: z.string().trim().min(3, "L'identifiant est requis."),
        displayName: z.string().trim().min(2, 'Le nom complet est requis.'),
        password: z
          .string()
          .min(8, 'Le mot de passe doit contenir au moins 8 caractères.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Données enseignant invalides.',
          parsed.error.flatten(),
        );
      }
      const created = await createTeacher(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.status(201).json({ user: created });
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/users/:id',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        isActive: z.boolean().optional(),
        resetPassword: z.string().min(8).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Paramètres de mise à jour invalides.',
          parsed.error.flatten(),
        );
      }
      const updated = await updateManagedUser(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  },
);

// Student registry (IT Unit Admin)
router.get(
  '/student-registry',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const students = await listStudentRegistry(req.user!);
      res.json({ students });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/student-registry/import',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        csv: z.string().min(1, 'Le contenu CSV est requis.'),
        dryRun: z.boolean().optional().default(false),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Contenu CSV invalide.',
          parsed.error.flatten(),
        );
      }
      const report = await importStudentRegistryCsv(
        req.user!,
        parsed.data.csv,
        parsed.data.dryRun,
      );
      res.json({ report });
    } catch (err) {
      next(err);
    }
  },
);

// Feature settings
router.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    const settings = await getFeatureFlags();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/settings',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (
        req.user!.kind !== 'ENTITY_ADMIN' ||
        req.user!.entityKind !== 'ADMINISTRATION'
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          "Seul l'administrateur de l'Administration Générale peut modifier ces paramètres.",
        );
      }
      const schema = z.object({
        ENABLE_REJECTION: z.boolean().optional(),
        ENABLE_STUDENT_COMPLEMENT: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Paramètres invalides.');
      }
      const settings = await updateFeatureFlags(parsed.data);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  },
);

// Dashboard stats
router.get(
  '/stats/overview',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const stats = await getStatsOverview(req.user!);
      res.json({ stats });
    } catch (err) {
      next(err);
    }
  },
);

// Notifications
router.get(
  '/notifications',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const page = Number(req.query['page'] ?? 1);
      const pageSize = Number(req.query['pageSize'] ?? 20);
      const data = await listUserNotifications(
        req.user!.id,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(pageSize) ? pageSize : 20,
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/notifications/:id/read',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const notification = await markNotificationRead(
        req.user!.id,
        String(req.params['id']),
      );
      if (!notification) {
        throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification introuvable.');
      }
      res.json({ notification });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/notifications/read-all',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await markAllNotificationsRead(req.user!.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/notifications/check-overdue',
  requireAuth,
  requireNonStudent,
  async (_req, res, next) => {
    try {
      const reminded = await runOverdueVerificationReminders();
      res.json({ reminded });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
