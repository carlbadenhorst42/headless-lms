import { afterAll, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { genId } from '@headless-lms/core/shared/id';
import type { ObjectStorage } from '@headless-lms/core/shared/ports';
import { assignmentRoutes } from '../http/routes/assignments.js';
import { buildContainer } from './container.js';
import { createDb, schema } from './db.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('assignment attempts on PostgreSQL', () => {
  const orgId = genId('organization');
  const outsiderOrg = genId('organization');
  const identities = ['Student', 'Classmate'].map((firstName) => ({
    id: genId('user'),
    firstName,
    email: `${crypto.randomUUID()}@example.test`,
  }));
  const members = identities.map((user) => ({ id: genId('orgUser'), orgId, userId: user.id }));
  const objectLinks = vi.fn<ObjectStorage['presignDownload']>(
    async ({ key }) => `https://files.example.test/${key}`,
  );
  const storage: ObjectStorage = {
    uploadExpirySeconds: 300,
    presignUpload: async ({ key }) => ({
      key,
      method: 'PUT',
      url: 'https://files.example.test/upload',
      headers: {},
      expiresInSeconds: 300,
    }),
    presignDownload: objectLinks,
    stat: async (key) => ({ key, size: 26, contentType: 'application/pdf' }),
    list: async () => [],
    copy: async () => {},
    publish: async () => {},
    publicUrl: (key) => `https://files.example.test/${key}`,
    remove: async () => {},
  };
  const db = url ? createDb(url) : null;

  afterAll(async () => {
    if (db) {
      await db.$client.query('delete from organizations where id = any($1)', [
        [orgId, outsiderOrg],
      ]);
      await db.$client.query('delete from users where id = any($1)', [
        identities.map((user) => user.id),
      ]);
      await db.$client.end();
    }
  });

  it('commits a private late submission once, releases a snapshot grade, and opens a new attempt', async () => {
    const fixture = db!;
    await fixture.insert(schema.users).values(identities);
    await fixture.insert(schema.organizations).values(
      [orgId, outsiderOrg].map((id) => ({
        id,
        name: 'Assignment test',
        slug: id,
        createdBy: identities[0]!.id,
      })),
    );
    await fixture.insert(schema.orgUsers).values(members);

    const container = await buildContainer(
      {
        databaseUrl: url!,
        databasePool: { idleTimeoutMillis: 250 },
        authBaseURL: 'https://api.example.test',
        adminAppUrl: 'https://admin.example.test',
        trustedOrigins: ['https://admin.example.test'],
        authSecret: 'a'.repeat(32),
        credentialStoreKey: Buffer.alloc(32, 1).toString('base64'),
        deliveryExpirySeconds: 3600,
        memberImageMaxBytes: 100000,
        memberFileMaxBytes: 1000000,
        logging: { level: 'error' },
      },
      { adapters: { storage } },
    );
    const member = (await container.organizations.actorFor(orgId, members[0]!.id))!;
    const classmate = (await container.organizations.actorFor(orgId, members[1]!.id))!;
    const grader = container.organizations.systemActor(orgId);
    const course = await container.content.createCourse({ title: 'Research methods' }, grader);
    const module = await container.content.createModule(course.id, 'Evidence', grader);
    await container.content.updateCourse(course.id, { status: 'published' }, grader);
    await fixture.insert(schema.entitlements).values(
      members.map((user) => ({
        orgId,
        orgUserId: user.id,
        contentId: course.id,
      })),
    );
    const assignment = {
      instructions: 'Explain your sources.',
      dueAt: '2025-01-01T00:00:00Z',
      criteria: [
        {
          label: 'Evidence',
          levels: [
            { label: 'Developing', description: 'Lists a source.', points: 2 },
            { label: 'Proficient', description: 'Explains the sources.', points: 5 },
          ],
        },
      ],
    };
    const activity = await container.content.createActivity(
      module.id,
      { settings: { assignment } },
      grader,
    );
    const progress = await container.progress.report(
      { activityId: activity.id, reports: [{ completed: true }] },
      member,
    );
    expect(progress.completedAt).toBeNull();

    const { asset } = await container.assets.requestUpload(
      {
        filename: 'sources.pdf',
        contentType: 'application/pdf',
        source: 'member',
        assignmentOnly: true,
      },
      member,
    );
    await container.assets.confirm(asset.id, member);
    expect(await container.assets.ownsUpload(orgId, asset.id, member.id)).toBe(false);
    expect(await container.assets.readyFiles(orgId, [asset.id])).toEqual({});
    await expect(container.queries.assets.getAsset(asset.id, grader)).rejects.toThrow(
      'Asset not found',
    );
    expect(await container.queries.assets.getAsset(asset.id, member)).toMatchObject({
      url: null,
      status: 'ready',
    });
    const submission = {
      attempt: 1,
      text: 'My evidence',
      requestId: crypto.randomUUID(),
      assetIds: [asset.id],
    };
    await expect(container.assignments.submit(activity.id, submission, classmate)).rejects.toThrow(
      'own confirmed files',
    );
    await Promise.all([
      container.assignments.submit(activity.id, submission, member),
      container.assignments.submit(activity.id, submission, member),
    ]);
    await expect(
      container.assignments.submit(
        activity.id,
        { ...submission, requestId: crypto.randomUUID() },
        member,
      ),
    ).rejects.toThrow('attempt is closed');
    expect((await container.queries.progress.getCourseProgress(course.id, member)).progress).toBe(
      100,
    );
    const view = await container.queries.assignments.memberView(activity.id, member);
    expect(view).toMatchObject({
      attempts: [{ attempt: 1, text: 'My evidence', late: true, files: [{ id: asset.id }] }],
      nextAttempt: null,
    });
    expect(objectLinks).toHaveBeenCalledWith(
      expect.objectContaining({ privateCache: true, expiresInSeconds: 300 }),
    );
    expect(
      (await container.queries.assignments.memberView(activity.id, classmate)).attempts,
    ).toEqual([]);
    await expect(container.queries.assignments.staffView(activity.id, classmate)).rejects.toThrow(
      'access to grade',
    );
    await expect(
      container.queries.assignments.staffView(
        activity.id,
        container.organizations.systemActor(outsiderOrg),
      ),
    ).rejects.toThrow('Assignment not found');
    await expect(container.assets.remove(asset.id, member)).rejects.toThrow('still in use');

    await container.content.updateActivity(
      activity.id,
      {
        settings: {
          assignment: {
            ...assignment,
            criteria: [
              {
                ...assignment.criteria[0],
                levels: [
                  ...assignment.criteria[0]!.levels,
                  { label: 'Advanced', description: 'Evaluates the sources.', points: 10 },
                ],
              },
            ],
          },
        },
      },
      grader,
    );
    await container.assignments.grade(
      activity.id,
      member.id,
      1,
      { selections: [1], feedback: 'Good sources.', release: false, revision: 0 },
      grader,
    );
    expect(
      (await container.queries.assignments.memberView(activity.id, member)).attempts[0]!.grade,
    ).toBeNull();
    await expect(
      container.assignments.grade(
        activity.id,
        member.id,
        1,
        { selections: [1], feedback: 'Stale edit.', release: true, revision: 0 },
        grader,
      ),
    ).rejects.toThrow('grade has changed');
    await container.assignments.grade(
      activity.id,
      member.id,
      1,
      { selections: [1], feedback: 'Good sources.', release: true, revision: 1 },
      grader,
    );
    await Promise.all([
      container.assignments.openAttempt(activity.id, member.id, 1, grader),
      container.assignments.openAttempt(activity.id, member.id, 1, grader),
    ]);
    expect(await container.queries.assignments.memberView(activity.id, member)).toMatchObject({
      attempts: [{ grade: { total: 5, maximum: 5, feedback: 'Good sources.' } }],
      nextAttempt: 2,
    });
    await container.assignments.submit(
      activity.id,
      { attempt: 2, requestId: crypto.randomUUID(), text: '', assetIds: [asset.id] },
      member,
    );
    expect(
      (await container.queries.assignments.memberView(activity.id, member)).attempts,
    ).toHaveLength(2);
    expect((await container.queries.progress.getCourseProgress(course.id, member)).progress).toBe(
      100,
    );

    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.addHook('preHandler', async (request) => {
      const actor = request.headers['x-test-grader'] ? grader : member;
      request.authOrgId = orgId;
      request.authUserId = identities[0]!.id;
      request.orgId = orgId;
      request.resolvedCaller = {
        orgId,
        userId: identities[0]!.id,
        orgUserId: actor.id,
        actor,
      };
    });
    await assignmentRoutes(app, container);
    try {
      const own = await app.inject({
        method: 'GET',
        url: `/api/member/activities/${activity.id}/assignment`,
      });
      expect(own.statusCode).toBe(200);
      expect(own.headers['cache-control']).toBe('private, no-store');
      expect(own.json()).toMatchObject({
        attempts: [{ grade: { total: 5 } }, { grade: null }],
        nextAttempt: null,
      });
      const staff = await app.inject({
        method: 'GET',
        url: `/api/activities/${activity.id}/assignment/submissions`,
        headers: { 'x-test-grader': 'yes' },
      });
      expect(staff.statusCode).toBe(200);
      expect(staff.json()).toMatchObject([
        { student: 'Student', attempt: 1 },
        { student: 'Student', attempt: 2 },
      ]);
    } finally {
      await app.close();
    }
  });
});
