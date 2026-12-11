import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  addInternalComment,
  closeRequest,
  createRequest,
  getAttachmentDownload,
  getRequestDetail,
  listInternalComments,
  listRequests,
  listStudentMessages,
  postStudentMessage,
  rejectRequest,
  respondToRequest,
  takeRequest,
  uploadRequestAttachment,
  validateRequest,
} from '../services/request.service.ts';
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
} from '../services/storage.service.ts';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new AppError(
          400,
          'UNSUPPORTED_FILE_TYPE',
          'Format de fichier non autorisé. Formats acceptés : PDF, JPG, PNG.',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      typeId: z.string().uuid('Identifiant de type invalide'),
      subject: z.string().trim().min(3, 'L’objet doit contenir au moins 3 caractères'),
      description: z
        .string()
        .trim()
        .min(5, 'La description doit contenir au moins 5 caractères'),
      details: z.record(z.string(), z.unknown()).default({}),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Données de requête invalides.',
        parsed.error.flatten(),
      );
    }

    const created = await createRequest(req.user!, parsed.data);
    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const page = Number(req.query['page'] ?? 1);
    const pageSize = Number(req.query['pageSize'] ?? 20);
    const result = await listRequests(req.user!, {
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      status:
        typeof req.query['status'] === 'string' && req.query['status']
          ? req.query['status']
          : undefined,
      typeCode:
        typeof req.query['typeCode'] === 'string' && req.query['typeCode']
          ? req.query['typeCode']
          : undefined,
      assigneeId:
        typeof req.query['assigneeId'] === 'string' && req.query['assigneeId']
          ? req.query['assigneeId']
          : undefined,
      search:
        typeof req.query['search'] === 'string' && req.query['search']
          ? req.query['search']
          : undefined,
      fromDate:
        typeof req.query['fromDate'] === 'string' && req.query['fromDate']
          ? req.query['fromDate']
          : undefined,
      toDate:
        typeof req.query['toDate'] === 'string' && req.query['toDate']
          ? req.query['toDate']
          : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const request = await getRequestDetail(req.user!, String(req.params['id']));
    res.json({ request });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/:id/events',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const request = await getRequestDetail(
        req.user!,
        String(req.params['id']),
      );
      res.json({ events: request.events });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/take',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await takeRequest(req.user!, String(req.params['id']));
      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/respond',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        responseText: z
          .string()
          .trim()
          .min(3, 'Veuillez saisir une réponse explicite.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Réponse invalide.',
          parsed.error.flatten(),
        );
      }
      const updated = await respondToRequest(
        req.user!,
        String(req.params['id']),
        parsed.data.responseText,
      );
      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/validate',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({ comment: z.string().optional() });
      const parsed = schema.safeParse(req.body ?? {});
      const updated = await validateRequest(
        req.user!,
        String(req.params['id']),
        parsed.success ? parsed.data.comment : undefined,
      );
      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/reject',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        reason: z.string().trim().min(5, 'Le motif de rejet est obligatoire.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Le motif de rejet est obligatoire.',
          parsed.error.flatten(),
        );
      }
      const updated = await rejectRequest(
        req.user!,
        String(req.params['id']),
        parsed.data.reason,
      );
      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/close',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({ responseText: z.string().optional() });
      const parsed = schema.safeParse(req.body ?? {});
      const updated = await closeRequest(
        req.user!,
        String(req.params['id']),
        parsed.success ? parsed.data.responseText : undefined,
      );
      res.json({ request: updated });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/comments',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const comments = await listInternalComments(
        req.user!,
        String(req.params['id']),
      );
      res.json({ comments });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/comments',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        body: z.string().trim().min(1, 'Le commentaire ne peut pas être vide.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Commentaire invalide.',
          parsed.error.flatten(),
        );
      }
      const comment = await addInternalComment(
        req.user!,
        String(req.params['id']),
        parsed.data.body,
      );
      res.status(201).json({ comment });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/student-messages',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const messages = await listStudentMessages(
        req.user!,
        String(req.params['id']),
      );
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/student-messages',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        body: z.string().trim().min(2, 'Le message est requis.'),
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
      const message = await postStudentMessage(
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
  '/:id/attachments',
  requireAuth,
  upload.single('file'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'MISSING_FILE', 'Aucun fichier fourni.');
      }
      const visibility =
        req.body?.visibility === 'INTERNAL' ? 'INTERNAL' : 'STUDENT';
      const attachment = await uploadRequestAttachment({
        user: req.user!,
        requestId: String(req.params['id']),
        file: req.file,
        visibility,
        verificationId:
          typeof req.body?.verificationId === 'string'
            ? req.body.verificationId
            : undefined,
      });
      res.status(201).json({ attachment });
    } catch (err) {
      next(err);
    }
  },
);

export const attachmentsRouter = Router();

attachmentsRouter.get(
  '/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { attachment, buffer } = await getAttachmentDownload(
        req.user!,
        String(req.params['id']),
      );
      res.setHeader('Content-Type', attachment.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(attachment.originalName)}"`,
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
