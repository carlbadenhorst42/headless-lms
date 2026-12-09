import type { Actor } from '../shared/actor.js';
import {
  ConflictError,
  ForbiddenError,
  InvalidInputError,
  NotFoundError,
} from '../shared/errors.js';
import { assignmentSchema } from '../types/schemas/index.js';
import type {
  Assignment,
  AssignmentAttempt,
  AssignmentMark,
  AssignmentSubmission,
  AssignmentView,
} from '../types/schemas/index.js';
import type { CourseManagementService } from '../content/index.js';
import type {
  AssignmentRepository,
  AssignmentUnitOfWork,
  StoredAttempt,
} from './assignment-ports.js';
import type { ContentAccessReader, SystemActors } from './ports.js';
import type { ProgressServiceImpl } from './service.js';

type AssignmentFiles = {
  ownsAssignmentUpload(orgId: string, id: string, orgUserId: string): Promise<boolean>;
  assignmentFiles(orgId: string, assetIds: string[]): Promise<AssignmentAttempt['files']>;
};

interface Dependencies {
  content: Pick<CourseManagementService, 'lookupActivity' | 'findActivityCourseStructure'>;
  access: ContentAccessReader;
  system: SystemActors;
  assets: AssignmentFiles;
  repo: AssignmentRepository;
  uow: AssignmentUnitOfWork;
  progress: Pick<ProgressServiceImpl, 'completeAssignment'>;
}

export class AssignmentService {
  constructor(private readonly deps: Dependencies) {}

  private async activity(activityId: string, actor: Actor) {
    const activity = await this.deps.content.lookupActivity(actor.orgId, activityId);
    if (!activity) {
      throw new NotFoundError('Assignment', activityId);
    }
    const parsed = assignmentSchema.safeParse(
      (activity.settings as { assignment?: unknown } | null)?.assignment,
    );
    if (!parsed.success) {
      throw new NotFoundError('Assignment', activityId);
    }
    return { activity, assignment: parsed.data };
  }

  private async memberAssignment(activityId: string, actor: Actor) {
    const { activity, assignment } = await this.activity(activityId, actor);
    const structure = await this.deps.content.findActivityCourseStructure(
      activityId,
      this.deps.system.systemActor(actor.orgId),
    );
    if (
      structure?.courseStatus !== 'published' ||
      !(await this.deps.access.hasAccess(actor.orgId, actor.id, activity.courseId))
    ) {
      throw new NotFoundError('Assignment', activityId);
    }
    return { assignment, structure };
  }

  private async staffAssignment(activityId: string, actor: Actor) {
    const { activity, assignment } = await this.activity(activityId, actor);
    if (!actor.permissions.has('courses:grade', activity.courseId)) {
      throw new ForbiddenError('You do not have access to grade this assignment.');
    }
    return assignment;
  }

  private async viewAttempt(attempt: StoredAttempt, staff: boolean): Promise<AssignmentAttempt> {
    const { orgId, orgUserId, submittedAt, text, grade, revision, assignment } = attempt;
    const files = await this.deps.assets.assignmentFiles(
      orgId,
      await this.deps.repo.assignmentAssetIds(attempt),
    );
    return {
      attempt: attempt.attempt,
      orgUserId,
      assignment,
      submittedAt,
      text,
      files,
      late:
        !!submittedAt && !!assignment.dueAt && submittedAt.getTime() > Date.parse(assignment.dueAt),
      grade: staff || grade?.releasedAt ? grade : null,
      revision: staff ? revision : 0,
    };
  }

  private initialAttempt(
    activityId: string,
    orgId: string,
    orgUserId: string,
    assignment: Assignment,
    attempt: number,
  ): StoredAttempt {
    return {
      orgId,
      activityId,
      orgUserId,
      assignment,
      attempt,
      submittedAt: null,
      requestId: null,
      text: '',
      grade: null,
      revision: 0,
    };
  }

  async memberView(activityId: string, actor: Actor): Promise<AssignmentView> {
    const { assignment } = await this.memberAssignment(activityId, actor);
    const attempts = await this.deps.repo.attempts(actor.orgId, activityId, actor.id);
    const latest = attempts.at(-1);
    return {
      assignment,
      attempts: await Promise.all(
        attempts.filter((a) => a.submittedAt).map((a) => this.viewAttempt(a, false)),
      ),
      nextAttempt: latest ? (latest.submittedAt ? null : latest.attempt) : 1,
    };
  }

  async submit(activityId: string, input: AssignmentSubmission, actor: Actor): Promise<void> {
    const { assignment, structure } = await this.memberAssignment(activityId, actor);
    await this.deps.uow.run(async (scope) => {
      const rows = await scope.assignments.attempts(actor.orgId, activityId, actor.id);
      const prior = rows.find((row) => row.attempt === input.attempt);
      if (prior?.requestId === input.requestId) {
        return;
      }
      const latest = rows.at(-1);
      if (
        (latest && (latest.attempt !== input.attempt || latest.submittedAt)) ||
        (!latest && input.attempt !== 1)
      ) {
        throw new ConflictError('This attempt is closed.');
      }
      const owns = await Promise.all(
        input.assetIds.map((id) =>
          this.deps.assets.ownsAssignmentUpload(actor.orgId, id, actor.id),
        ),
      );
      if (owns.some((valid) => !valid)) {
        throw new InvalidInputError('Attach only your own confirmed files.');
      }
      const open = latest ?? this.initialAttempt(activityId, actor.orgId, actor.id, assignment, 1);
      if (!latest) {
        await scope.assignments.insertAttempt(open);
      }
      const submitted = {
        ...open,
        assignment,
        submittedAt: new Date(),
        requestId: input.requestId,
        text: input.text,
      };
      if (!(await scope.assignments.submitAttempt(submitted, input.assetIds))) {
        const winner = (await scope.assignments.attempts(actor.orgId, activityId, actor.id)).find(
          (row) => row.attempt === input.attempt,
        );
        if (winner?.requestId === input.requestId) {
          return;
        }
        throw new ConflictError('This attempt is closed.');
      }
      if (input.attempt === 1) {
        await this.deps.progress.completeAssignment(structure, actor, activityId, scope);
      }
    });
  }

  async staffView(activityId: string, actor: Actor): Promise<AssignmentAttempt[]> {
    await this.staffAssignment(activityId, actor);
    const attempts = await this.deps.repo.attempts(actor.orgId, activityId);
    return Promise.all(attempts.map((attempt) => this.viewAttempt(attempt, true)));
  }

  async openAttempt(
    activityId: string,
    orgUserId: string,
    previousAttempt: number,
    actor: Actor,
  ): Promise<void> {
    const assignment = await this.staffAssignment(activityId, actor);
    await this.deps.uow.run(async ({ assignments }) => {
      const latest = (await assignments.attempts(actor.orgId, activityId, orgUserId)).at(-1);
      if (latest?.attempt === previousAttempt + 1 && !latest.submittedAt) {
        return;
      }
      if (!latest?.submittedAt || latest.attempt !== previousAttempt) {
        throw new ConflictError('Only the latest submitted attempt can be reopened.');
      }
      await assignments.insertAttempt(
        this.initialAttempt(activityId, actor.orgId, orgUserId, assignment, previousAttempt + 1),
      );
    });
  }

  async grade(
    activityId: string,
    orgUserId: string,
    attempt: number,
    input: AssignmentMark,
    actor: Actor,
  ): Promise<void> {
    await this.staffAssignment(activityId, actor);
    if (input.release && !input.feedback.trim()) {
      throw new InvalidInputError('Add written feedback before releasing the grade.');
    }
    await this.deps.uow.run(async ({ assignments }) => {
      const current = (await assignments.attempts(actor.orgId, activityId, orgUserId)).find(
        (row) => row.attempt === attempt,
      );
      if (!current?.submittedAt) {
        throw new NotFoundError('Submission', String(attempt));
      }
      if (current.grade?.releasedAt || current.revision !== input.revision) {
        throw new ConflictError('The grade has changed or has already been released.');
      }
      const criteria = current.assignment.criteria;
      if (
        input.selections.length !== criteria.length ||
        criteria.some((criterion, i) => !criterion.levels[input.selections[i]!])
      ) {
        throw new InvalidInputError('Select one performance level for each criterion.');
      }
      const next: StoredAttempt = {
        ...current,
        revision: current.revision + 1,
        grade: {
          selections: input.selections,
          feedback: input.feedback,
          total: criteria.reduce((sum, c, i) => sum + c.levels[input.selections[i]!]!.points, 0),
          maximum: criteria.reduce(
            (sum, c) => sum + Math.max(...c.levels.map((level) => level.points)),
            0,
          ),
          releasedAt: input.release ? new Date() : null,
        },
      };
      if (!(await assignments.markAttempt(next, input.revision))) {
        throw new ConflictError('The grade has changed.');
      }
    });
  }
}
