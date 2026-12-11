import { z } from 'zod';
import { AppError } from '../errors.ts';

const r1Schema = z.object({
  academicYear: z.string().trim().min(4, "L'année académique est requise"),
  copies: z.coerce
    .number()
    .int()
    .min(1, 'Minimum 1 exemplaire')
    .max(10, 'Maximum 10 exemplaires'),
  purpose: z.string().trim().min(3, 'Le motif est requis'),
});

const r2Schema = z.object({
  documentType: z.string().trim().min(2, 'Le type de document est requis'),
  academicYear: z.string().trim().min(4, "L'année académique est requise"),
});

const nullableNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().min(0).max(20).nullable(),
);

const r3Schema = z.object({
  course: z.string().trim().min(2, 'La matière / UE est requise'),
  session: z.string().trim().min(2, 'La session est requise'),
  markShown: nullableNumber.optional().default(null),
  markClaimed: nullableNumber.optional().default(null),
});

const r4Schema = z.object({
  recordedName: z.string().trim().min(2, 'Le nom enregistré est requis'),
  correctName: z.string().trim().min(2, 'Le nom exact souhaité est requis'),
});

const r5Schema = z.object({
  currentProgram: z.string().trim().min(2, 'La filière actuelle est requise'),
  requestedProgram: z.string().trim().min(2, 'La filière demandée est requise'),
  reason: z.string().trim().min(5, 'La justification est requise'),
});

const r6Schema = z.object({
  customSubject: z.string().trim().min(3, "L'objet spécifique est requis"),
  customDescription: z
    .string()
    .trim()
    .min(5, 'Les précisions complémentaires sont requises'),
});

const SCHEMA_BY_CODE: Record<string, z.ZodTypeAny> = {
  R1: r1Schema,
  R2: r2Schema,
  R3: r3Schema,
  R4: r4Schema,
  R5: r5Schema,
  R6: r6Schema,
};

export function validateRequestDetails(
  typeCode: string,
  details: unknown,
): Record<string, unknown> {
  const schema = SCHEMA_BY_CODE[typeCode];
  if (!schema) {
    if (typeof details === 'object' && details !== null) {
      return details as Record<string, unknown>;
    }
    throw new AppError(400, 'INVALID_DETAILS', 'Les détails de la requête sont invalides.');
  }

  const parsed = schema.safeParse(details);
  if (!parsed.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Les champs spécifiques de la requête sont invalides.',
      parsed.error.flatten(),
    );
  }
  return parsed.data as Record<string, unknown>;
}
