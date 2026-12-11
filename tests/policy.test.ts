import { describe, expect, it } from 'vitest';
import { can } from '../src/server/policy.ts';
import type { AuthUser } from '../src/server/types.ts';

const student: AuthUser = {
  id: 'stu-1',
  login: '20260001',
  displayName: 'Etudiant 1',
  kind: 'STUDENT',
  entityId: 'dept-info',
  entityKind: 'DEPARTMENT',
  entityName: 'Info',
  studentRegistryId: 'reg-1',
  isActive: true,
};

const deptAdmin: AuthUser = {
  id: 'adm-info',
  login: 'admin.info',
  displayName: 'Admin Info',
  kind: 'ENTITY_ADMIN',
  entityId: 'dept-info',
  entityKind: 'DEPARTMENT',
  entityName: 'Info',
  studentRegistryId: null,
  isActive: true,
};

const deptSub: AuthUser = {
  id: 'sub-info',
  login: 'sub.info',
  displayName: 'Sub Info',
  kind: 'SUBCONTRACTOR',
  entityId: 'dept-info',
  entityKind: 'DEPARTMENT',
  entityName: 'Info',
  studentRegistryId: null,
  isActive: true,
};

const teacher: AuthUser = {
  id: 'prof-1',
  login: 'prof.dupont',
  displayName: 'Prof Dupont',
  kind: 'TEACHER',
  entityId: 'dept-info',
  entityKind: 'DEPARTMENT',
  entityName: 'Info',
  studentRegistryId: null,
  isActive: true,
};

const adminAdmin: AuthUser = {
  id: 'adm-dir',
  login: 'admin.administration',
  displayName: 'Admin Direction',
  kind: 'ENTITY_ADMIN',
  entityId: 'admin-ent',
  entityKind: 'ADMINISTRATION',
  entityName: 'Administration',
  studentRegistryId: null,
  isActive: true,
};

const itAdmin: AuthUser = {
  id: 'adm-it',
  login: 'admin.it',
  displayName: 'Admin IT',
  kind: 'ENTITY_ADMIN',
  entityId: 'it-ent',
  entityKind: 'IT_UNIT',
  entityName: 'Cellule Informatique',
  studentRegistryId: null,
  isActive: true,
};

describe('RBAC policy module can()', () => {
  it('allows only students to create requests', () => {
    expect(can(student, 'request:create')).toBe(true);
    expect(can(deptAdmin, 'request:create')).toBe(false);
    expect(can(deptSub, 'request:create')).toBe(false);
    expect(can(teacher, 'request:create')).toBe(false);
    expect(can(adminAdmin, 'request:create')).toBe(false);
  });

  it('scopes student visibility strictly to own requests and blocks internal threads', () => {
    expect(can(student, 'request:view', { studentId: 'stu-1' })).toBe(true);
    expect(can(student, 'request:view', { studentId: 'stu-2' })).toBe(false);
    expect(
      can(student, 'request:internal_comment:view', { studentId: 'stu-1' }),
    ).toBe(false);
    expect(can(student, 'messaging:use')).toBe(false);
    expect(can(student, 'request:transfer', { studentId: 'stu-1' })).toBe(false);
  });

  it('restricts teachers to assigned R3 or verification requests and transfers back to own department only', () => {
    expect(
      can(teacher, 'request:view', {
        currentEntityId: 'dept-info',
        assigneeId: 'other-user',
        typeCode: 'R3',
      }),
    ).toBe(false);

    expect(
      can(teacher, 'request:view', {
        currentEntityId: 'dept-info',
        assigneeId: 'prof-1',
        typeCode: 'R3',
      }),
    ).toBe(true);

    expect(
      can(teacher, 'request:view', {
        currentEntityId: 'dept-info',
        hasVerificationForTeacher: true,
      }),
    ).toBe(true);

    expect(
      can(teacher, 'request:transfer', {
        currentEntityId: 'dept-info',
        assigneeId: 'prof-1',
        typeCode: 'R3',
        transferToEntityId: 'dept-info',
      }),
    ).toBe(true);

    expect(
      can(teacher, 'request:transfer', {
        currentEntityId: 'dept-info',
        assigneeId: 'prof-1',
        typeCode: 'R3',
        transferToEntityId: 'admin-ent',
      }),
    ).toBe(false);
  });

  it('enforces entity admin vs subcontractor vs special entity privileges', () => {
    expect(
      can(deptAdmin, 'account:manage_subcontractors', {
        targetEntityId: 'dept-info',
      }),
    ).toBe(true);
    expect(
      can(deptSub, 'account:manage_subcontractors', {
        targetEntityId: 'dept-info',
      }),
    ).toBe(false);
    expect(
      can(deptAdmin, 'account:manage_teachers', {
        targetEntityId: 'dept-info',
      }),
    ).toBe(true);
    expect(
      can(itAdmin, 'account:manage_teachers', {
        targetEntityId: 'it-ent',
      }),
    ).toBe(false);

    expect(can(adminAdmin, 'config:edit_request_types')).toBe(true);
    expect(can(itAdmin, 'config:edit_request_types')).toBe(false);

    expect(can(itAdmin, 'registry:import')).toBe(true);
    expect(can(adminAdmin, 'registry:import')).toBe(false);
  });
});
