import { db, newId } from '../db/db';
import type { AuditBackupData, BackupDocument, WorkspaceBackupData } from '../types/backup';
import { registrationFarmKey } from './tag-registration';
import { rebuildEffectiveState } from './audit-engine';
import {isRegistrationRoster} from './registration-roster';

export const sourceTables = () => [db.audits, db.tagAssignments, db.effectiveTagAssignments, db.auditRecords,
  db.importIssues, db.knownIssues, db.registrationFarms, db.registeredTags, db.animalWatches];

export async function captureAudit(auditId: string): Promise<BackupDocument | null> {
  return db.transaction('r', sourceTables(), async () => {
    const audit = await db.audits.get(auditId);
    if (!audit) return null;
    const [tagAssignments, effectiveTagAssignments, auditRecords, importIssues, knownIssues] = await Promise.all([
      db.tagAssignments.where('auditId').equals(auditId).sortBy('id'),
      db.effectiveTagAssignments.where('auditId').equals(auditId).sortBy('id'),
      db.auditRecords.where('auditId').equals(auditId).sortBy('id'),
      db.importIssues.where('auditId').equals(auditId).sortBy('id'),
      db.knownIssues.where('auditId').equals(auditId).sortBy('id')
    ]);
    return { format: 'biptag-backup', version: 1, scope: 'audit', data: {audit, tagAssignments, effectiveTagAssignments, auditRecords, importIssues, knownIssues} };
  });
}

export async function captureWorkspace(): Promise<BackupDocument> {
  return db.transaction('r', sourceTables(), async () => ({format: 'biptag-backup', version: 1, scope: 'workspace', data: {
    registrationFarms: await db.registrationFarms.orderBy('id').toArray(),
    registeredTags: await db.registeredTags.orderBy('id').toArray(),
    animalWatches: await db.animalWatches.orderBy('id').toArray()
  }}));
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().filter(key => item[key] !== undefined).map(key => [key, item[key]])) : item);
}
export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
export const documentHash = (document: BackupDocument) => sha256(new TextEncoder().encode(canonicalJson(document)));

export async function encodeDocument(document: BackupDocument) {
  const raw = new TextEncoder().encode(canonicalJson(document));
  const encoding = typeof CompressionStream === 'function' ? 'gzip' as const : 'json' as const;
  const bytes = encoding === 'gzip'
    ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) : raw;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return {payload: btoa(binary), encoding, payloadHash: await sha256(bytes), contentHash: await sha256(raw)};
}

export async function decodeDocument(row: {payload: string; encoding: string; payload_hash: string; content_hash: string}) {
  const bytes = Uint8Array.from(atob(row.payload), char => char.charCodeAt(0));
  if (await sha256(bytes) !== row.payload_hash) throw new Error('Backup incompleto ou danificado. Os dados locais foram preservados.');
  if (!['gzip', 'json'].includes(row.encoding)) throw new Error('Formato de backup não reconhecido.');
  const raw = row.encoding === 'gzip'
    ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : bytes;
  if (await sha256(raw) !== row.content_hash) throw new Error('A integridade deste backup não foi confirmada.');
  return validateDocument(JSON.parse(new TextDecoder().decode(raw)));
}

function rows(value: unknown): value is { id: string }[] {
  return Array.isArray(value) && value.every(row => row && typeof row.id === 'string' && row.id.length > 0)
    && new Set(value.map(row => row.id)).size === value.length;
}
export function validateDocument(input: unknown): BackupDocument {
  if (!input || typeof input !== 'object') throw new Error('Arquivo de backup inválido.');
  const doc = input as BackupDocument;
  if (doc.format !== 'biptag-backup' || doc.version !== 1 || !doc.data) throw new Error('Versão de backup não reconhecida.');
  if (doc.scope === 'audit') {
    const d = doc.data;
    if (!d.audit || typeof d.audit.id !== 'string' || typeof d.audit.farmName !== 'string') throw new Error('Auditoria incompleta no backup.');
    const tables = [d.tagAssignments, d.effectiveTagAssignments, d.auditRecords, d.importIssues, d.knownIssues];
    if (!tables.every(table => rows(table) && table.every(row => row.auditId === d.audit.id))) throw new Error('Registros incompletos ou de outra auditoria.');
    const ids = new Set(d.auditRecords.map(row => row.id));
    const assignmentIds = new Set(d.tagAssignments.map(row => row.id));
    if (d.effectiveTagAssignments.some(row => (row.currentRecordId && !ids.has(row.currentRecordId)) || (row.sourceAssignmentId && !assignmentIds.has(row.sourceAssignmentId)))) throw new Error('O backup está sem parte do histórico.');
    if (new Set(d.tagAssignments.map(row => row.tagNumber)).size !== d.tagAssignments.length) throw new Error('Base duplicada no backup.');
  } else if (doc.scope === 'workspace') {
    const d = doc.data;
    if (![d.registrationFarms, d.registeredTags, d.animalWatches].every(rows)) throw new Error('Cadastros incompletos no backup.');
    if (d.animalWatches.some(row => row.purpose !== undefined && row.purpose !== 'locate' && row.purpose !== 'no_collar')) throw new Error('Finalidade da marcação inválida no backup.');
    const farms = new Set(d.registrationFarms.map(row => row.id));
    if (d.registrationFarms.some(row => row.animalRoster !== undefined && !isRegistrationRoster(row.animalRoster))) throw new Error('Lista de animais incompleta ou inválida no backup.');
    if (d.registeredTags.some(row => !farms.has(row.farmId))) throw new Error('Fazenda ausente no backup.');
  } else if (doc.scope !== 'legacy') throw new Error('Tipo de backup não reconhecido.');
  return doc;
}

/** Restoration always inserts independent IDs; it never overwrites existing field work. */
export async function restoreDocument(input: BackupDocument): Promise<string | null> {
  const doc = validateDocument(input);
  if (doc.scope === 'legacy') throw new Error('Converta o arquivo anterior antes de restaurar.');
  return db.transaction('rw', sourceTables(), async () => {
    if (doc.scope === 'audit') {
      const d: AuditBackupData = doc.data;
      const ids = new Map<string, string>();
      const remap = (id: string | null) => id ? (ids.get(id) ?? (ids.set(id, newId('recovered')), ids.get(id)!)) : null;
      const auditId = remap(d.audit.id)!;
      const fields = new Set(['id', 'auditId', 'sourceAssignmentId', 'currentRecordId', 'relatedRecordId', 'supersedesRecordId', 'pairId']);
      const copy = <T,>(row: T): T => Object.fromEntries(Object.entries(row as object).map(([key, value]) => [key, fields.has(key) && typeof value === 'string' ? remap(value) : value])) as T;
      await db.audits.add({...copy(d.audit), recovery: {sourceId: d.audit.id, restoredAt: new Date().toISOString()}});
      await db.tagAssignments.bulkAdd(d.tagAssignments.map(copy));
      await db.effectiveTagAssignments.bulkAdd(d.effectiveTagAssignments.map(copy));
      await db.auditRecords.bulkAdd(d.auditRecords.map(copy));
      await db.importIssues.bulkAdd(d.importIssues.map(copy));
      await db.knownIssues.bulkAdd(d.knownIssues.map(copy));
      // Evidence and its derived interpretation can be captured between two save
      // transactions. Rebuild only the new copy, using the existing audit rules.
      await rebuildEffectiveState(auditId);
      return auditId;
    }
    const d: WorkspaceBackupData = doc.data;
    for (const farm of d.registrationFarms) {
      const id = newId('farm');
      let name = `${farm.name} (recuperado)`;
      let suffix = 2;
      while (await db.registrationFarms.where('nameKey').equals(registrationFarmKey(name)).count()
        || await db.animalWatches.where('farmKey').equals(registrationFarmKey(name)).count()) name = `${farm.name} (recuperado ${suffix++})`;
      const nameKey = registrationFarmKey(name);
      await db.registrationFarms.add({...farm, id, name, nameKey});
      await db.registeredTags.bulkAdd(d.registeredTags.filter(tag => tag.farmId === farm.id).map(tag => ({...tag, id: newId('registered'), farmId: id})));
      // Registration copies get an independent name. Carry their ear marks to
      // that name as well, so a restored no-collar restriction stays effective.
      await db.animalWatches.bulkAdd(d.animalWatches.filter(watch => watch.farmKey === farm.nameKey)
        .map(watch => ({...watch, id: newId('watch'), farmKey: nameKey, farmName: name})));
    }
    for (const watch of d.animalWatches) {
      if (!await db.animalWatches.where('[farmKey+animal]').equals([watch.farmKey, watch.animal]).count()) await db.animalWatches.add({...watch, id: newId('watch')});
    }
    return null;
  });
}

export async function moveAuditToTrash(auditId: string) {
  // Copy and removal share one transaction, including an audit created while offline.
  await db.transaction('rw', [...sourceTables(), db.auditTrash], async () => {
    const document = await captureAudit(auditId);
    if (!document || document.scope !== 'audit') throw new Error('Auditoria não encontrada.');
    await db.auditTrash.add({id: newId('trash'), deletedAt: new Date().toISOString(), farmName: document.data.audit.farmName, document});
    for (const table of [db.tagAssignments, db.effectiveTagAssignments, db.auditRecords, db.importIssues, db.knownIssues]) await table.where('auditId').equals(auditId).delete();
    await db.audits.delete(auditId);
  });
}
