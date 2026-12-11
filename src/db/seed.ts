import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  entities,
  programs,
  studentRegistry,
  users,
  requestTypes,
  requests,
  requestEvents,
  requestTransfers,
  requestComments,
  studentMessages,
  verificationRequests,
  conversations,
  conversationParticipants,
  messages,
  notifications,
  appSettings,
} from './schema.ts';
import { hashPassword } from '../server/utils/password.ts';

export async function seedDatabase(options: { closePool?: boolean } = {}) {
  console.log('Checking existing database seed...');
  const existingEntities = await db.select().from(entities).limit(1);
  if (existingEntities.length > 0) {
    console.log('Database already seeded. Ensuring default settings exist...');
    await db
      .insert(appSettings)
      .values([
        { key: 'ENABLE_REJECTION', value: true },
        { key: 'ENABLE_STUDENT_COMPLEMENT', value: true },
      ])
      .onConflictDoNothing();
    if (options.closePool) await pool.end();
    return;
  }

  console.log('Seeding Academic Request Management Platform...');
  const demoPasswordHash = await hashPassword('Demo2026!');

  // 1. Entities: 3 Departments + Scolarite + IT Unit + Administration
  const [deptInfo, deptMath, deptPhys, scolarite, itUnit, administration] =
    await db
      .insert(entities)
      .values([
        {
          kind: 'DEPARTMENT',
          name: "Département d'Informatique",
          code: 'DEPT_INFO',
        },
        {
          kind: 'DEPARTMENT',
          name: 'Département de Mathématiques',
          code: 'DEPT_MATH',
        },
        {
          kind: 'DEPARTMENT',
          name: 'Département de Physique',
          code: 'DEPT_PHYS',
        },
        {
          kind: 'SCOLARITE',
          name: 'Scolarité Centrale',
          code: 'SCOLARITE',
        },
        {
          kind: 'IT_UNIT',
          name: 'Cellule Informatique',
          code: 'IT_UNIT',
        },
        {
          kind: 'ADMINISTRATION',
          name: 'Administration Générale',
          code: 'ADMINISTRATION',
        },
      ])
      .returning();

  // 2. Programs (2 per department)
  const [progInfo1, progInfo2, progMath1, progMath2, progPhys1, progPhys2] =
    await db
      .insert(programs)
      .values([
        {
          name: 'Licence Génie Logiciel',
          code: 'L-GL',
          departmentId: deptInfo.id,
        },
        {
          name: 'Master Intelligence Artificielle',
          code: 'M-IA',
          departmentId: deptInfo.id,
        },
        {
          name: 'Licence Mathématiques Fondamentales',
          code: 'L-MF',
          departmentId: deptMath.id,
        },
        {
          name: 'Master Statistiques & Données',
          code: 'M-SD',
          departmentId: deptMath.id,
        },
        {
          name: 'Licence Physique Appliquée',
          code: 'L-PA',
          departmentId: deptPhys.id,
        },
        {
          name: 'Master Énergie & Matériaux',
          code: 'M-EM',
          departmentId: deptPhys.id,
        },
      ])
      .returning();

  // 3. Entity Admins (1 per entity)
  const [
    adminInfo,
    adminMath,
    adminPhys,
    adminScolarite,
    adminIt,
    adminAdministration,
  ] = await db
    .insert(users)
    .values([
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.info',
        passwordHash: demoPasswordHash,
        displayName: 'Pr. Marc Delacroix (Admin Info)',
        entityId: deptInfo.id,
        jobTitle: 'Chef de département Informatique',
      },
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.math',
        passwordHash: demoPasswordHash,
        displayName: 'Pr. Claire Moreau (Admin Math)',
        entityId: deptMath.id,
        jobTitle: 'Chef de département Mathématiques',
      },
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.phys',
        passwordHash: demoPasswordHash,
        displayName: 'Pr. Henri Laurent (Admin Phys)',
        entityId: deptPhys.id,
        jobTitle: 'Chef de département Physique',
      },
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.scolarite',
        passwordHash: demoPasswordHash,
        displayName: 'Sylvie Garnier (Admin Scolarité)',
        entityId: scolarite.id,
        jobTitle: 'Responsable Scolarité',
      },
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.it',
        passwordHash: demoPasswordHash,
        displayName: 'Karim Benali (Admin Cellule IT)',
        entityId: itUnit.id,
        jobTitle: 'Responsable Cellule Informatique',
      },
      {
        kind: 'ENTITY_ADMIN',
        login: 'admin.administration',
        passwordHash: demoPasswordHash,
        displayName: 'Hélène Vasseur (Admin Direction)',
        entityId: administration.id,
        jobTitle: 'Directrice Administrative',
      },
    ])
    .returning();

  // 4. Subcontractors (1 per entity)
  const [subInfo, subMath, subPhys, subScolarite, subIt, subAdministration] =
    await db
      .insert(users)
      .values([
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.info',
          passwordHash: demoPasswordHash,
          displayName: 'Julie Mercier (Secrétariat Info)',
          entityId: deptInfo.id,
          parentAdminId: adminInfo.id,
          jobTitle: 'Gestionnaire pédagogique',
        },
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.math',
          passwordHash: demoPasswordHash,
          displayName: 'Thomas Girard (Secrétariat Math)',
          entityId: deptMath.id,
          parentAdminId: adminMath.id,
          jobTitle: 'Gestionnaire pédagogique',
        },
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.phys',
          passwordHash: demoPasswordHash,
          displayName: 'Nadia Chevalier (Secrétariat Phys)',
          entityId: deptPhys.id,
          parentAdminId: adminPhys.id,
          jobTitle: 'Gestionnaire pédagogique',
        },
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.scolarite',
          passwordHash: demoPasswordHash,
          displayName: 'Lucie Fontaine (Agent Scolarité)',
          entityId: scolarite.id,
          parentAdminId: adminScolarite.id,
          jobTitle: 'Agent de scolarité',
        },
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.it',
          passwordHash: demoPasswordHash,
          displayName: 'Youssef Mansouri (Technicien IT)',
          entityId: itUnit.id,
          parentAdminId: adminIt.id,
          jobTitle: 'Ingénieur SI',
        },
        {
          kind: 'SUBCONTRACTOR',
          login: 'sub.administration',
          passwordHash: demoPasswordHash,
          displayName: 'Pauline Roux (Chargée Validation)',
          entityId: administration.id,
          parentAdminId: adminAdministration.id,
          jobTitle: 'Chargée des affaires académiques',
        },
      ])
      .returning();

  // 5. Teachers (2 per department = 6)
  const [
    teacherInfo1,
    teacherInfo2,
    teacherMath1,
    teacherMath2,
    teacherPhys1,
    teacherPhys2,
  ] = await db
    .insert(users)
    .values([
      {
        kind: 'TEACHER',
        login: 'prof.dupont',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. Alain Dupont (Info)',
        entityId: deptInfo.id,
        parentAdminId: adminInfo.id,
        jobTitle: 'teaching',
      },
      {
        kind: 'TEACHER',
        login: 'prof.lefebvre',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. Sophie Lefebvre (Info)',
        entityId: deptInfo.id,
        parentAdminId: adminInfo.id,
        jobTitle: 'teaching',
      },
      {
        kind: 'TEACHER',
        login: 'prof.bernard',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. Olivier Bernard (Math)',
        entityId: deptMath.id,
        parentAdminId: adminMath.id,
        jobTitle: 'teaching',
      },
      {
        kind: 'TEACHER',
        login: 'prof.petit',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. Émilie Petit (Math)',
        entityId: deptMath.id,
        parentAdminId: adminMath.id,
        jobTitle: 'teaching',
      },
      {
        kind: 'TEACHER',
        login: 'prof.robert',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. François Robert (Phys)',
        entityId: deptPhys.id,
        parentAdminId: adminPhys.id,
        jobTitle: 'teaching',
      },
      {
        kind: 'TEACHER',
        login: 'prof.simon',
        passwordHash: demoPasswordHash,
        displayName: 'Dr. Camille Simon (Phys)',
        entityId: deptPhys.id,
        parentAdminId: adminPhys.id,
        jobTitle: 'teaching',
      },
    ])
    .returning();

  // 6. 30 Student Registry records (10 per department), first 10 activated
  const firstNames = [
    'Amine',
    'Léa',
    'Hugo',
    'Chloé',
    'Mehdi',
    'Inès',
    'Lucas',
    'Sarah',
    'Noah',
    'Manon',
  ];
  const lastNames = [
    'Khelifi',
    'Martin',
    'Dubois',
    'Rousseau',
    'Diallo',
    'Blanc',
    'Fournier',
    'Benoit',
    'Nguyen',
    'Marchand',
  ];

  const registryRows: Array<{
    matricule: string;
    lastName: string;
    firstName: string;
    birthDate: string;
    departmentId: string;
    programId: string;
    academicYear: string;
    isActivated: boolean;
  }> = [];

  for (let i = 1; i <= 30; i++) {
    const deptIdx = (i - 1) % 3;
    const deptId =
      deptIdx === 0 ? deptInfo.id : deptIdx === 1 ? deptMath.id : deptPhys.id;
    const progId =
      deptIdx === 0
        ? i % 2 === 0
          ? progInfo2.id
          : progInfo1.id
        : deptIdx === 1
          ? i % 2 === 0
            ? progMath2.id
            : progMath1.id
          : i % 2 === 0
            ? progPhys2.id
            : progPhys1.id;

    const matricule = `2026${String(i).padStart(4, '0')}`;
    registryRows.push({
      matricule,
      lastName: lastNames[(i - 1) % lastNames.length]!,
      firstName: firstNames[(i - 1) % firstNames.length]!,
      birthDate: `200${(i % 4) + 2}-0${(i % 8) + 1}-1${i % 9}`,
      departmentId: deptId,
      programId: progId,
      academicYear: '2025-2026',
      isActivated: i <= 10,
    });
  }

  const insertedRegistry = await db
    .insert(studentRegistry)
    .values(registryRows)
    .returning();

  // Create 10 activated Student user accounts
  const studentUsers = await db
    .insert(users)
    .values(
      insertedRegistry.slice(0, 10).map((reg) => ({
        kind: 'STUDENT' as const,
        login: reg.matricule,
        passwordHash: demoPasswordHash,
        displayName: `${reg.firstName} ${reg.lastName}`,
        entityId: reg.departmentId,
        studentRegistryId: reg.id,
        jobTitle: 'Étudiant',
      })),
    )
    .returning();

  // 7. Request Types (R1..R6)
  const [typeR1, typeR2, typeR3, typeR4, typeR5, typeR6] = await db
    .insert(requestTypes)
    .values([
      {
        code: 'R1',
        labelFr: 'Obtenir un certificat de scolarité',
        descriptionFr:
          'Délivrance officielle d’un certificat de scolarité pour l’année universitaire en cours.',
        targetKind: 'ENTITY',
        targetEntityId: scolarite.id,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'academicYear',
              label: 'Année académique',
              type: 'text',
              required: true,
            },
            {
              name: 'copies',
              label: "Nombre d'exemplaires",
              type: 'number',
              required: true,
            },
            {
              name: 'purpose',
              label: 'Motif de la demande',
              type: 'text',
              required: true,
            },
          ],
        },
      },
      {
        code: 'R2',
        labelFr: 'Réception des effets académiques',
        descriptionFr:
          'Retrait ou suivi de relevé de notes, attestation de réussite ou diplôme auprès du département.',
        targetKind: 'DEPARTMENT_OF_STUDENT',
        targetEntityId: null,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'documentType',
              label: 'Type de document',
              type: 'select',
              options: [
                'Relevé de notes',
                'Attestation de réussite',
                'Diplôme',
                'Autre document académique',
              ],
              required: true,
            },
            {
              name: 'academicYear',
              label: 'Année académique concernée',
              type: 'text',
              required: true,
            },
          ],
        },
      },
      {
        code: 'R3',
        labelFr: 'Manque ou erreur de note de CC',
        descriptionFr:
          'Signalement d’une note de contrôle continu manquante ou erronée avec vérification éventuelle par l’enseignant.',
        targetKind: 'DEPARTMENT_OF_STUDENT',
        targetEntityId: null,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'course',
              label: 'Matière / UE',
              type: 'text',
              required: true,
            },
            {
              name: 'session',
              label: 'Session',
              type: 'select',
              options: ['Session normale', 'Session de rattrapage'],
              required: true,
            },
            {
              name: 'markShown',
              label: 'Note affichée (optionnel)',
              type: 'number',
              required: false,
            },
            {
              name: 'markClaimed',
              label: 'Note attendue / réclamée (optionnel)',
              type: 'number',
              required: false,
            },
          ],
        },
      },
      {
        code: 'R4',
        labelFr: 'Erreur de noms',
        descriptionFr:
          'Correction d’orthographe du nom ou prénom dans le système d’information universitaire.',
        targetKind: 'ENTITY',
        targetEntityId: itUnit.id,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'recordedName',
              label: 'Nom tel qu’enregistré actuellement',
              type: 'text',
              required: true,
            },
            {
              name: 'correctName',
              label: 'Nom exact souhaité',
              type: 'text',
              required: true,
            },
          ],
        },
      },
      {
        code: 'R5',
        labelFr: 'Changement de filière',
        descriptionFr:
          'Demande de réorientation ou changement de filière académique.',
        targetKind: 'ENTITY',
        targetEntityId: itUnit.id,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'currentProgram',
              label: 'Filière actuelle',
              type: 'text',
              required: true,
            },
            {
              name: 'requestedProgram',
              label: 'Filière demandée',
              type: 'text',
              required: true,
            },
            {
              name: 'reason',
              label: 'Justification de la demande',
              type: 'textarea',
              required: true,
            },
          ],
        },
      },
      {
        code: 'R6',
        labelFr: 'Autre',
        descriptionFr:
          'Toute autre requête administrative adressée au département de rattachement.',
        targetKind: 'DEPARTMENT_OF_STUDENT',
        targetEntityId: null,
        requiresValidation: false,
        detailsSchema: {
          fields: [
            {
              name: 'customSubject',
              label: 'Objet spécifique',
              type: 'text',
              required: true,
            },
            {
              name: 'customDescription',
              label: 'Précisions complémentaires',
              type: 'textarea',
              required: true,
            },
          ],
        },
      },
    ])
    .returning();

  // 8. App Settings
  await db.insert(appSettings).values([
    { key: 'ENABLE_REJECTION', value: true },
    { key: 'ENABLE_STUDENT_COMPLEMENT', value: true },
  ]);

  // 9. 15 Sample Requests across all types and statuses
  const stuInfo1 = studentUsers[0]!; // Dept Info (i=1 -> idx 0)
  const stuMath1 = studentUsers[1]!; // Dept Math (i=2 -> idx 1)
  const stuPhys1 = studentUsers[2]!; // Dept Phys (i=3 -> idx 2)
  const stuInfo2 = studentUsers[3]!; // Dept Info (i=4 -> idx 0)
  const stuMath2 = studentUsers[4]!; // Dept Math (i=5 -> idx 1)
  const stuPhys2 = studentUsers[5]!; // Dept Phys (i=6 -> idx 2)

  const sampleRequestsData = [
    {
      reference: 'REQ-2026-000001',
      studentId: stuInfo1.id,
      departmentId: deptInfo.id,
      typeId: typeR1.id,
      subject: 'Certificat de scolarité pour dossier CAF / bourse',
      description:
        "J'ai besoin de deux exemplaires signés pour le renouvellement de mon dossier de bourse.",
      details: {
        academicYear: '2025-2026',
        copies: 2,
        purpose: 'Dossier de bourse universitaire',
      },
      status: 'CLOSED' as const,
      currentEntityId: scolarite.id,
      assigneeId: subScolarite.id,
      validationRequired: false,
      responseText:
        'Votre certificat de scolarité en 2 exemplaires est disponible au guichet de la Scolarité Centrale.',
      closedAt: new Date(Date.now() - 2 * 86400_000),
    },
    {
      reference: 'REQ-2026-000002',
      studentId: stuInfo1.id,
      departmentId: deptInfo.id,
      typeId: typeR3.id,
      subject: 'Absence de note de CC — Algorithmique Avancée (UE INF302)',
      description:
        "Ma note de contrôle continu n'apparaît pas sur le relevé provisoire alors que j'ai composé le 14 novembre.",
      details: {
        course: 'INF302 — Algorithmique Avancée',
        session: 'Session normale',
        markShown: null,
        markClaimed: 15.5,
      },
      status: 'IN_PROGRESS' as const,
      currentEntityId: deptInfo.id,
      assigneeId: subInfo.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000003',
      studentId: stuInfo2.id,
      departmentId: deptInfo.id,
      typeId: typeR4.id,
      subject: "Correction d'accent sur mon nom de famille",
      description:
        'Mon nom est enregistré sans trait d’union sur l’ENT et les procès-verbaux.',
      details: {
        recordedName: 'Rousseau Sarah',
        correctName: 'Rousseau-Morel Sarah',
      },
      status: 'PENDING_TRANSFER' as const,
      currentEntityId: itUnit.id,
      assigneeId: subIt.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000004',
      studentId: stuMath1.id,
      departmentId: deptMath.id,
      typeId: typeR2.id,
      subject: 'Retrait du relevé de notes S1',
      description: 'Demande de retrait du relevé officiel du semestre 1.',
      details: {
        documentType: 'Relevé de notes',
        academicYear: '2025-2026',
      },
      status: 'ROUTED' as const,
      currentEntityId: deptMath.id,
      assigneeId: null,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000005',
      studentId: stuMath2.id,
      departmentId: deptMath.id,
      typeId: typeR5.id,
      subject: 'Demande de passage en Master Statistiques & Données',
      description:
        'Souhait de réorientation vers le parcours Statistiques & Données pour le semestre prochain.',
      details: {
        currentProgram: 'Licence Mathématiques Fondamentales',
        requestedProgram: 'Master Statistiques & Données',
        reason: 'Projet professionnel orienté science des données.',
      },
      status: 'IN_VALIDATION' as const,
      currentEntityId: administration.id,
      assigneeId: subAdministration.id,
      validationRequired: true,
    },
    {
      reference: 'REQ-2026-000006',
      studentId: stuPhys1.id,
      departmentId: deptPhys.id,
      typeId: typeR3.id,
      subject: 'Erreur de saisie note CC — Électromagnétisme PHY201',
      description:
        'La note affichée est 08/20 alors que ma copie corrigée porte la mention 14/20.',
      details: {
        course: 'PHY201 — Électromagnétisme',
        session: 'Session normale',
        markShown: 8,
        markClaimed: 14,
      },
      status: 'IN_PROGRESS' as const,
      currentEntityId: deptPhys.id,
      assigneeId: adminPhys.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000007',
      studentId: stuPhys2.id,
      departmentId: deptPhys.id,
      typeId: typeR6.id,
      subject: 'Convention de stage laboratoire — Signature département',
      description:
        'Demande de visa pédagogique pour une convention de stage de 8 semaines.',
      details: {
        customSubject: 'Visa convention de stage',
        customDescription:
          'Stage au Laboratoire Optique Appliquée du 1er juin au 26 juillet.',
      },
      status: 'WAITING_STUDENT' as const,
      currentEntityId: deptPhys.id,
      assigneeId: subPhys.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000008',
      studentId: stuInfo1.id,
      departmentId: deptInfo.id,
      typeId: typeR2.id,
      subject: 'Attestation de réussite Licence 2',
      description: "Besoin de l'attestation officielle pour candidature mobilité.",
      details: {
        documentType: 'Attestation de réussite',
        academicYear: '2024-2025',
      },
      status: 'PROCESSED' as const,
      currentEntityId: deptInfo.id,
      assigneeId: adminInfo.id,
      validationRequired: false,
      responseText:
        'Attestation éditée et signée, prête pour remise ou clôture.',
    },
    {
      reference: 'REQ-2026-000009',
      studentId: stuMath1.id,
      departmentId: deptMath.id,
      typeId: typeR1.id,
      subject: 'Certificat de scolarité pour visa étudiant',
      description: 'Demande de certificat pour renouvellement titre de séjour.',
      details: {
        academicYear: '2025-2026',
        copies: 1,
        purpose: 'Préfecture / Titre de séjour',
      },
      status: 'ROUTED' as const,
      currentEntityId: scolarite.id,
      assigneeId: null,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000010',
      studentId: stuInfo2.id,
      departmentId: deptInfo.id,
      typeId: typeR3.id,
      subject: 'Note manquante TP Bases de Données (INF204)',
      description: 'Le TP n°3 n’a pas été comptabilisé dans la moyenne CC.',
      details: {
        course: 'INF204 — Bases de Données',
        session: 'Session normale',
        markShown: 11,
        markClaimed: 14,
      },
      status: 'ROUTED' as const,
      currentEntityId: deptInfo.id,
      assigneeId: null,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000011',
      studentId: stuPhys1.id,
      departmentId: deptPhys.id,
      typeId: typeR4.id,
      subject: 'Inversion prénom / nom sur carte étudiante',
      description: 'Mon prénom apparaît dans le champ nom sur mon espace ENT.',
      details: {
        recordedName: 'Hugo Dubois',
        correctName: 'Dubois Hugo',
      },
      status: 'IN_PROGRESS' as const,
      currentEntityId: itUnit.id,
      assigneeId: adminIt.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000012',
      studentId: stuInfo1.id,
      departmentId: deptInfo.id,
      typeId: typeR5.id,
      subject: 'Changement de parcours vers Intelligence Artificielle',
      description: 'Demande de réorientation interne en Master 1.',
      details: {
        currentProgram: 'Licence Génie Logiciel',
        requestedProgram: 'Master Intelligence Artificielle',
        reason: 'Obtention de la moyenne requise en S6.',
      },
      status: 'ROUTED' as const,
      currentEntityId: itUnit.id,
      assigneeId: null,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000013',
      studentId: stuMath2.id,
      departmentId: deptMath.id,
      typeId: typeR6.id,
      subject: 'Demande de dispense d’assiduité TD',
      description: 'Justificatif de contrat salarié étudiant (15h/semaine).',
      details: {
        customSubject: 'Dispense TD salarié',
        customDescription: 'Contrat joint en pièce complémentaire.',
      },
      status: 'REJECTED' as const,
      currentEntityId: deptMath.id,
      assigneeId: adminMath.id,
      validationRequired: false,
      rejectionReason:
        'Dossier incomplet : merci de déposer une demande accompagnée du contrat de travail visé.',
    },
    {
      reference: 'REQ-2026-000014',
      studentId: stuPhys2.id,
      departmentId: deptPhys.id,
      typeId: typeR1.id,
      subject: 'Certificat de scolarité pour mutuelle étudiante',
      description: 'Besoin d’un certificat numérique.',
      details: {
        academicYear: '2025-2026',
        copies: 1,
        purpose: 'Mutuelle santé',
      },
      status: 'IN_PROGRESS' as const,
      currentEntityId: scolarite.id,
      assigneeId: adminScolarite.id,
      validationRequired: false,
    },
    {
      reference: 'REQ-2026-000015',
      studentId: stuMath1.id,
      departmentId: deptMath.id,
      typeId: typeR2.id,
      subject: 'Retrait diplôme de Licence',
      description: 'Demande de rendez-vous pour signature et retrait du parchemin.',
      details: {
        documentType: 'Diplôme',
        academicYear: '2024-2025',
      },
      status: 'CLOSED' as const,
      currentEntityId: deptMath.id,
      assigneeId: subMath.id,
      validationRequired: false,
      responseText: 'Diplôme remis en main propre contre signature.',
      closedAt: new Date(Date.now() - 5 * 86400_000),
    },
  ];

  const insertedRequests = await db
    .insert(requests)
    .values(sampleRequestsData)
    .returning();

  const req1 = insertedRequests[0]!;
  const req2 = insertedRequests[1]!; // R3 Info with pending verification
  const req3 = insertedRequests[2]!; // R4 IT Unit with pending transfer to Administration
  const req6 = insertedRequests[5]!; // R3 Phys with overdue verification
  const req7 = insertedRequests[6]!; // R6 Phys WAITING_STUDENT

  // 10. Request Events (Audit trail for seeded requests)
  await db.insert(requestEvents).values([
    {
      requestId: req1.id,
      actorId: stuInfo1.id,
      eventType: 'CREATED',
      fromStatus: null,
      toStatus: 'SUBMITTED',
      payload: { reference: req1.reference },
    },
    {
      requestId: req1.id,
      actorId: stuInfo1.id,
      eventType: 'ROUTED',
      fromStatus: 'SUBMITTED',
      toStatus: 'ROUTED',
      payload: { targetEntity: 'Scolarité Centrale' },
    },
    {
      requestId: req1.id,
      actorId: subScolarite.id,
      eventType: 'TAKEN',
      fromStatus: 'ROUTED',
      toStatus: 'IN_PROGRESS',
      payload: { assignee: subScolarite.displayName },
    },
    {
      requestId: req1.id,
      actorId: subScolarite.id,
      eventType: 'CLOSED',
      fromStatus: 'PROCESSED',
      toStatus: 'CLOSED',
      payload: { comment: 'Clôture après remise au guichet' },
    },
    {
      requestId: req2.id,
      actorId: stuInfo1.id,
      eventType: 'CREATED',
      fromStatus: null,
      toStatus: 'SUBMITTED',
      payload: { reference: req2.reference },
    },
    {
      requestId: req2.id,
      actorId: stuInfo1.id,
      eventType: 'ROUTED',
      fromStatus: 'SUBMITTED',
      toStatus: 'ROUTED',
      payload: { targetEntity: "Département d'Informatique" },
    },
    {
      requestId: req2.id,
      actorId: subInfo.id,
      eventType: 'TAKEN',
      fromStatus: 'ROUTED',
      toStatus: 'IN_PROGRESS',
      payload: { assignee: subInfo.displayName },
    },
    {
      requestId: req2.id,
      actorId: subInfo.id,
      eventType: 'VERIFICATION_REQUESTED',
      fromStatus: 'IN_PROGRESS',
      toStatus: 'IN_PROGRESS',
      payload: { teacher: teacherInfo1.displayName },
    },
    {
      requestId: req3.id,
      actorId: subIt.id,
      eventType: 'TRANSFER_REQUESTED',
      fromStatus: 'IN_PROGRESS',
      toStatus: 'PENDING_TRANSFER',
      payload: {
        toEntity: 'Administration Générale',
        reason: "Changement d'état civil nécessitant visa administratif.",
      },
    },
  ]);

  // 11. Pending Transfer on REQ-2026-000003 (IT Unit -> Administration)
  await db.insert(requestTransfers).values({
    requestId: req3.id,
    fromEntityId: itUnit.id,
    fromUserId: subIt.id,
    toEntityId: administration.id,
    toUserId: adminAdministration.id,
    previousStatus: 'IN_PROGRESS',
    previousAssigneeId: subIt.id,
    reason:
      "Le changement de nom composé requiert l'accord préalable de l'Administration Générale.",
    status: 'PENDING',
  });

  // 12. Verification Requests (1 active pending on REQ-2026-000002, 1 overdue on REQ-2026-000006)
  await db.insert(verificationRequests).values([
    {
      requestId: req2.id,
      requestedBy: subInfo.id,
      teacherId: teacherInfo1.id,
      question:
        "Pouvez-vous vérifier la liste d'émargement et le relevé de notes CC du 14 novembre pour l'étudiant Amine Khelifi (INF302) ?",
      dueDate: new Date(Date.now() + 3 * 86400_000),
      status: 'PENDING',
    },
    {
      requestId: req6.id,
      requestedBy: adminPhys.id,
      teacherId: teacherPhys1.id,
      question:
        'Merci de confirmer la note figurant sur la copie PHY201 de Hugo Dubois (08/20 vs 14/20).',
      dueDate: new Date(Date.now() - 2 * 86400_000), // Overdue
      status: 'PENDING',
    },
  ]);

  // 13. Internal Comments & Student Messages
  await db.insert(requestComments).values([
    {
      requestId: req2.id,
      authorId: subInfo.id,
      body: 'Demande de vérification envoyée au Dr. Alain Dupont avec échéance à J+3.',
    },
    {
      requestId: req3.id,
      authorId: subIt.id,
      body: 'Pièce d’identité vérifiée sur le dossier, transfert soumis à l’Administration pour validation de l’état civil.',
    },
  ]);

  await db.insert(studentMessages).values([
    {
      requestId: req7.id,
      authorId: subPhys.id,
      body: 'Merci de déposer l’avenant signé par votre maître de stage en pièce jointe afin que nous puissions finaliser le visa.',
      direction: 'TO_STUDENT',
    },
  ]);

  // 14. Internal Conversation & Messages
  const [conv] = await db
    .insert(conversations)
    .values({
      subject: 'Coordination CC INF302 — Session normale',
      requestId: req2.id,
      createdBy: subInfo.id,
    })
    .returning();

  await db.insert(conversationParticipants).values([
    { conversationId: conv.id, userId: subInfo.id, lastReadAt: new Date() },
    { conversationId: conv.id, userId: teacherInfo1.id, lastReadAt: null },
    { conversationId: conv.id, userId: adminInfo.id, lastReadAt: null },
  ]);

  await db.insert(messages).values([
    {
      conversationId: conv.id,
      senderId: subInfo.id,
      body: 'Bonjour Dr. Dupont, nous avons reçu une réclamation sur la note de CC INF302 (REQ-2026-000002). Pouvez-vous consulter votre demande de vérification ?',
    },
  ]);

  // 15. Initial Notifications
  await db.insert(notifications).values([
    {
      userId: teacherInfo1.id,
      type: 'VERIFICATION_ASSIGNED',
      title: 'Nouvelle vérification de note',
      body: 'REQ-2026-000002 : Vérification demandée pour INF302.',
      requestId: req2.id,
    },
    {
      userId: adminAdministration.id,
      type: 'TRANSFER_PENDING',
      title: 'Transfert en attente d’acceptation',
      body: 'La Cellule Informatique souhaite transférer la requête REQ-2026-000003.',
      requestId: req3.id,
    },
    {
      userId: stuInfo1.id,
      type: 'REQUEST_CLOSED',
      title: 'Requête clôturée',
      body: 'Votre requête REQ-2026-000001 a été traitée et clôturée par la Scolarité.',
      requestId: req1.id,
    },
    {
      userId: stuPhys2.id,
      type: 'COMPLEMENT_REQUESTED',
      title: 'Complément d’information requis',
      body: 'Le Département de Physique attend un complément pour REQ-2026-000007.',
      requestId: req7.id,
    },
  ]);

  console.log('Seed completed successfully.');
  if (options.closePool) await pool.end();
}

// Run when executed directly via `tsx src/db/seed.ts`
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'));

if (isDirectRun) {
  seedDatabase({ closePool: true }).catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
