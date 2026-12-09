// progress — Drizzle repository (implements the core outbound port).
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type {
  AssignmentRepository,
  StoredAttempt,
  ProgressRecord,
  ProgressRepository,
  ProgressTarget,
  ProgressTargetType,
} from "@headless-lms/core/progress";
import { assignmentAttempts, assignmentFiles, progressRecords } from "../schema/progress.js";
import { assignmentGradeSchema } from "@headless-lms/core/schemas";
import type { Logger } from "@headless-lms/core/shared/ports";
import { noopLogger } from "@headless-lms/core/shared/logger";
import { translateDbErrors } from "../sql/pg-errors.js";

type Row = typeof progressRecords.$inferSelect;

function toRecord(row: Row): ProgressRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    orgUserId: row.orgUserId,
    targetType: row.targetType as ProgressTargetType,
    targetId: row.targetId,
    startedAt: row.startedAt,
    position: row.position ?? null,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class DrizzleProgressRepository implements ProgressRepository {
  constructor(
    private readonly db: NodePgDatabase,
    private readonly logger: Logger = noopLogger,
  ) {}

  async insert(orgId: string, record: ProgressRecord): Promise<ProgressRecord | null> {
    const [row] = await this.db
      .insert(progressRecords)
      .values({
        id: record.id,
        orgId,
        orgUserId: record.orgUserId,
        targetType: record.targetType,
        targetId: record.targetId,
        startedAt: new Date(record.startedAt),
        position: record.position ?? null,
        completedAt: record.completedAt ? new Date(record.completedAt) : null,
        updatedAt: new Date(record.updatedAt),
      })
      .onConflictDoNothing()
      .returning();
    return row ? toRecord(row) : null;
  }

  async findByTarget(orgId: string, target: ProgressTarget): Promise<ProgressRecord | null> {
    const [row] = await this.db
      .select()
      .from(progressRecords)
      .where(
        and(
          eq(progressRecords.orgId, orgId),
          eq(progressRecords.orgUserId, target.orgUserId),
          eq(progressRecords.targetType, target.targetType),
          eq(progressRecords.targetId, target.targetId),
        ),
      )
      .limit(1);
    return row ? toRecord(row) : null;
  }

  async findByTargets(
    orgId: string,
    orgUserId: string,
    targetIds: string[],
    opts?: { forUpdate?: boolean },
  ): Promise<ProgressRecord[]> {
    if (targetIds.length === 0) {
      return [];
    }
    const base = this.db
      .select()
      .from(progressRecords)
      .where(
        and(
          eq(progressRecords.orgId, orgId),
          eq(progressRecords.orgUserId, orgUserId),
          inArray(progressRecords.targetId, targetIds),
        ),
      );
    // Deterministic lock order prevents deadlock between overlapping reports.
    const rows = opts?.forUpdate
      ? await base.orderBy(progressRecords.id).for("update")
      : await base;
    return rows.map(toRecord);
  }

  async update(
    orgId: string,
    id: string,
    patch: Partial<Pick<ProgressRecord, "position" | "completedAt">>,
  ): Promise<ProgressRecord | null> {
    const [row] = await this.db
      .update(progressRecords)
      .set({
        ...("position" in patch ? { position: patch.position ?? null } : {}),
        ...("completedAt" in patch
          ? { completedAt: patch.completedAt ? new Date(patch.completedAt) : null }
          : {}),
      })
      .where(and(eq(progressRecords.orgId, orgId), eq(progressRecords.id, id)))
      .returning();
    return row ? toRecord(row) : null;
  }
}
translateDbErrors(DrizzleProgressRepository);

function attemptKey(row: StoredAttempt) {
  return {
    orgId: row.orgId,
    activityId: row.activityId,
    orgUserId: row.orgUserId,
    attempt: row.attempt,
  };
}

function attemptWhere(row: StoredAttempt) {
  return and(
    eq(assignmentAttempts.orgId, row.orgId),
    eq(assignmentAttempts.activityId, row.activityId),
    eq(assignmentAttempts.orgUserId, row.orgUserId),
    eq(assignmentAttempts.attempt, row.attempt),
  );
}

export class DrizzleAssignmentRepository implements AssignmentRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async attempts(orgId: string, activityId: string, orgUserId?: string): Promise<StoredAttempt[]> {
    const rows = await this.db
      .select()
      .from(assignmentAttempts)
      .where(
        and(
          eq(assignmentAttempts.orgId, orgId),
          eq(assignmentAttempts.activityId, activityId),
          orgUserId === undefined ? undefined : eq(assignmentAttempts.orgUserId, orgUserId),
        ),
      )
      .orderBy(assignmentAttempts.orgUserId, assignmentAttempts.attempt);
    return rows.map((row) => ({
      ...row,
      grade: row.grade && assignmentGradeSchema.parse(row.grade),
    }));
  }

  async insertAttempt(attempt: StoredAttempt): Promise<boolean> {
    const [inserted] = await this.db
      .insert(assignmentAttempts)
      .values(attempt)
      .onConflictDoNothing()
      .returning({ attempt: assignmentAttempts.attempt });
    return !!inserted;
  }

  async submitAttempt(attempt: StoredAttempt, fileIds: string[]): Promise<boolean> {
    const [row] = await this.db
      .update(assignmentAttempts)
      .set({
        assignment: attempt.assignment,
        submittedAt: attempt.submittedAt,
        requestId: attempt.requestId,
        text: attempt.text,
      })
      .where(and(attemptWhere(attempt), isNull(assignmentAttempts.submittedAt)))
      .returning({ attempt: assignmentAttempts.attempt });
    if (row && fileIds.length) {
      await this.db
        .insert(assignmentFiles)
        .values(fileIds.map((assetId) => ({ ...attemptKey(attempt), assetId })));
    }
    return !!row;
  }

  async markAttempt(attempt: StoredAttempt, expectedRevision: number): Promise<boolean> {
    const [row] = await this.db
      .update(assignmentAttempts)
      .set({ grade: attempt.grade, revision: attempt.revision })
      .where(and(attemptWhere(attempt), eq(assignmentAttempts.revision, expectedRevision)))
      .returning({ attempt: assignmentAttempts.attempt });
    return !!row;
  }

  async assignmentAssetIds(attempt: StoredAttempt): Promise<string[]> {
    const rows = await this.db
      .select({ id: assignmentFiles.assetId })
      .from(assignmentFiles)
      .where(
        and(
          eq(assignmentFiles.orgId, attempt.orgId),
          eq(assignmentFiles.activityId, attempt.activityId),
          eq(assignmentFiles.orgUserId, attempt.orgUserId),
          eq(assignmentFiles.attempt, attempt.attempt),
        ),
      );
    return rows.map((row) => row.id);
  }

  async assetsInUse(orgId: string, assetIds: string[]): Promise<string[]> {
    if (assetIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .selectDistinct({ id: assignmentFiles.assetId })
      .from(assignmentFiles)
      .where(and(eq(assignmentFiles.orgId, orgId), inArray(assignmentFiles.assetId, assetIds)));
    return rows.map((row) => row.id);
  }
}
translateDbErrors(DrizzleAssignmentRepository);
