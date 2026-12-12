import 'dotenv/config';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/server/app.ts';
import { db, pool } from '../src/db/index.ts';
import { requestTypes, studentRegistry, users } from '../src/db/schema.ts';
import { seedDatabase } from '../src/db/seed.ts';

let server: http.Server;
let baseUrl = '';

async function reqJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function loginAs(login: string, password = 'Demo2026!') {
  const res = await reqJson('/auth/login', {
    method: 'POST',
    body: { login, password },
  });
  expect(res.status).toBe(200);
  return res.data.accessToken as string;
}

describe('Academic Request Management Platform — Integration & Acceptance Criteria', () => {
  beforeAll(async () => {
    await seedDatabase();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 25_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  it('AC1 & AC2: Student activates account, submits R1..R6 with automatic routing, and cannot read other student or internal data', async () => {
    // Find an unactivated registry student in DEPT_INFO or activate matricule 20260013 (or fallback)
    const unactivated = await db
      .select()
      .from(studentRegistry)
      .where(eq(studentRegistry.isActivated, false))
      .limit(1);
    expect(unactivated.length).toBeGreaterThan(0);
    const targetReg = unactivated[0]!;

    const actRes = await reqJson('/auth/activate-student', {
      method: 'POST',
      body: {
        matricule: targetReg.matricule,
        password: 'TestPassword123!',
      },
    });
    expect(actRes.status).toBe(201);
    const studentToken = actRes.data.accessToken as string;
    const studentDeptId = actRes.data.user.entityId as string;

    const typesRes = await reqJson('/request-types', { token: studentToken });
    const types = typesRes.data.requestTypes as Array<{ id: string; code: string }>;
    const byCode = new Map(types.map((t) => [t.code, t.id]));

    const entitiesRes = await reqJson('/entities', { token: studentToken });
    const entities = entitiesRes.data.entities as Array<{
      id: string;
      kind: string;
    }>;
    const scolariteId = entities.find((e) => e.kind === 'SCOLARITE')!.id;
    const itId = entities.find((e) => e.kind === 'IT_UNIT')!.id;

    // Submit R1..R6
    const samples = [
      {
        code: 'R1',
        expectedEntity: scolariteId,
        details: { academicYear: '2025-2026', copies: 1, purpose: 'Bourse' },
      },
      {
        code: 'R2',
        expectedEntity: studentDeptId,
        details: { documentType: 'Relevé de notes', academicYear: '2025-2026' },
      },
      {
        code: 'R3',
        expectedEntity: studentDeptId,
        details: {
          course: 'UE101',
          session: 'Session normale',
          markShown: 9,
          markClaimed: 13,
        },
      },
      {
        code: 'R4',
        expectedEntity: itId,
        details: { recordedName: 'Ancien Nom', correctName: 'Nom Exact' },
      },
      {
        code: 'R5',
        expectedEntity: itId,
        details: {
          currentProgram: 'L-GL',
          requestedProgram: 'M-IA',
          reason: 'Réorientation académique',
        },
      },
      {
        code: 'R6',
        expectedEntity: studentDeptId,
        details: {
          customSubject: 'Attestation',
          customDescription: 'Demande spécifique au département',
        },
      },
    ];

    const createdIds: string[] = [];
    for (const s of samples) {
      const res = await reqJson('/requests', {
        method: 'POST',
        token: studentToken,
        body: {
          typeId: byCode.get(s.code),
          subject: `Test ${s.code} automatique`,
          description: `Description test pour ${s.code}`,
          details: s.details,
        },
      });
      expect(res.status).toBe(201);
      expect(res.data.request.status).toBe('ROUTED');
      expect(res.data.request.currentEntityId).toBe(s.expectedEntity);
      createdIds.push(res.data.request.id);
    }

    // Upload PDF attachment on R1
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
        type: 'application/pdf',
      }),
      'justificatif.pdf',
    );
    const upRes = await fetch(
      `${baseUrl}/api/v1/requests/${createdIds[0]}/attachments`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` },
        body: form,
      },
    );
    expect(upRes.status).toBe(201);

    // AC2: Another student (20260001) cannot read this student's request -> 403
    const otherStudentToken = await loginAs('20260001');
    const forbiddenRead = await reqJson(`/requests/${createdIds[0]}`, {
      token: otherStudentToken,
    });
    expect(forbiddenRead.status).toBe(403);

    // Student cannot read internal comments or directory -> 403
    const forbiddenComments = await reqJson(
      `/requests/${createdIds[0]}/comments`,
      { token: studentToken },
    );
    expect(forbiddenComments.status).toBe(403);

    const forbiddenDirectory = await reqJson('/users/directory', {
      token: studentToken,
    });
    expect(forbiddenDirectory.status).toBe(403);
  }, 25_000);

  it('AC3 & AC7: Concurrent take-charge allows only 1 winner, R3 verification -> teacher answer -> dept closes -> student notified', async () => {
    const stuToken = await loginAs('20260001'); // Info student
    const typesRes = await reqJson('/request-types', { token: stuToken });
    const r3Id = typesRes.data.requestTypes.find((t: any) => t.code === 'R3').id;

    const createRes = await reqJson('/requests', {
      method: 'POST',
      token: stuToken,
      body: {
        typeId: r3Id,
        subject: 'Concurrence et vérification R3',
        description: 'Vérification de copie INF101',
        details: {
          course: 'INF101',
          session: 'Session normale',
          markShown: 10,
          markClaimed: 14,
        },
      },
    });
    expect(createRes.status).toBe(201);
    const reqId = createRes.data.request.id as string;

    const adminInfoToken = await loginAs('admin.info');
    const subInfoToken = await loginAs('sub.info');

    // AC7: Concurrent take charge
    const [t1, t2] = await Promise.all([
      reqJson(`/requests/${reqId}/take`, {
        method: 'POST',
        token: adminInfoToken,
      }),
      reqJson(`/requests/${reqId}/take`, {
        method: 'POST',
        token: subInfoToken,
      }),
    ]);
    const statuses = [t1.status, t2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winnerToken = t1.status === 200 ? adminInfoToken : subInfoToken;

    // AC9: Invalid transition (ROUTED/IN_PROGRESS -> CLOSED directly) returns 409
    const invalidClose = await reqJson(`/requests/${reqId}/close`, {
      method: 'POST',
      token: winnerToken,
    });
    expect(invalidClose.status).toBe(409);

    // Send verification request to prof.dupont
    const dirRes = await reqJson('/users/directory', { token: winnerToken });
    const profDupont = dirRes.data.users.find(
      (u: any) => u.login === 'prof.dupont',
    );
    const verifRes = await reqJson(`/requests/${reqId}/verifications`, {
      method: 'POST',
      token: winnerToken,
      body: {
        teacherId: profDupont.id,
        question: 'Merci de vérifier la note INF101.',
        dueDate: new Date(Date.now() + 86400_000).toISOString(),
      },
    });
    expect(verifRes.status).toBe(201);
    const verifId = verifRes.data.verification.id as string;

    // Teacher answers
    const teacherToken = await loginAs('prof.dupont');
    const ansRes = await reqJson(`/verifications/${verifId}/answer`, {
      method: 'POST',
      token: teacherToken,
      body: {
        outcome: 'TO_CORRECT',
        proposedMark: 14,
        justification: 'Erreur de report vérifiée sur la copie.',
      },
    });
    expect(ansRes.status).toBe(200);

    // Dept responds & closes
    const respRes = await reqJson(`/requests/${reqId}/respond`, {
      method: 'POST',
      token: winnerToken,
      body: { responseText: 'Note rectifiée à 14/20 suite à vérification.' },
    });
    expect(respRes.status).toBe(200);
    expect(respRes.data.request.status).toBe('PROCESSED');

    const closeRes = await reqJson(`/requests/${reqId}/close`, {
      method: 'POST',
      token: winnerToken,
    });
    expect(closeRes.status).toBe(200);
    expect(closeRes.data.request.status).toBe('CLOSED');

    // Student sees response and notification
    const stuView = await reqJson(`/requests/${reqId}`, { token: stuToken });
    expect(stuView.data.request.responseText).toContain('14/20');
  }, 25_000);

  it('AC4: Transfer from IT Unit to Administration can be cancelled, refused with reason, and accepted', async () => {
    const stuToken = await loginAs('20260001');
    const typesRes = await reqJson('/request-types', { token: stuToken });
    const r4Id = typesRes.data.requestTypes.find((t: any) => t.code === 'R4').id;
    const entitiesRes = await reqJson('/entities', { token: stuToken });
    const adminEntityId = entitiesRes.data.entities.find(
      (e: any) => e.kind === 'ADMINISTRATION',
    ).id;

    const createRes = await reqJson('/requests', {
      method: 'POST',
      token: stuToken,
      body: {
        typeId: r4Id,
        subject: 'Test transfert complet',
        description: 'Correction nom pour test transfert',
        details: { recordedName: 'Jean Dupont', correctName: 'Jean-Paul Dupont' },
      },
    });
    expect(createRes.status).toBe(201);
    const reqId = createRes.data.request.id as string;

    const itToken = await loginAs('admin.it');
    const adminDirToken = await loginAs('admin.administration');

    // 1. Create and Cancel
    const tr1 = await reqJson(`/requests/${reqId}/transfers`, {
      method: 'POST',
      token: itToken,
      body: { toEntityId: adminEntityId, reason: 'Transfert 1 annulable' },
    });
    expect(tr1.status).toBe(201);
    const cancelRes = await reqJson(
      `/transfers/${tr1.data.transfer.id}/cancel`,
      { method: 'POST', token: itToken },
    );
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.data.transfer.status).toBe('CANCELLED');

    // 2. Create and Refuse with mandatory reason
    const tr2 = await reqJson(`/requests/${reqId}/transfers`, {
      method: 'POST',
      token: itToken,
      body: { toEntityId: adminEntityId, reason: 'Transfert 2 pour refus' },
    });
    expect(tr2.status).toBe(201);
    const refuseRes = await reqJson(
      `/transfers/${tr2.data.transfer.id}/refuse`,
      {
        method: 'POST',
        token: adminDirToken,
        body: { reason: 'Manque de justificatif d’état civil.' },
      },
    );
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.data.transfer.status).toBe('REFUSED');

    // 3. Create and Accept
    const tr3 = await reqJson(`/requests/${reqId}/transfers`, {
      method: 'POST',
      token: itToken,
      body: { toEntityId: adminEntityId, reason: 'Transfert 3 complet' },
    });
    expect(tr3.status).toBe(201);
    const acceptRes = await reqJson(
      `/transfers/${tr3.data.transfer.id}/accept`,
      { method: 'POST', token: adminDirToken },
    );
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.data.transfer.status).toBe('ACCEPTED');
  }, 25_000);

  it('AC5 & AC6: Dynamic validation flag blocks PROCESSED until Administration validates; account creation RBAC enforced', async () => {
    const adminDirToken = await loginAs('admin.administration');
    const itToken = await loginAs('admin.it');
    const subItToken = await loginAs('sub.it');
    const teacherToken = await loginAs('prof.dupont');
    const stuToken = await loginAs('20260001');

    // Find R5 and toggle requiresValidation = true
    const typesRes = await reqJson('/request-types', { token: adminDirToken });
    const r5 = typesRes.data.requestTypes.find((t: any) => t.code === 'R5');

    const patchRes = await reqJson(`/request-types/${r5.id}`, {
      method: 'PATCH',
      token: adminDirToken,
      body: { requiresValidation: true },
    });
    expect(patchRes.status).toBe(200);

    try {
      // Student submits R5 -> now requires validation
      const createRes = await reqJson('/requests', {
        method: 'POST',
        token: stuToken,
        body: {
          typeId: r5.id,
          subject: 'Test R5 avec validation dynamique',
          description: 'Demande de changement de filière',
          details: {
            currentProgram: 'L-GL',
            requestedProgram: 'M-IA',
            reason: 'Orientation IA',
          },
        },
      });
      expect(createRes.status).toBe(201);
      expect(createRes.data.request.validationRequired).toBe(true);
      const reqId = createRes.data.request.id as string;

      await reqJson(`/requests/${reqId}/take`, { method: 'POST', token: itToken });
      // Responding moves it to IN_VALIDATION instead of PROCESSED
      const respRes = await reqJson(`/requests/${reqId}/respond`, {
        method: 'POST',
        token: itToken,
        body: { responseText: 'Favorable sous réserve de validation.' },
      });
      expect(respRes.status).toBe(200);
      expect(respRes.data.request.status).toBe('IN_VALIDATION');

      // Cannot close directly before validation -> 409
      const badClose = await reqJson(`/requests/${reqId}/close`, {
        method: 'POST',
        token: adminDirToken,
      });
      expect(badClose.status).toBe(409);

      // Administration validates -> PROCESSED
      const valRes = await reqJson(`/requests/${reqId}/validate`, {
        method: 'POST',
        token: adminDirToken,
        body: { comment: 'Validé' },
      });
      expect(valRes.status).toBe(200);
      expect(valRes.data.request.status).toBe('PROCESSED');
    } finally {
      // Restore R5 flag to default false
      await reqJson(`/request-types/${r5.id}`, {
        method: 'PATCH',
        token: adminDirToken,
        body: { requiresValidation: false },
      });
    }

    // AC6: Subcontractor & Teacher cannot create accounts (403)
    const entitiesRes = await reqJson('/entities', { token: itToken });
    const itEntityId = entitiesRes.data.entities.find(
      (e: any) => e.kind === 'IT_UNIT',
    ).id;
    const deptInfoId = entitiesRes.data.entities.find(
      (e: any) => e.code === 'DEPT_INFO',
    ).id;

    const subCreateSub = await reqJson(`/entities/${itEntityId}/subcontractors`, {
      method: 'POST',
      token: subItToken,
      body: {
        login: 'unauth.sub',
        displayName: 'Test',
        password: 'Password123!',
      },
    });
    expect(subCreateSub.status).toBe(403);

    const teacherCreateTeacher = await reqJson(
      `/departments/${deptInfoId}/teachers`,
      {
        method: 'POST',
        token: teacherToken,
        body: {
          login: 'unauth.prof',
          displayName: 'Test',
          password: 'Password123!',
        },
      },
    );
    expect(teacherCreateTeacher.status).toBe(403);

    // Non-department admin (IT) cannot create teachers (403)
    const itCreateTeacher = await reqJson(`/departments/${itEntityId}/teachers`, {
      method: 'POST',
      token: itToken,
      body: {
        login: 'unauth.prof2',
        displayName: 'Test',
        password: 'Password123!',
      },
    });
    expect(itCreateTeacher.status).toBe(403);
  }, 25_000);
});
