import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import sharp from 'sharp';
import { Database } from '../../apps/api/src/lib/database.js';
import { AuthService } from '../../apps/api/src/modules/auth/service.js';
import { CivicService } from '../../apps/api/src/modules/civic/service.js';
import { localStorage } from '../../apps/api/src/modules/civic/storage.js';
import { createApp } from '../../apps/api/src/app.js';
import { parseEnvironment } from '../../apps/api/src/config.js';
import {
  setScope,
  actorFor,
} from '../../apps/api/src/modules/civic/workflow.js';
import { statuses, type UserDTO } from '@civiq/shared';
import { cleanupMedia } from '../../apps/api/src/modules/civic/cleanup.js';
import { hashToken } from '../../apps/api/src/modules/auth/crypto.js';

type Client = { headers: Record<string, string>; user?: UserDTO };
const origin = 'http://127.0.0.1:3000';
const base = { Origin: origin, 'X-Civiq-Request': '1' };
const password = 'test-only civic lifecycle password';

describe('complete civic workflow with real MongoDB and private local image storage', () => {
  let replica: MongoMemoryReplSet;
  let directory: string;
  let app: ReturnType<typeof createApp>;
  let auth: AuthService;
  let civic: CivicService;
  const database = new Database();
  let admin: Client,
    citizen: Client,
    other: Client,
    staff: Client,
    outsider: Client;
  let departmentId: string, wardId: string;
  let image: Buffer;
  const post = (url: string, client: Client, body: object) =>
    request(app)
      .post(`/api/v1/${url}`)
      .set({ ...base, ...client.headers })
      .send(body);
  const get = (url: string, client: Client = { headers: {} }) =>
    request(app).get(`/api/v1/${url}`).set(client.headers);
  const patch = (url: string, client: Client, body: object) =>
    request(app)
      .patch(`/api/v1/${url}`)
      .set({ ...base, ...client.headers })
      .send(body);
  async function login(email: string, user: UserDTO): Promise<Client> {
    const session = await auth.login(email, password);
    return {
      user,
      headers: {
        Cookie: `civiq_session=${session.token}`,
        'X-CSRF-Token': session.csrfToken,
      },
    };
  }
  async function guest(): Promise<Client> {
    const response = await post('guest-sessions', { headers: {} }, {}).expect(
      201,
    );
    return { headers: { 'X-Guest-Token': response.body.data.token } };
  }
  async function upload(
    client: Client,
    kind: 'BEFORE' | 'AFTER' = 'BEFORE',
    issuePublicId?: string,
    body = image,
  ) {
    const intent = await post('media/upload-intents', client, {
      mimeType: 'image/png',
      sizeBytes: body.length,
      kind,
      ...(issuePublicId ? { issuePublicId } : {}),
    }).expect(201);
    await request(app)
      .put(intent.body.data.uploadUrl)
      .set({
        ...base,
        ...client.headers,
        'Content-Type': 'image/png',
        'X-Upload-Token': intent.body.data.uploadToken,
      })
      .send(body)
      .expect(204);
    const done = await post(
      `media/${intent.body.data.mediaId}/complete`,
      client,
      {},
    );
    return { id: String(intent.body.data.mediaId), intent, done };
  }
  async function create(
    client = citizen,
    title = 'Damaged public footpath',
    key = crypto.randomUUID(),
  ) {
    const media = await upload(client);
    expect(media.done.status).toBe(200);
    const input = {
      title,
      description:
        'A deep broken section makes this public path difficult to use.',
      category: 'ROADS',
      addressText: 'A precise operational street landmark',
      location: { type: 'Point', coordinates: [82.987654, 25.324567] },
      mediaIds: [media.id],
      consent: true,
    };
    const response = await post(
      'issues',
      { ...client, headers: { ...client.headers, 'Idempotency-Key': key } },
      input,
    ).expect(201);
    return {
      publicId: String(response.body.data.publicId),
      trackingToken: response.body.data.trackingToken as string | undefined,
      mediaId: media.id,
      input,
      key,
    };
  }
  async function assign(publicId: string) {
    const detail = await get(`admin/issues/${publicId}`, admin).expect(200);
    return post(`admin/issues/${publicId}/assignments`, admin, {
      departmentId,
      wardId,
      authorityUserId: staff.user!.id,
      reason: 'Route to the responsible pilot team.',
      expectedVersion: detail.body.data.issue.version,
    });
  }
  async function transition(
    publicId: string,
    status: string,
    note = 'Repair crew is working on this issue.',
  ) {
    const detail = await get(`authority/issues/${publicId}`, staff).expect(200);
    return post(`authority/issues/${publicId}/transitions`, staff, {
      toStatus: status,
      publicNote: note,
      expectedVersion: detail.body.data.issue.version,
    });
  }
  async function fixed(publicId: string) {
    await assign(publicId).then((r) => expect(r.status).toBe(200));
    await transition(publicId, 'IN_PROGRESS').then((r) =>
      expect(r.status).toBe(200),
    );
    await transition(publicId, 'INSPECTED').then((r) =>
      expect(r.status).toBe(200),
    );
    expect((await upload(staff, 'AFTER', publicId)).done.status).toBe(200);
    await transition(publicId, 'FIXED_PENDING_CITIZEN').then((r) =>
      expect(r.status).toBe(200),
    );
  }
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'civiq-media-'));
    replica = await MongoMemoryReplSet.create({
      binary: {
        downloadDir: fileURLToPath(
          new URL('../../.cache/mongodb', import.meta.url),
        ),
      },
      replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
    });
    await database.connect(replica.getUri('civic_test'));
    auth = new AuthService(
      database.connection,
      { async sendReset() {} },
      origin,
    );
    await auth.initialize();
    civic = new CivicService(
      database.connection,
      auth,
      localStorage(directory),
    );
    await civic.initialize();
    const adminUser = await auth.bootstrapAdmin({
      name: 'Test Administrator',
      email: 'civic-admin@example.test',
      password,
    });
    admin = await login(adminUser.email, adminUser);
    const citizenUser = await auth.register({
      name: 'Test Reporter',
      email: 'civic-reporter@example.test',
      password,
    });
    citizen = await login(citizenUser.email, citizenUser);
    const otherUser = await auth.register({
      name: 'Other Reporter',
      email: 'other-reporter@example.test',
      password,
    });
    other = await login(otherUser.email, otherUser);
    const department = await civic.models.Department.create({
      name: 'Test Roads',
      code: 'TEST_ROADS',
      description: 'Synthetic test department',
    });
    departmentId = department.id;
    const ward = await civic.models.Ward.create({
      name: 'Test Ward',
      code: 'TEST_WARD',
      description: 'Synthetic test ward',
    });
    wardId = ward.id;
    const otherDepartment = await civic.models.Department.create({
      name: 'Other Department',
      code: 'OTHER_DEPT',
    });
    const otherWard = await civic.models.Ward.create({
      name: 'Other Ward',
      code: 'OTHER_WARD',
    });
    const authority = await auth.createAuthority(
      { name: 'Test Authority', email: 'civic-staff@example.test', password },
      adminUser,
    );
    await setScope(
      civic,
      authority.id,
      { departmentId, wardIds: [wardId] },
      actorFor(adminUser),
    );
    staff = await login(authority.email, {
      ...authority,
      departmentId,
      wardIds: [wardId],
    });
    const outside = await auth.createAuthority(
      { name: 'Outside Staff', email: 'outside-staff@example.test', password },
      adminUser,
    );
    await setScope(
      civic,
      outside.id,
      { departmentId: otherDepartment.id, wardIds: [otherWard.id] },
      actorFor(adminUser),
    );
    outsider = await login(outside.email, {
      ...outside,
      departmentId: otherDepartment.id,
      wardIds: [otherWard.id],
    });
    image = await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#557755' },
    })
      .png()
      .withMetadata({ exif: { IFD0: { Artist: 'Private test metadata' } } })
      .toBuffer();
  });
  beforeEach(async () => {
    await Promise.all([
      civic.models.Issue.deleteMany({}),
      civic.models.Media.deleteMany({}),
      civic.models.History.deleteMany({}),
      civic.models.Assignment.deleteMany({}),
      civic.models.Note.deleteMany({}),
      civic.models.Feedback.deleteMany({}),
      civic.models.Guest.deleteMany({}),
    ]);
    app = createApp({
      config: parseEnvironment({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      auth,
      civic,
      isDatabaseReady: () => database.isReady(),
    });
  });
  afterAll(async () => {
    await database.disconnect();
    await replica?.stop();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('accepts a real image, removes EXIF, rounds public coordinates and never serializes private fields', async () => {
    const report = await create();
    const response = await get(`issues/${report.publicId}`).expect(200);
    expect(response.body.data.issue.location.coordinates).toEqual([
      82.988, 25.325,
    ]);
    expect(response.body.data).not.toHaveProperty('addressText');
    expect(response.body.data).not.toHaveProperty('privateLocation');
    expect(JSON.stringify(response.body)).not.toMatch(
      /guestTokenHash|reporterUserId|passwordHash|rawKey|readyKey|Private test metadata|precise operational/,
    );
    const privateView = await get(
      `issues/${report.publicId}/track`,
      citizen,
    ).expect(200);
    expect(privateView.body.data.privateLocation.coordinates).toEqual([
      82.987654, 25.324567,
    ]);
    const content = await get(`media/${report.mediaId}/content`).expect(200);
    expect(content.headers['content-type']).toContain('image/jpeg');
    const metadata = await sharp(content.body as Buffer).metadata();
    expect(metadata.exif).toBeUndefined();
    const media = await civic.models.Media.findById(report.mediaId);
    expect(media?.readyKey).toMatch(/^ready\//);
    expect(media?.rawKey).toMatch(/^pending\//);
  });
  it('returns the same report on a retry and rejects key reuse with a changed body', async () => {
    const report = await create();
    const client = {
      ...citizen,
      headers: { ...citizen.headers, 'Idempotency-Key': report.key },
    };
    const repeated = await post('issues', client, report.input).expect(201);
    expect(repeated.body.data.publicId).toBe(report.publicId);
    expect(await civic.models.Issue.countDocuments()).toBe(1);
    await post('issues', client, {
      ...report.input,
      title: 'Different report data',
    }).expect(409);
  });
  it('supports guest private tracking with hash-only storage and deterministic authorized retries', async () => {
    const client = await guest();
    const report = await create(client);
    expect(report.trackingToken).toMatch(/^[a-f0-9]{64}$/);
    const stored = await civic.models.Issue.findOne({
      publicId: report.publicId,
    });
    expect(stored?.guestTokenHash).toBe(hashToken(report.trackingToken!));
    await get(`issues/${report.publicId}/track`).expect(404);
    await get(`issues/${report.publicId}/track`, {
      headers: { 'X-Issue-Token': 'f'.repeat(64) },
    }).expect(404);
    await get(`issues/${report.publicId}/track`, {
      headers: { 'X-Issue-Token': report.trackingToken! },
    }).expect(200);
    const retry = await post(
      'issues',
      { headers: { ...client.headers, 'Idempotency-Key': report.key } },
      report.input,
    ).expect(201);
    expect(retry.body.data.trackingToken).toBe(report.trackingToken);
  });
  it('rejects wrong signatures, mismatched sizes, missing uploads, expired tickets and reattachment', async () => {
    const invalid = await upload(
      citizen,
      'BEFORE',
      undefined,
      Buffer.from('not a PNG image'),
    );
    expect(invalid.done.status).toBe(400);
    const intent = await post('media/upload-intents', citizen, {
      mimeType: 'image/png',
      sizeBytes: image.length,
      kind: 'BEFORE',
    }).expect(201);
    await post(
      `media/${intent.body.data.mediaId}/complete`,
      citizen,
      {},
    ).expect(400);
    await request(app)
      .put(intent.body.data.uploadUrl)
      .set({
        ...base,
        ...citizen.headers,
        'Content-Type': 'image/png',
        'X-Upload-Token': intent.body.data.uploadToken,
      })
      .send(Buffer.from('too short'))
      .expect(400);
    await civic.models.Media.updateOne(
      { _id: intent.body.data.mediaId },
      { $set: { expiresAt: new Date(0) } },
    );
    await request(app)
      .put(intent.body.data.uploadUrl)
      .set({
        ...base,
        ...citizen.headers,
        'Content-Type': 'image/png',
        'X-Upload-Token': intent.body.data.uploadToken,
      })
      .send(image)
      .expect(404);
    const report = await create();
    await post(
      'issues',
      {
        headers: { ...citizen.headers, 'Idempotency-Key': crypto.randomUUID() },
      },
      report.input,
    ).expect(400);
    await post(`media/${report.mediaId}/complete`, other, {}).expect(404);
  });
  it('enforces scope, valid transitions, required evidence, history consistency and confirmed closure', async () => {
    const report = await create();
    expect((await assign(report.publicId)).status).toBe(200);
    await get(`authority/issues/${report.publicId}`, outsider).expect(404);
    const queue = await get('authority/issues', outsider).expect(200);
    expect(queue.body.meta.total).toBe(0);
    await transition(report.publicId, 'CITIZEN_CONFIRMED').then((r) =>
      expect(r.status).toBe(409),
    );
    await transition(report.publicId, 'IN_PROGRESS').then((r) =>
      expect(r.status).toBe(200),
    );
    await transition(report.publicId, 'INSPECTED').then((r) =>
      expect(r.status).toBe(200),
    );
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN').then((r) =>
      expect(r.body.error.code).toBe('EVIDENCE_REQUIRED'),
    );
    expect((await upload(staff, 'AFTER', report.publicId)).done.status).toBe(
      200,
    );
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN', '').then((r) =>
      expect(r.status).toBe(400),
    );
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN').then((r) =>
      expect(r.status).toBe(200),
    );
    const pending = await get(
      `issues/${report.publicId}/track`,
      citizen,
    ).expect(200);
    await post(`issues/${report.publicId}/verification`, other, {
      resolution: 'CONFIRMED',
      comment: '',
      expectedVersion: pending.body.data.issue.version,
    }).expect(404);
    await post(`issues/${report.publicId}/verification`, citizen, {
      resolution: 'CONFIRMED',
      comment: 'The repair looks complete.',
      rating: 5,
      expectedVersion: pending.body.data.issue.version,
    }).expect(200);
    const saved = await civic.models.Issue.findOne({
      publicId: report.publicId,
    });
    expect(saved?.status).toBe('CITIZEN_CONFIRMED');
    const events = await civic.models.History.find({
      issueId: saved!._id,
    }).sort({ createdAt: 1 });
    expect(events.map((e) => e.toStatus)).toEqual([
      'OPEN',
      'TRIAGED',
      'IN_PROGRESS',
      'INSPECTED',
      'FIXED_PENDING_CITIZEN',
      'CITIZEN_CONFIRMED',
    ]);
    expect(saved?.firstResponseAt).toBeInstanceOf(Date);
    expect(saved?.fixedAt).toBeInstanceOf(Date);
    expect(saved?.confirmedAt).toBeInstanceOf(Date);
    expect(
      await auth.models.AuditEvent.countDocuments({ resourceId: saved!._id }),
    ).toBeGreaterThanOrEqual(events.length);
  });
  it('reopens partial repairs, requires new evidence after rework, and does not auto-confirm silence', async () => {
    const report = await create();
    await fixed(report.publicId);
    const pending = await get(
      `issues/${report.publicId}/track`,
      citizen,
    ).expect(200);
    expect(pending.body.data.issue.status).toBe('FIXED_PENDING_CITIZEN');
    await post(`issues/${report.publicId}/verification`, citizen, {
      resolution: 'PARTIAL',
      comment: 'Debris still blocks the path.',
      rating: 2,
      expectedVersion: pending.body.data.issue.version,
    }).expect(200);
    const queue = await get('authority/issues?status=REOPENED', staff).expect(
      200,
    );
    expect(queue.body.data[0].publicId).toBe(report.publicId);
    await transition(report.publicId, 'IN_PROGRESS').then((r) =>
      expect(r.status).toBe(200),
    );
    await transition(report.publicId, 'INSPECTED').then((r) =>
      expect(r.status).toBe(200),
    );
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN').then((r) =>
      expect(r.body.error.code).toBe('EVIDENCE_REQUIRED'),
    );
    expect((await upload(staff, 'AFTER', report.publicId)).done.status).toBe(
      200,
    );
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN').then((r) =>
      expect(r.status).toBe(200),
    );
    const detail = await get(`issues/${report.publicId}/track`, citizen).expect(
      200,
    );
    await post(`issues/${report.publicId}/verification`, citizen, {
      resolution: 'CONFIRMED',
      comment: 'The remaining work is done.',
      expectedVersion: detail.body.data.issue.version,
    }).expect(200);
    expect(await civic.models.Feedback.countDocuments({ active: true })).toBe(
      1,
    );
    expect(await civic.models.Feedback.countDocuments()).toBe(2);
  });
  it('rejects concurrent stale transitions without duplicate history', async () => {
    const report = await create();
    expect((await assign(report.publicId)).status).toBe(200);
    const detail = await get(
      `authority/issues/${report.publicId}`,
      staff,
    ).expect(200);
    const input = {
      toStatus: 'IN_PROGRESS',
      publicNote: 'Work accepted.',
      expectedVersion: detail.body.data.issue.version,
    };
    const attempts = await Promise.all([
      post(`authority/issues/${report.publicId}/transitions`, staff, input),
      post(`authority/issues/${report.publicId}/transitions`, staff, input),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    const issue = await civic.models.Issue.findOne({
      publicId: report.publicId,
    });
    expect(
      await civic.models.History.countDocuments({
        issueId: issue!._id,
        toStatus: 'IN_PROGRESS',
      }),
    ).toBe(1);
  });
  it('keeps internal notes private and hides evidence with a moderated report', async () => {
    const report = await create();
    expect((await assign(report.publicId)).status).toBe(200);
    await post(`authority/issues/${report.publicId}/notes`, staff, {
      text: 'Private operational contact information',
      visibility: 'INTERNAL',
    }).expect(201);
    await post(`authority/issues/${report.publicId}/notes`, staff, {
      text: 'Repair team scheduled.',
      visibility: 'PUBLIC',
    }).expect(201);
    const publicView = await get(`issues/${report.publicId}`).expect(200);
    expect(JSON.stringify(publicView.body)).not.toContain(
      'Private operational',
    );
    expect(publicView.body.data.notes).toHaveLength(1);
    await patch(`admin/issues/${report.publicId}/visibility`, admin, {
      visibility: 'HIDDEN',
      reason: 'Contains sensitive public information.',
    }).expect(200);
    await get(`issues/${report.publicId}`).expect(404);
    await get(`media/${report.mediaId}/content`).expect(404);
    const list = await get('issues').expect(200);
    expect(list.body.meta.total).toBe(0);
    await get(`issues/${report.publicId}/track`, citizen).expect(200);
    await get(`media/${report.mediaId}/content`, citizen).expect(200);
    expect(await civic.models.History.countDocuments()).toBe(2);
  });
  it('uses real geographic records and metric definitions rather than fabricated counts', async () => {
    const report = await create();
    await fixed(report.publicId);
    const current = await get(
      `issues/${report.publicId}/track`,
      citizen,
    ).expect(200);
    await post(`issues/${report.publicId}/verification`, citizen, {
      resolution: 'CONFIRMED',
      comment: '',
      rating: 4,
      expectedVersion: current.body.data.issue.version,
    }).expect(200);
    await create(citizen, 'Another nearby infrastructure report');
    const overview = await get('admin/analytics/overview', admin).expect(200);
    expect(overview.body.data).toMatchObject({
      total: 2,
      active: 1,
      confirmed: 1,
      confirmedRate: 50,
      averageRating: 4,
    });
    expect(overview.body.data.firstResponseHours.sampleSize).toBe(1);
    expect(overview.body.data.hotspots[0].count).toBe(2);
    const map = await get('geo/issues?bbox=82,25,83,26').expect(200);
    expect(map.body.meta.total).toBe(2);
    const empty = await get('geo/issues?bbox=1,1,2,2').expect(200);
    expect(empty.body.meta.total).toBe(0);
    await get('geo/issues?bbox=90,0,10,10').expect(400);
    await get(
      'admin/analytics/overview?from=2020-01-01T00:00:00.000Z&to=2026-01-01T00:00:00.000Z',
      admin,
    ).expect(400);
    expect(overview.body.data.definitions.length).toBeGreaterThan(3);
  });
  it('requires administrative scope management and prevents scope changes stranding active work', async () => {
    const report = await create();
    expect((await assign(report.publicId)).status).toBe(200);
    const newWard = await civic.models.Ward.create({
      name: 'Temporary Test Ward',
      code: `TMP_${Date.now()}`,
    });
    await patch(`admin/users/${staff.user!.id}/scope`, citizen, {
      departmentId,
      wardIds: [newWard.id],
    }).expect(403);
    await patch(`admin/users/${staff.user!.id}/scope`, admin, {
      departmentId,
      wardIds: [newWard.id],
    }).expect(409);
    await patch(`admin/departments/${departmentId}`, admin, {
      isActive: false,
    }).expect(409);
    await get('admin/audit-events', citizen).expect(403);
    await get('admin/audit-events', admin).expect(200);
  });
  it('does not permit unauthenticated writes, mass assignment or unready/foreign media', async () => {
    const client = await guest();
    const intent = await post('media/upload-intents', client, {
      mimeType: 'image/png',
      sizeBytes: image.length,
      kind: 'BEFORE',
    }).expect(201);
    await post(
      'issues',
      {
        headers: { ...client.headers, 'Idempotency-Key': crypto.randomUUID() },
      },
      {
        title: 'Issue without ready media',
        description: 'A public problem to report.',
        category: 'ROADS',
        location: { type: 'Point', coordinates: [10, 20] },
        addressText: 'Public landmark',
        mediaIds: [intent.body.data.mediaId],
        consent: true,
      },
    ).expect(400);
    await request(app).post('/api/v1/issues').send({}).expect(403);
    await post('media/upload-intents', citizen, {
      mimeType: 'text/html',
      sizeBytes: 20,
      kind: 'BEFORE',
    }).expect(400);
    await post('media/upload-intents', citizen, {
      mimeType: 'image/png',
      sizeBytes: 11 * 1024 * 1024,
      kind: 'BEFORE',
    }).expect(400);
    await post('media/upload-intents', citizen, {
      mimeType: 'image/png',
      sizeBytes: image.length,
      kind: 'AFTER',
      issuePublicId: 'CQ-111111111111',
    }).expect(403);
    const uploaded = await upload(other);
    const body = {
      title: 'Foreign uploaded image',
      description: 'A public problem to report.',
      category: 'ROADS',
      location: { type: 'Point', coordinates: [10, 20] },
      addressText: 'Public landmark',
      mediaIds: [uploaded.id],
      consent: true,
    };
    await post(
      'issues',
      {
        headers: { ...citizen.headers, 'Idempotency-Key': crypto.randomUUID() },
      },
      body,
    ).expect(400);
    await post(
      'issues',
      {
        headers: { ...citizen.headers, 'Idempotency-Key': crypto.randomUUID() },
      },
      { ...body, status: 'CITIZEN_CONFIRMED' },
    ).expect(400);
  });
  it('retries storage write failures without rejecting valid evidence', async () => {
    const failing = vi.spyOn(civic.storage, 'put');
    // Raw upload succeeds; the clean derivative write temporarily fails.
    failing
      .mockImplementationOnce(localStorage(directory).put)
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    const media = await upload(citizen);
    expect(media.done.status).toBe(503);
    expect((await civic.models.Media.findById(media.id))?.status).toBe(
      'PENDING',
    );
    failing.mockRestore();
    await post(`media/${media.id}/complete`, citizen, {}).expect(200);
    expect((await civic.models.Media.findById(media.id))?.status).toBe('READY');
  });
  it('cleans stale orphan uploads while retaining attached evidence', async () => {
    const report = await create();
    const orphan = await upload(citizen);
    const old = new Date(Date.now() - 48 * 3600_000);
    await civic.models.Media.updateMany(
      {},
      { $set: { updatedAt: old } },
      { timestamps: false },
    );
    expect(await cleanupMedia(civic)).toMatchObject({
      candidates: 1,
      removed: 0,
      dryRun: true,
    });
    expect(await cleanupMedia(civic, true)).toMatchObject({
      candidates: 1,
      removed: 1,
    });
    expect(await civic.models.Media.findById(orphan.id)).toBeNull();
    await get(`media/${report.mediaId}/content`).expect(200);
  });
  it('lets a guest verify a repair using only its private tracking key', async () => {
    const report = await create(await guest());
    expect((await assign(report.publicId)).status).toBe(200);
    await transition(report.publicId, 'IN_PROGRESS');
    await transition(report.publicId, 'INSPECTED');
    await upload(staff, 'AFTER', report.publicId);
    await transition(report.publicId, 'FIXED_PENDING_CITIZEN');
    const detail = await get(`issues/${report.publicId}`);
    const body = {
      resolution: 'CONFIRMED',
      expectedVersion: detail.body.data.issue.version,
      rating: 4,
    };
    await post(
      `issues/${report.publicId}/verification`,
      { headers: {} },
      body,
    ).expect(404);
    await post(
      `issues/${report.publicId}/verification`,
      { headers: { 'X-Issue-Token': report.trackingToken! } },
      body,
    ).expect(200);
    expect(
      (await get(`issues/${report.publicId}`)).body.data.issue.status,
    ).toBe('CITIZEN_CONFIRMED');
  });
  it('enforces every authority status pair against the workflow contract', async () => {
    const report = await create();
    await assign(report.publicId);
    await transition(report.publicId, 'IN_PROGRESS');
    await upload(staff, 'AFTER', report.publicId);
    const permitted = new Set([
      'OPEN:TRIAGED',
      'TRIAGED:IN_PROGRESS',
      'IN_PROGRESS:INSPECTED',
      'INSPECTED:FIXED_PENDING_CITIZEN',
      'REOPENED:IN_PROGRESS',
    ]);
    for (const from of statuses)
      for (const to of statuses) {
        await civic.models.Issue.updateOne(
          { publicId: report.publicId },
          { $set: { status: from, version: 0, reopenedAt: null } },
        );
        const response = await post(
          `authority/issues/${report.publicId}/transitions`,
          staff,
          {
            toStatus: to,
            publicNote: 'Workflow matrix contract verification.',
            expectedVersion: 0,
          },
        );
        expect(response.status, `${from} -> ${to}`).toBe(
          permitted.has(`${from}:${to}`) ? 200 : 409,
        );
      }
  });
  it('applies catalog, age, jurisdiction and sort filters with bounded public responses', async () => {
    const report = await create();
    await assign(report.publicId);
    await civic.models.Issue.updateOne(
      { publicId: report.publicId },
      { $set: { submittedAt: new Date(Date.now() - 10 * 86400000) } },
    );
    const catalog = await get('catalog/wards?limit=1').expect(200);
    expect(catalog.body.data).toHaveLength(1);
    expect(catalog.body.data[0]).not.toHaveProperty('routingRevision');
    expect(
      (
        await get(
          `issues?wardId=${wardId}&departmentId=${departmentId}&minAgeDays=7&sort=oldest`,
        )
      ).body.meta.total,
    ).toBe(1);
    expect((await get('issues?minAgeDays=30')).body.meta.total).toBe(0);
    await get('issues?sort=unsafe').expect(400);
  });
  it('serializes assignment against concurrent scope changes without stranding a report', async () => {
    const report = await create();
    const target = await auth.createAuthority(
      {
        name: 'Routing race staff',
        email: `routing-${crypto.randomUUID()}@example.test`,
        password,
      },
      admin.user!,
    );
    await setScope(
      civic,
      target.id,
      { departmentId, wardIds: [wardId] },
      actorFor(admin.user!),
    );
    const differentWard = await civic.models.Ward.findOne({
      code: 'OTHER_WARD',
    });
    const [assignment, scope] = await Promise.all([
      post(`admin/issues/${report.publicId}/assignments`, admin, {
        departmentId,
        wardId,
        authorityUserId: target.id,
        reason: 'Concurrent routing invariant test.',
        expectedVersion: 0,
      }),
      patch(`admin/users/${target.id}/scope`, admin, {
        departmentId,
        wardIds: [differentWard!.id],
      }),
    ]);
    expect(
      [assignment.status, scope.status].filter((status) => status === 200),
    ).toHaveLength(1);
    const issue = await civic.models.Issue.findOne({
      publicId: report.publicId,
    });
    const user = await auth.models.User.findById(target.id);
    if (issue?.assignedAuthorityId)
      expect(user!.wardIds.map(String)).toContain(issue.wardId!.toString());
    else expect(assignment.status).toBe(400);
  });
});
