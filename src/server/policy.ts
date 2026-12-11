import type { AuthUser } from './types.ts';

export type PolicyAction =
  | 'request:create'
  | 'request:view'
  | 'request:process'
  | 'request:transfer'
  | 'request:validate'
  | 'request:internal_comment:view'
  | 'request:internal_comment:create'
  | 'request:student_message:view'
  | 'request:student_message:create'
  | 'request:attachment:upload_student'
  | 'request:attachment:upload_internal'
  | 'messaging:use'
  | 'verification:create'
  | 'verification:view'
  | 'verification:answer'
  | 'account:manage_subcontractors'
  | 'account:manage_teachers'
  | 'account:update_user'
  | 'config:edit_request_types'
  | 'config:edit_settings'
  | 'registry:import'
  | 'stats:view';

export interface PolicyResource {
  studentId?: string;
  departmentId?: string;
  currentEntityId?: string;
  assigneeId?: string | null;
  typeCode?: string;
  status?: string;
  targetEntityId?: string;
  targetUserKind?: string;
  hasPendingTransferToEntity?: boolean;
  hasPendingTransferToUser?: boolean;
  hasVerificationForTeacher?: boolean;
  verificationTeacherId?: string;
  transferToEntityId?: string;
  isStudentComplementEnabled?: boolean;
}

/**
 * Central RBAC Policy Module implementing Section 5 & Section 6 permissions matrix.
 * Every endpoint enforces authorization through this pure function.
 */
export function can(
  user: AuthUser,
  action: PolicyAction,
  resource: PolicyResource = {},
): boolean {
  if (!user || !user.isActive) return false;

  switch (action) {
    case 'request:create':
      return user.kind === 'STUDENT';

    case 'request:view': {
      if (user.kind === 'STUDENT') {
        return resource.studentId === user.id;
      }
      if (user.kind === 'TEACHER') {
        const isAssignedR3 =
          resource.currentEntityId === user.entityId &&
          resource.assigneeId === user.id &&
          resource.typeCode === 'R3';
        return Boolean(
          isAssignedR3 ||
            resource.hasVerificationForTeacher ||
            resource.hasPendingTransferToUser,
        );
      }
      // ENTITY_ADMIN or SUBCONTRACTOR
      return Boolean(
        resource.currentEntityId === user.entityId ||
          resource.hasPendingTransferToEntity,
      );
    }

    case 'request:process': {
      if (user.kind === 'STUDENT') return false;
      if (user.kind === 'TEACHER') {
        return Boolean(
          resource.currentEntityId === user.entityId &&
            resource.assigneeId === user.id &&
            resource.typeCode === 'R3',
        );
      }
      return resource.currentEntityId === user.entityId;
    }

    case 'request:transfer': {
      if (user.kind === 'STUDENT') return false;
      if (user.kind === 'TEACHER') {
        const ownsAssigned =
          resource.currentEntityId === user.entityId &&
          resource.assigneeId === user.id &&
          resource.typeCode === 'R3';
        if (!ownsAssigned) return false;
        if (resource.transferToEntityId) {
          // Teachers can transfer back to their own department only
          return resource.transferToEntityId === user.entityId;
        }
        return true;
      }
      return resource.currentEntityId === user.entityId;
    }

    case 'request:validate': {
      return (
        user.entityKind === 'ADMINISTRATION' &&
        (user.kind === 'ENTITY_ADMIN' || user.kind === 'SUBCONTRACTOR') &&
        resource.currentEntityId === user.entityId
      );
    }

    case 'request:internal_comment:view':
    case 'request:internal_comment:create': {
      if (user.kind === 'STUDENT') return false;
      return can(user, 'request:view', resource);
    }

    case 'request:student_message:view':
      return can(user, 'request:view', resource);

    case 'request:student_message:create': {
      if (!resource.isStudentComplementEnabled) return false;
      if (user.kind === 'STUDENT') {
        return (
          resource.studentId === user.id &&
          resource.status === 'WAITING_STUDENT'
        );
      }
      if (user.kind === 'TEACHER') return false;
      return resource.currentEntityId === user.entityId;
    }

    case 'request:attachment:upload_student': {
      if (user.kind === 'STUDENT') {
        return (
          resource.studentId === user.id &&
          resource.status !== 'CLOSED' &&
          resource.status !== 'REJECTED'
        );
      }
      return can(user, 'request:process', resource);
    }

    case 'request:attachment:upload_internal': {
      if (user.kind === 'STUDENT') return false;
      return can(user, 'request:view', resource);
    }

    case 'messaging:use':
      return user.kind !== 'STUDENT';

    case 'verification:create': {
      return (
        (user.kind === 'ENTITY_ADMIN' || user.kind === 'SUBCONTRACTOR') &&
        user.entityKind === 'DEPARTMENT' &&
        resource.currentEntityId === user.entityId &&
        resource.typeCode === 'R3'
      );
    }

    case 'verification:view': {
      if (user.kind === 'STUDENT') return false;
      if (user.kind === 'TEACHER') {
        return resource.verificationTeacherId === user.id;
      }
      return user.entityKind === 'DEPARTMENT' && resource.currentEntityId === user.entityId;
    }

    case 'verification:answer': {
      return (
        user.kind === 'TEACHER' &&
        resource.verificationTeacherId === user.id
      );
    }

    case 'account:manage_subcontractors': {
      return (
        user.kind === 'ENTITY_ADMIN' &&
        (!resource.targetEntityId || resource.targetEntityId === user.entityId)
      );
    }

    case 'account:manage_teachers': {
      return (
        user.kind === 'ENTITY_ADMIN' &&
        user.entityKind === 'DEPARTMENT' &&
        (!resource.targetEntityId || resource.targetEntityId === user.entityId)
      );
    }

    case 'account:update_user': {
      if (user.kind !== 'ENTITY_ADMIN') return false;
      if (resource.targetEntityId && resource.targetEntityId !== user.entityId) {
        return false;
      }
      if (resource.targetUserKind === 'TEACHER') {
        return user.entityKind === 'DEPARTMENT';
      }
      return resource.targetUserKind === 'SUBCONTRACTOR';
    }

    case 'config:edit_request_types':
    case 'config:edit_settings': {
      return (
        user.kind === 'ENTITY_ADMIN' && user.entityKind === 'ADMINISTRATION'
      );
    }

    case 'registry:import': {
      return user.kind === 'ENTITY_ADMIN' && user.entityKind === 'IT_UNIT';
    }

    case 'stats:view':
      return user.kind !== 'STUDENT';

    default:
      return false;
  }
}
