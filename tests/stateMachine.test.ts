import { describe, expect, it } from 'vitest';
import { AppError } from '../src/server/errors.ts';
import { assertValidTransition, canTransition } from '../src/server/stateMachine.ts';

describe('Request lifecycle state machine', () => {
  it('allows standard progression SUBMITTED -> ROUTED -> IN_PROGRESS -> PROCESSED -> CLOSED', () => {
    expect(canTransition('SUBMITTED', 'ROUTED').allowed).toBe(true);
    expect(canTransition('ROUTED', 'IN_PROGRESS').allowed).toBe(true);
    expect(canTransition('IN_PROGRESS', 'PROCESSED').allowed).toBe(true);
    expect(canTransition('PROCESSED', 'CLOSED').allowed).toBe(true);
  });

  it('prevents skipping IN_VALIDATION when validationRequired is true', () => {
    const res = canTransition('IN_PROGRESS', 'PROCESSED', {
      validationRequired: true,
      isValidated: false,
    });
    expect(res.allowed).toBe(false);

    expect(
      canTransition('IN_PROGRESS', 'IN_VALIDATION', {
        validationRequired: true,
      }).allowed,
    ).toBe(true);

    expect(
      canTransition('IN_VALIDATION', 'PROCESSED', {
        validationRequired: true,
        isValidated: true,
      }).allowed,
    ).toBe(true);
  });

  it('respects ENABLE_REJECTION and ENABLE_STUDENT_COMPLEMENT flags', () => {
    expect(
      canTransition('IN_PROGRESS', 'REJECTED', { enableRejection: false })
        .allowed,
    ).toBe(false);
    expect(
      canTransition('IN_PROGRESS', 'REJECTED', { enableRejection: true })
        .allowed,
    ).toBe(true);
    expect(
      canTransition('IN_PROGRESS', 'WAITING_STUDENT', {
        enableStudentComplement: false,
      }).allowed,
    ).toBe(false);
    expect(
      canTransition('IN_PROGRESS', 'WAITING_STUDENT', {
        enableStudentComplement: true,
      }).allowed,
    ).toBe(true);
  });

  it('throws 409 AppError on invalid transitions such as CLOSED -> IN_PROGRESS', () => {
    expect(() => assertValidTransition('CLOSED', 'IN_PROGRESS')).toThrowError(
      AppError,
    );
    try {
      assertValidTransition('ROUTED', 'CLOSED');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(409);
    }
  });
});
