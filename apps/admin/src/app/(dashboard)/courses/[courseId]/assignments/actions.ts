"use server";

import { Assignments, type GradeAssignmentData, type SetAssignmentData } from "@headless-lms/sdk";
import { authHeaders } from "@/lib/api/server-call";

export async function saveAssignment(activityId: string, input: SetAssignmentData["body"]) {
  await Assignments.setAssignment({ activityId, ...input }, await authHeaders());
}

export async function saveAssignmentGrade(
  activityId: string,
  orgUserId: string,
  attempt: number,
  input: GradeAssignmentData["body"],
) {
  await Assignments.gradeAssignment(
    { activityId, orgUserId, attempt, ...input },
    await authHeaders(),
  );
}

export async function openAssignmentAttempt(
  activityId: string,
  orgUserId: string,
  attempt: number,
) {
  await Assignments.reopenAssignment({ activityId, orgUserId, attempt }, await authHeaders());
}
