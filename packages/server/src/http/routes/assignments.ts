import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  assignmentAttemptSchema,
  assignmentMarkSchema,
  assignmentSchema,
  assignmentSubmissionSchema,
  assignmentViewSchema,
  idSchema,
} from '@headless-lms/core/schemas';
import type { Container } from '../../app/container.js';
import { ActivityPathParam, refusals } from '../schemas/index.js';
import { resolveActor } from '../scope.js';

const Learner = ActivityPathParam.extend({ orgUserId: idSchema });
const Attempt = Learner.extend({ attempt: z.coerce.number().int().positive() });
const StaffAttempt = assignmentAttemptSchema.extend({ student: z.string() });

export async function assignmentRoutes(app: FastifyInstance, container: Container): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['Assignments'];

  r.route({
    method: 'PUT',
    url: '/api/activities/:activityId/assignment',
    schema: {
      operationId: 'setAssignment',
      tags,
      summary: 'Author an assignment on a course activity',
      description:
        'Requires course authoring permission. Updating the assignment does not change the rubric stored on a submitted attempt.',
      params: ActivityPathParam,
      body: assignmentSchema,
      response: { 204: z.void(), ...refusals(400, 403, 404) },
    },
    handler: async (req, reply) => {
      const actor = await resolveActor(container, req);
      await container.content.updateActivity(
        req.params.activityId,
        { settings: { assignment: req.body } },
        actor,
      );
      return reply.code(204).send();
    },
  });

  r.route({
    method: 'GET',
    url: '/api/member/activities/:activityId/assignment',
    schema: {
      operationId: 'getMyAssignment',
      tags,
      summary: 'Read your assignment and attempts',
      description: 'Requires access to the published activity. Only released grades are visible.',
      params: ActivityPathParam,
      response: { 200: assignmentViewSchema, ...refusals(403, 404) },
    },
    handler: async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      return container.queries.assignments.memberView(
        req.params.activityId,
        await resolveActor(container, req),
      );
    },
  });

  r.route({
    method: 'POST',
    url: '/api/member/activities/:activityId/assignment/submissions',
    schema: {
      operationId: 'submitAssignment',
      tags,
      summary: 'Submit an open assignment attempt',
      description:
        'Attach your own confirmed member uploads. First submission completes the activity. Repeating the same attempt and request ID returns its receipt.',
      params: ActivityPathParam,
      body: assignmentSubmissionSchema,
      response: { 200: assignmentViewSchema, ...refusals(400, 403, 404, 409) },
    },
    handler: async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const actor = await resolveActor(container, req);
      await container.assignments.submit(req.params.activityId, req.body, actor);
      return container.queries.assignments.memberView(req.params.activityId, actor);
    },
  });

  r.route({
    method: 'GET',
    url: '/api/activities/:activityId/assignment/submissions',
    schema: {
      operationId: 'listAssignmentSubmissions',
      tags,
      summary: 'List attempts for grading',
      description: 'Requires `courses:grade`. Includes private drafts and opened attempts.',
      params: ActivityPathParam,
      response: { 200: z.array(StaffAttempt), ...refusals(403, 404) },
    },
    handler: async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      return container.queries.assignments.staffView(
        req.params.activityId,
        await resolveActor(container, req),
      );
    },
  });

  r.route({
    method: 'PUT',
    url: '/api/activities/:activityId/assignment/submissions/:orgUserId/:attempt/grade',
    schema: {
      operationId: 'gradeAssignment',
      tags,
      summary: 'Save or release rubric scores and feedback',
      description:
        'Requires `courses:grade`. Each selection is the zero-based index of the level in the rubric stored with the attempt. Supply the current revision to avoid overwriting another grader’s changes.',
      params: Attempt,
      body: assignmentMarkSchema,
      response: { 204: z.void(), ...refusals(400, 403, 404, 409) },
    },
    handler: async (req, reply) => {
      await container.assignments.grade(
        req.params.activityId,
        req.params.orgUserId,
        req.params.attempt,
        req.body,
        await resolveActor(container, req),
      );
      return reply.code(204).send();
    },
  });

  r.route({
    method: 'POST',
    url: '/api/activities/:activityId/assignment/submissions/:orgUserId/:attempt/reopen',
    schema: {
      operationId: 'reopenAssignment',
      tags,
      summary: 'Open another attempt for a student',
      description:
        'Requires `courses:grade`. Earlier submissions and released grades remain in the history.',
      params: Attempt,
      response: { 204: z.void(), ...refusals(403, 404, 409) },
    },
    handler: async (req, reply) => {
      await container.assignments.openAttempt(
        req.params.activityId,
        req.params.orgUserId,
        req.params.attempt,
        await resolveActor(container, req),
      );
      return reply.code(204).send();
    },
  });
}
