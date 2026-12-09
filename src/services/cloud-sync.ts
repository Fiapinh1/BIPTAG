import { db } from '../db/db';
import { supabase } from './supabase';
import {withCloudActivity} from './connection-state';
import { captureBackupQueue, confirmBackup } from './backup-queue';
import { decodeDocument, validateDocument } from './backup-data';
import type { AuditBackupData, BackupDocument, BackupJob, CloudBackup } from '../types/backup';

export async function requireBackupUser(expectedId?: string) {
  if (!supabase) throw new Error('Conecte sua conta para proteger os dados na nuvem.');
  const {data, error} = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session || (expectedId && data.session.user.id !== expectedId)) throw new Error('A conta mudou. Os dados continuam salvos neste aparelho.');
  return data.session.user.id;
}

export async function sendBackupJob(job: BackupJob) {
  await requireBackupUser(job.ownerId);
  return withCloudActivity(job.ownerId, 'upload', async () => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {timeout = setTimeout(() => reject(new Error('O envio demorou. O backup continua pendente para nova tentativa.')), 15000);});
    let response;
    try {
      response = await Promise.race([supabase!.rpc('biptag_store_backup', {p_snapshot: {
      id: job.snapshotId, source_id: job.sourceId, scope: job.scope, device_id: job.deviceId,
      device_name: job.deviceName, farm_name: job.farmName, record_count: job.recordCount,
      content_hash: job.contentHash, payload_hash: job.payloadHash, payload: job.payload,
      encoding: job.encoding, client_created_at: job.createdAt
      }}), deadline]);
    } finally {clearTimeout(timeout);}
    const {data, error} = response;
    if (error) throw new Error('Não foi possível confirmar o backup. O envio será tentado novamente.', {cause: error});
    await requireBackupUser(job.ownerId);
    const receipt = data as {id?: string; user_id?: string; content_hash?: string; payload_hash?: string; received_at?: string} | null;
    if (!receipt || receipt.id !== job.snapshotId || receipt.user_id !== job.ownerId || receipt.content_hash !== job.contentHash
      || receipt.payload_hash !== job.payloadHash || !receipt.received_at || !Number.isFinite(Date.parse(receipt.received_at))) {
      throw new Error('O servidor não confirmou esta versão do backup. Seus dados foram preservados.');
    }
    await confirmBackup(job, receipt.received_at);
  });
}

const operations = new Map<string, Promise<{sent: number}>>();
export async function syncAllAuditsToSupabase(expectedId?: string): Promise<{sent: number}> {
  const userId = await requireBackupUser(expectedId);
  const existing = operations.get(userId);
  if (existing) return existing;
  const running = (async () => {
    await captureBackupQueue(userId);
    const jobs = await db.backupJobs.where('ownerId').equals(userId).toArray();
    let sent = 0;
    for (const job of jobs) {await sendBackupJob(job); sent++;}
    return {sent};
  })().finally(() => {operations.delete(userId);});
  operations.set(userId, running);
  return running;
}

/** Listing is explicitly requested by the user; it never writes to IndexedDB. */
export async function listCloudBackups(offset = 0, history?: {sourceId: string; deviceId: string}): Promise<CloudBackup[]> {
  const userId = await requireBackupUser();
  return withCloudActivity(userId, 'download', async () => {
    let query = supabase!.from(history ? 'biptag_backups' : 'biptag_backup_catalog')
      .select('id,source_id,scope,farm_name,record_count,device_id,device_name,received_at,content_hash').eq('user_id', userId);
    if (history) query = query.eq('source_id', history.sourceId).eq('device_id', history.deviceId);
    const {data, error} = await query.order('received_at', {ascending: false}).order('id', {ascending: false}).range(offset, offset + 49);
    if (error) throw new Error('Não foi possível consultar os backups. Os dados deste aparelho não foram alterados.', {cause: error});
    await requireBackupUser(userId);
    return (data ?? []) as CloudBackup[];
  });
}

export async function readCloudBackup(id: string): Promise<BackupDocument> {
  const userId = await requireBackupUser();
  return withCloudActivity(userId, 'download', async () => {
    const {data, error} = await supabase!.from('biptag_backups').select('*').eq('id', id).eq('user_id', userId).single();
    if (error || !data) throw new Error('Não foi possível receber este backup. Tente novamente com conexão ativa.', {cause: error ?? undefined});
    await requireBackupUser(userId);
    const document = await decodeDocument(data);
    return document.scope === 'legacy' ? convertLegacyBackup(document.data) : document;
  });
}

/** Archived legacy rows are converted only when the user selects their version. */
export function convertLegacyBackup(raw: Record<string, unknown>): BackupDocument {
  const camel = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row)
    .filter(([key]) => key !== 'user_id' && key !== 'farm_id')
    .map(([key, value]) => [key.replace(/_([a-z])/g, (_all, letter: string) => letter.toUpperCase()), value]));
  const audit = camel(raw.audit as Record<string, unknown>);
  if (audit.status === 'active') audit.status = 'in_progress';
  const data = {audit} as unknown as AuditBackupData;
  for (const table of ['tagAssignments', 'effectiveTagAssignments', 'auditRecords', 'importIssues', 'knownIssues'] as const) {
    const value = raw[table];
    if (!Array.isArray(value)) throw new Error('Arquivo anterior incompleto.');
    (data[table] as unknown[]) = value.map(row => camel(row as Record<string, unknown>));
  }
  return validateDocument({format: 'biptag-backup', version: 1, scope: 'audit', data});
}
