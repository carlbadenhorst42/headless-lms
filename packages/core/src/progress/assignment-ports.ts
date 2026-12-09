import type { Assignment, AssignmentGrade } from '../types/schemas/index.js';
import type { UnitOfWork } from '../shared/ports.js';
import type { ProgressWriteScope } from './ports.js';

export interface StoredAttempt {
  orgId: string;
  activityId: string;
  orgUserId: string;
  attempt: number;
  assignment: Assignment;
  submittedAt: Date | null;
  requestId: string | null;
  text: string;
  grade: AssignmentGrade | null;
  revision: number;
}

export interface AssignmentRepository {
  attempts(orgId: string, activityId: string, orgUserId?: string): Promise<StoredAttempt[]>;
  insertAttempt(attempt: StoredAttempt): Promise<boolean>;
  submitAttempt(attempt: StoredAttempt, fileIds: string[]): Promise<boolean>;
  markAttempt(attempt: StoredAttempt, expectedRevision: number): Promise<boolean>;
  assignmentAssetIds(attempt: StoredAttempt): Promise<string[]>;
  assetsInUse(orgId: string, assetIds: string[]): Promise<string[]>;
}

export type AssignmentUnitOfWork = UnitOfWork<
  ProgressWriteScope & { assignments: AssignmentRepository }
>;
