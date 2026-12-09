import { z } from 'zod';
import { idSchema } from './shared.js';

const rubricLevel = z.strictObject({
  label: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
  points: z.number().int().min(0).max(10000),
});

export const assignmentSchema = z.strictObject({
  instructions: z.string().trim().min(1).max(20000),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  criteria: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(120),
        levels: z.array(rubricLevel).min(2).max(10),
      }),
    )
    .min(1)
    .max(30),
});

export const assignmentSubmissionSchema = z
  .strictObject({
    attempt: z.number().int().positive(),
    requestId: z.uuid(),
    text: z.string().trim().max(50000),
    assetIds: z.array(idSchema).max(10),
  })
  .refine((input) => input.text.length > 0 || input.assetIds.length > 0, {
    message: 'Enter an answer or attach a file.',
  })
  .refine((input) => new Set(input.assetIds).size === input.assetIds.length, {
    message: 'Attach each file once.',
  });

export const assignmentMarkSchema = z.strictObject({
  selections: z.array(z.number().int().min(0).max(9)).min(1).max(30),
  feedback: z.string().trim().max(20000),
  release: z.boolean(),
  revision: z.number().int().min(0),
});

export const assignmentGradeSchema = z.strictObject({
  selections: assignmentMarkSchema.shape.selections,
  feedback: assignmentMarkSchema.shape.feedback,
  total: z.number().int(),
  maximum: z.number().int(),
  releasedAt: z.coerce.date().nullable(),
});

export const assignmentAttemptSchema = z.strictObject({
  attempt: z.number().int().positive(),
  orgUserId: idSchema,
  assignment: assignmentSchema,
  submittedAt: z.coerce.date().nullable(),
  late: z.boolean(),
  text: z.string(),
  files: z.array(z.strictObject({ id: idSchema, filename: z.string(), url: z.url() })),
  grade: assignmentGradeSchema.nullable(),
  revision: z.number().int().min(0),
});

export const assignmentViewSchema = z.strictObject({
  assignment: assignmentSchema,
  attempts: z.array(assignmentAttemptSchema),
  nextAttempt: z.number().int().positive().nullable(),
});

export type Assignment = z.output<typeof assignmentSchema>;
export type AssignmentSubmission = z.output<typeof assignmentSubmissionSchema>;
export type AssignmentMark = z.output<typeof assignmentMarkSchema>;
export type AssignmentGrade = z.output<typeof assignmentGradeSchema>;
export type AssignmentAttempt = z.output<typeof assignmentAttemptSchema>;
export type AssignmentView = z.output<typeof assignmentViewSchema>;
