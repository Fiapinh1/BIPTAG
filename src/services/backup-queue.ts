import { db } from '../db/db';
import type { BackupDocument, BackupJob } from '../types/backup';
import { captureAudit, captureWorkspace, documentHash, encodeDocument } from './backup-data';

let fallbackDeviceId: string | undefined;
export function deviceIdentity() {
  let id = '';
  try { id = localStorage.getItem('biptag-backup-device') ?? ''; } catch { /* Private storage can deny localStorage. */ }
  if (!id) {
    id = fallbackDeviceId ??= crypto.randomUUID();
    try { localStorage.setItem('biptag-backup-device', id); } catch { /* Backups remain isolated by their immutable UUIDs. */ }
  }
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const type = /Android/i.test(ua) ? 'Celular Android' : /iPhone|iPad/i.test(ua) ? 'iPhone / iPad' : 'Computador';
  return {id, name: `${type} · ${id.slice(0, 4).toUpperCase()}`};
}

export async function queueDocument(document: BackupDocument, ownerId: string): Promise<boolean> {
  if (document.scope === 'legacy') throw new Error('Use uma cópia recuperada para proteger o arquivo anterior.');
  const sourceId = document.scope === 'audit' ? document.data.audit.id : 'workspace';
  const key = `${document.scope}:${sourceId}`;
  const contentHash = await documentHash(document);
  const previous = await db.backupStates.get(key);
  if (previous && previous.ownerId !== ownerId) return false;
  const queued = await db.backupJobs.get(key);
  if (queued?.contentHash === contentHash || (previous?.confirmedHash === contentHash && !queued)) return false;
  const encoded = await encodeDocument(document);
  const device = deviceIdentity();
  return db.transaction('rw', db.backupStates, db.backupJobs, async () => {
    const state = await db.backupStates.get(key);
    if (state && state.ownerId !== ownerId) return false;
    const pending = await db.backupJobs.get(key);
    if (state?.confirmedHash === contentHash && !pending) return false;
    if (pending?.contentHash === contentHash) return false;
    await db.backupStates.put(state ?? {key, ownerId});
    const job: BackupJob = {key, ownerId, sourceId, scope: document.scope,
      ...encoded, snapshotId: crypto.randomUUID(), createdAt: new Date().toISOString(), deviceId: device.id, deviceName: device.name,
      farmName: document.scope === 'audit' ? document.data.audit.farmName : 'Cadastros e animais procurados',
      recordCount: document.scope === 'audit' ? document.data.auditRecords.length : document.data.registeredTags.length + document.data.animalWatches.length};
    await db.backupJobs.put(job);
    return true;
  });
}

export async function captureBackupQueue(ownerId: string) {
  const audits = await db.audits.toArray();
  for (const audit of audits) {
    const document = await captureAudit(audit.id);
    if (document) await queueDocument(document, ownerId);
  }
  // A removed/offline audit remains recoverable and can still receive its final backup.
  const active = new Set(audits.map(a => a.id));
  const trash = await db.auditTrash.orderBy('deletedAt').reverse().toArray();
  const seen = new Set<string>();
  for (const item of trash) {
    if (item.document.scope !== 'audit') continue;
    const id = item.document.data.audit.id;
    if (active.has(id) || seen.has(id)) continue;
    seen.add(id);
    await queueDocument(item.document, ownerId);
  }
  const workspace = await captureWorkspace();
  if (workspace.scope === 'workspace' && (workspace.data.registrationFarms.length || workspace.data.animalWatches.length || await db.backupStates.get('workspace:workspace'))) await queueDocument(workspace, ownerId);
}

export async function confirmBackup(job: BackupJob, receivedAt: string) {
  return db.transaction('rw', db.backupStates, db.backupJobs, async () => {
    const state = await db.backupStates.get(job.key);
    if (!state || state.ownerId !== job.ownerId) throw new Error('A conta deste backup mudou.');
    if (!state.confirmedAt || Date.parse(receivedAt) >= Date.parse(state.confirmedAt)) {
      await db.backupStates.put({...state, confirmedHash: job.contentHash, confirmedAt: receivedAt, confirmedSnapshotId: job.snapshotId});
    }
    // A save/correction made while the request was in flight must stay in the queue.
    if ((await db.backupJobs.get(job.key))?.snapshotId === job.snapshotId) await db.backupJobs.delete(job.key);
  });
}
