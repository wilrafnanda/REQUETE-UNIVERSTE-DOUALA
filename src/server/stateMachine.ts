import { AppError } from './errors.ts';
import type { RequestStatus } from './types.ts';

const ALLOWED_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  SUBMITTED: ['ROUTED'],
  ROUTED: ['IN_PROGRESS', 'PENDING_TRANSFER'],
  IN_PROGRESS: [
    'PENDING_TRANSFER',
    'IN_VALIDATION',
    'PROCESSED',
    'WAITING_STUDENT',
    'REJECTED',
  ],
  PENDING_TRANSFER: ['IN_PROGRESS', 'ROUTED'],
  WAITING_STUDENT: ['IN_PROGRESS', 'IN_VALIDATION', 'PROCESSED', 'REJECTED'],
  IN_VALIDATION: ['PROCESSED', 'IN_PROGRESS', 'PENDING_TRANSFER', 'REJECTED'],
  PROCESSED: ['CLOSED'],
  CLOSED: [],
  REJECTED: [],
};

export interface TransitionContext {
  validationRequired?: boolean;
  isValidated?: boolean;
  enableRejection?: boolean;
  enableStudentComplement?: boolean;
}

export function canTransition(
  from: RequestStatus,
  to: RequestStatus,
  ctx: TransitionContext = {},
): { allowed: boolean; reason?: string } {
  const targets = ALLOWED_TRANSITIONS[from] ?? [];
  if (!targets.includes(to)) {
    return {
      allowed: false,
      reason: `Transition de statut invalide de ${from} vers ${to}.`,
    };
  }

  if (to === 'PROCESSED' && ctx.validationRequired && !ctx.isValidated) {
    return {
      allowed: false,
      reason:
        "Cette requête nécessite une validation préalable par l'Administration Générale avant d'être marquée comme traitée.",
    };
  }

  if (to === 'REJECTED' && ctx.enableRejection === false) {
    return {
      allowed: false,
      reason: 'Le rejet des requêtes est actuellement désactivé.',
    };
  }

  if (to === 'WAITING_STUDENT' && ctx.enableStudentComplement === false) {
    return {
      allowed: false,
      reason: "La demande de complément étudiant est actuellement désactivée.",
    };
  }

  return { allowed: true };
}

export function assertValidTransition(
  from: RequestStatus,
  to: RequestStatus,
  ctx: TransitionContext = {},
): void {
  const result = canTransition(from, to, ctx);
  if (!result.allowed) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', result.reason!, {
      from,
      to,
    });
  }
}
