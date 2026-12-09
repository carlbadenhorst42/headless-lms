// progress tables — one progress record per org user per target (activity,
// module, or course). Tracks lifecycle: started_at on open, position
// (typed resume payload) as the player reports it, completed_at when the rule is
// satisfied (null = in progress). Target is denormalized (type + id, no FK) so a
// record survives structure edits. Percentage and resume are derived on read;
// nothing here is a stored percentage.
import {
  pgTable,
  text,
  integer,
  jsonb,
  timestamp,
  primaryKey,
  index,
  unique,
  foreignKey,
} from "drizzle-orm/pg-core";
import type { Assignment, AssignmentGrade, ProgressRecord } from "@headless-lms/core/schemas";
import { genId } from "@headless-lms/core/shared/id";
import { organizations, orgUsers } from "./organizations.js";
import { assets } from "./assets.js";
import type { Expect, NoDrift } from "./drift.js";

export const progressRecords = pgTable(
  "progress_records",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    id: text("id")
      .notNull()
      .$defaultFn(() => genId("progress")),
    orgUserId: text("org_user_id").notNull(),
    targetType: text("target_type", {
      enum: ["activity", "module", "course"],
    }).notNull(),
    targetId: text("target_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    position: jsonb("position").$type<ProgressRecord["position"]>(), // opaque typed payload; service interprets per target type
    completedAt: timestamp("completed_at", { withTimezone: true }), // null = in progress
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.orgId, t.id] }),
    targetUq: unique().on(t.orgId, t.orgUserId, t.targetType, t.targetId),
    targetIdx: index("progress_records_target_idx").on(t.orgId, t.targetType, t.targetId),
    // The one org user reference the schema previously left unenforced.
    orgUserFk: foreignKey({
      columns: [t.orgId, t.orgUserId],
      foreignColumns: [orgUsers.orgId, orgUsers.id],
    }).onDelete("cascade"),
  }),
);

type _ProgressRecordsDrift = Expect<NoDrift<typeof progressRecords.$inferSelect, ProgressRecord>>;

export const assignmentAttempts = pgTable(
  "assignment_attempts",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    activityId: text("activity_id").notNull(),
    orgUserId: text("org_user_id").notNull(),
    attempt: integer("attempt").notNull(),
    assignment: jsonb("assignment").$type<Assignment>().notNull(),
    requestId: text("request_id"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    text: text("text").notNull(),
    grade: jsonb("grade").$type<AssignmentGrade>(),
    revision: integer("revision").notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.orgId, t.activityId, t.orgUserId, t.attempt] }),
    orgUserFk: foreignKey({
      columns: [t.orgId, t.orgUserId],
      foreignColumns: [orgUsers.orgId, orgUsers.id],
    }).onDelete("cascade"),
  }),
);

export const assignmentFiles = pgTable(
  "assignment_files",
  {
    orgId: text("org_id").notNull(),
    activityId: text("activity_id").notNull(),
    orgUserId: text("org_user_id").notNull(),
    attempt: integer("attempt").notNull(),
    assetId: text("asset_id").notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.orgId, t.activityId, t.orgUserId, t.attempt, t.assetId] }),
    assetIdx: index("assignment_files_asset_idx").on(t.orgId, t.assetId),
    attemptFk: foreignKey({
      name: "assignment_files_attempt_fk",
      columns: [t.orgId, t.activityId, t.orgUserId, t.attempt],
      foreignColumns: [
        assignmentAttempts.orgId,
        assignmentAttempts.activityId,
        assignmentAttempts.orgUserId,
        assignmentAttempts.attempt,
      ],
    }).onDelete("cascade"),
    assetFk: foreignKey({
      name: "assignment_files_asset_fk",
      columns: [t.orgId, t.assetId],
      foreignColumns: [assets.orgId, assets.id],
    }),
  }),
);
