import fs from 'node:fs/promises';
import path from 'node:path';

const DB_PATH = path.resolve('data/kajabi-sync-store.json');

const initialState = {
  webhookIds: {},
  jobs: {},
  grants: {}
};

async function ensureDb() {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  try {
    await fs.access(DB_PATH);
  } catch {
    await fs.writeFile(DB_PATH, JSON.stringify(initialState, null, 2));
  }
}

async function readDb() {
  await ensureDb();
  const raw = await fs.readFile(DB_PATH, 'utf8');
  return JSON.parse(raw || JSON.stringify(initialState));
}

async function writeDb(data) {
  await ensureDb();
  await fs.writeFile(DB_PATH, JSON.stringify(data, null, 2));
}

export async function hasWebhookBeenSeen(webhookId) {
  if (!webhookId) return false;
  const db = await readDb();
  return Boolean(db.webhookIds[webhookId]);
}

export async function markWebhookSeen(webhookId, meta = {}) {
  if (!webhookId) return;
  const db = await readDb();
  db.webhookIds[webhookId] = {
    ...meta,
    receivedAt: new Date().toISOString()
  };
  await writeDb(db);
}

export async function hasSuccessfulGrant(grantKey) {
  const db = await readDb();
  return db.grants[grantKey]?.status === 'success';
}

export async function enqueueGrantJob(job) {
  const db = await readDb();

  if (db.grants[job.grantKey]?.status === 'success') {
    return { queued: false, reason: 'already_granted' };
  }

  if (db.jobs[job.grantKey]?.status === 'pending' || db.jobs[job.grantKey]?.status === 'processing') {
    return { queued: false, reason: 'already_queued' };
  }

  db.jobs[job.grantKey] = {
    ...job,
    status: 'pending',
    attempts: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await writeDb(db);
  return { queued: true };
}

export async function getPendingJobs(limit = 10) {
  const db = await readDb();
  return Object.values(db.jobs)
    .filter((job) => job.status === 'pending' || (job.status === 'failed' && job.attempts < 5))
    .slice(0, limit);
}

export async function markJobProcessing(grantKey) {
  const db = await readDb();
  if (!db.jobs[grantKey]) return;
  db.jobs[grantKey].status = 'processing';
  db.jobs[grantKey].attempts = Number(db.jobs[grantKey].attempts || 0) + 1;
  db.jobs[grantKey].updatedAt = new Date().toISOString();
  await writeDb(db);
}

export async function markJobSuccess(grantKey, result) {
  const db = await readDb();
  const job = db.jobs[grantKey];
  if (!job) return;

  db.jobs[grantKey] = {
    ...job,
    status: 'success',
    kajabiResult: result,
    updatedAt: new Date().toISOString()
  };

  db.grants[grantKey] = {
    status: 'success',
    orderId: job.orderId,
    lineItemId: job.lineItemId,
    offerId: job.offerId,
    customerEmail: job.customerEmail,
    completedAt: new Date().toISOString()
  };

  await writeDb(db);
}

export async function markJobFailed(grantKey, error) {
  const db = await readDb();
  const job = db.jobs[grantKey];
  if (!job) return;

  db.jobs[grantKey] = {
    ...job,
    status: 'failed',
    lastError: error instanceof Error ? error.message : String(error),
    updatedAt: new Date().toISOString()
  };

  await writeDb(db);
}
