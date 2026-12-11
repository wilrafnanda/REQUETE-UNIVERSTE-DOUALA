import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import {
  requireAuth,
  requireNonStudent,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  acceptTransfer,
  cancelTransfer,
  createTransfer,
  listTransfersForUser,
  refuseTransfer,
} from '../services/transfer.service.ts';
import {
  answerVerificationRequest,
  createVerificationRequest,
  listVerificationRequests,
} from '../services/verification.service.ts';
import {
  createConversation,
  getConversationDetail,
  listConversations,
  listInternalDirectory,
  markConversationRead,
  sendConversationMessage,
} from '../services/messaging.service.ts';

const router = Router();

// Transfers
router.get(
  '/transfers',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const transfers = await listTransfersForUser(req.user!);
      res.json({ transfers });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/requests/:id/transfers',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        toEntityId: z.string().uuid('Entité cible invalide'),
        toUserId: z.string().uuid().nullable().optional(),
        reason: z
          .string()
          .trim()
          .min(3, 'Le motif du transfert est obligatoire.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Données de transfert invalides.',
          parsed.error.flatten(),
        );
      }
      const transfer = await createTransfer(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.status(201).json({ transfer });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/transfers/:id/accept',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const transfer = await acceptTransfer(
        req.user!,
        String(req.params['id']),
      );
      res.json({ transfer });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/transfers/:id/refuse',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        reason: z.string().trim().min(3, 'Le motif de refus est obligatoire.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Le motif de refus est obligatoire.',
          parsed.error.flatten(),
        );
      }
      const transfer = await refuseTransfer(
        req.user!,
        String(req.params['id']),
        parsed.data.reason,
      );
      res.json({ transfer });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/transfers/:id/cancel',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const transfer = await cancelTransfer(
        req.user!,
        String(req.params['id']),
      );
      res.json({ transfer });
    } catch (err) {
      next(err);
    }
  },
);

// Verification requests (R3 teacher workflow)
router.post(
  '/requests/:id/verifications',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        teacherId: z.string().uuid('Enseignant invalide'),
        question: z.string().trim().min(5, 'La question est requise.'),
        dueDate: z.string().min(1, "La date d'échéance est requise."),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Données de vérification invalides.',
          parsed.error.flatten(),
        );
      }
      const verification = await createVerificationRequest(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.status(201).json({ verification });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/verifications',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const verifications = await listVerificationRequests(req.user!);
      res.json({ verifications });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/verifications/:id/answer',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        outcome: z.enum(['CONFIRMED', 'TO_CORRECT']),
        proposedMark: z.number().min(0).max(20).nullable().optional(),
        justification: z
          .string()
          .trim()
          .min(3, 'La justification est requise.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Réponse de vérification invalide.',
          parsed.error.flatten(),
        );
      }
      const verification = await answerVerificationRequest(
        req.user!,
        String(req.params['id']),
        parsed.data,
      );
      res.json({ verification });
    } catch (err) {
      next(err);
    }
  },
);

// Internal messaging
router.get(
  '/users/directory',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const users = await listInternalDirectory(req.user!);
      res.json({ users });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/conversations',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversations = await listConversations(req.user!);
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/conversations',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        subject: z.string().trim().min(2, 'Le sujet est requis.'),
        participantIds: z.array(z.string().uuid()).min(1),
        initialMessage: z.string().trim().min(1, 'Le message est requis.'),
        requestId: z.string().uuid().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Conversation invalide.',
          parsed.error.flatten(),
        );
      }
      const conversation = await createConversation(req.user!, parsed.data);
      res.status(201).json({ conversation });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/conversations/:id/messages',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversation = await getConversationDetail(
        req.user!,
        String(req.params['id']),
      );
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/conversations/:id/messages',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        body: z.string().trim().min(1, 'Le message ne peut pas être vide.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Message invalide.',
          parsed.error.flatten(),
        );
      }
      const message = await sendConversationMessage(
        req.user!,
        String(req.params['id']),
        parsed.data.body,
      );
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/conversations/:id/read',
  requireAuth,
  requireNonStudent,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await markConversationRead(req.user!, String(req.params['id']));
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
