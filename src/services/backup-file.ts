import { db } from '../db/db';
import type { BackupDocument } from '../types/backup';
import { captureAudit, captureWorkspace, documentHash, restoreDocument, sourceTables, validateDocument } from './backup-data';

export async function exportDeviceBackup() {
  const documents = await db.transaction('r', [...sourceTables(), db.auditTrash], async () => {
    const documents: BackupDocument[] = [];
    for (const audit of await db.audits.toArray()) {
      const doc = await captureAudit(audit.id);
      if (doc) documents.push(doc);
    }
    documents.push(await captureWorkspace());
    for (const item of await db.auditTrash.toArray()) documents.push(item.document);
    return documents;
  });
  const entries = await Promise.all(documents.map(async document => ({document, hash: await documentHash(document)})));
  return JSON.stringify({format: 'biptag-device-backup', version: 1, createdAt: new Date().toISOString(), entries});
}

export async function importDeviceBackup(text: string) {
  const file = JSON.parse(text) as {format?: string; version?: number; entries?: {document: BackupDocument; hash: string}[]};
  if (file.format !== 'biptag-device-backup' || file.version !== 1 || !Array.isArray(file.entries)) throw new Error('Escolha um arquivo de backup completo do BIPTAG (.json).');
  for (const entry of file.entries) {
    validateDocument(entry.document);
    if (entry.document.scope === 'legacy' || await documentHash(entry.document) !== entry.hash) throw new Error('Arquivo incompleto ou alterado. Nada foi restaurado.');
  }
  return db.transaction('rw', sourceTables(), async () => {
    let count = 0;
    for (const entry of file.entries!) {await restoreDocument(entry.document); count++;}
    return count;
  });
}
