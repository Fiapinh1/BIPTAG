import 'fake-indexeddb/auto';
import {webcrypto} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {db} from '../src/db/db';
import type {Audit, AuditRecord, TagAssignment} from '../src/types/domain';
import {captureAudit, captureWorkspace, decodeDocument, documentHash, encodeDocument, moveAuditToTrash, restoreDocument} from '../src/services/backup-data';
import {captureBackupQueue, confirmBackup, queueDocument} from '../src/services/backup-queue';
import {exportDeviceBackup, importDeviceBackup} from '../src/services/backup-file';
import {listCloudBackups, readCloudBackup, sendBackupJob, syncAllAuditsToSupabase} from '../src/services/cloud-sync';

const remote = vi.hoisted(() => ({userId: 'owner-a', rpc: vi.fn(), from: vi.fn()}));
vi.mock('../src/services/supabase', () => ({supabase: {auth: {getSession: async () => ({data: {session: {user: {id: remote.userId}}}, error: null})}, rpc: remote.rpc, from: remote.from}}));
const now = '2026-12-09T13:00:00.000Z';
const audit: Audit = {id: 'field-audit', farmName: 'Coroada', sourceFileName: 'Tags.xlsx', status: 'in_progress', createdAt: now, updatedAt: now, startedAt: now, lastActivityAt: now, totalTags: 1, linkedTags: 1, issueCount: 0};
const assignment: TagAssignment = {id: 'base-1', auditId: audit.id, tagNumber: '984000009159339', expectedAnimal: '1415', functionName: null, typeName: null, connectedSince: null, lastDetectedAt: null, lastDetectedFarm: null};
function record(id = 'reading-1', animal = '1415'): AuditRecord {return {id, auditId: audit.id, tagNumber: assignment.tagNumber, sequence: 1, expectedAnimal: '1415', observedAnimal: animal, effectiveAnimal: animal, status: 'correct', fieldDecision: 'confirmed_match', reviewStatus: 'not_required', note: null, scannedAt: now, createdAt: now, updatedAt: now, syncedAt: null, syncStatus: 'pending', source: 'nfc', isCurrent: true, supersedesRecordId: null, pairId: null, relatedRecordId: null};}
async function seed() {await db.audits.add(audit); await db.tagAssignments.add(assignment); await db.auditRecords.add(record());}
function receipt(snapshot: Record<string, unknown>) {return {data: {id: snapshot.id, user_id: remote.userId, content_hash: snapshot.content_hash, payload_hash: snapshot.payload_hash, received_at: '2026-12-09T13:01:00.000Z'}, error: null};}
beforeEach(async () => {
  vi.stubGlobal('crypto', webcrypto);
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value)});
  await db.open(); for (const table of db.tables) await table.clear();
  remote.userId = 'owner-a'; remote.rpc.mockReset(); remote.from.mockReset();
  remote.rpc.mockImplementation(async (_name, {p_snapshot}) => receipt(p_snapshot));
});
afterEach(() => {vi.unstubAllGlobals();});

describe('protected backups and independent restoration', () => {
  it('roundtrips all 1201 records without the REST row limit', async () => {
    await seed();
    await db.auditRecords.bulkAdd(Array.from({length: 1200}, (_,i) => record(`history-${i}`)));
    const doc = (await captureAudit(audit.id))!;
    const encoded = await encodeDocument(doc);
    const decoded = await decodeDocument({payload: encoded.payload, encoding: encoded.encoding, payload_hash: encoded.payloadHash, content_hash: encoded.contentHash});
    expect(decoded).toEqual(doc);
    expect(decoded.scope === 'audit' && decoded.data.auditRecords).toHaveLength(1201);
  });
  it('rejects a corrupted or truncated backup before changing the local database', async () => {
    await seed(); const encoded = await encodeDocument((await captureAudit(audit.id))!);
    await expect(decodeDocument({payload: encoded.payload.slice(4), encoding: encoded.encoding, payload_hash: encoded.payloadHash, content_hash: encoded.contentHash})).rejects.toThrow();
    expect(await db.auditRecords.toArray()).toEqual([record()]);
  });
  it('keeps the durable outbox when offline or the server fails, including after reopening', async () => {
    await seed(); await captureBackupQueue(remote.userId);
    const job = (await db.backupJobs.toArray())[0];
    remote.rpc.mockResolvedValue({data: null, error: {message: 'offline'}});
    await expect(syncAllAuditsToSupabase()).rejects.toThrow();
    db.close(); await db.open(); await captureBackupQueue(remote.userId);
    expect((await db.backupJobs.get(job.key))?.snapshotId).toBe(job.snapshotId);
    expect((await db.backupStates.get(job.key))?.confirmedAt).toBeUndefined();
    expect(await db.auditRecords.count()).toBe(1);
  });
  it('accepts only the matching server receipt and never marks all readings as uploaded', async () => {
    await seed(); await captureBackupQueue(remote.userId); const job = (await db.backupJobs.toArray())[0];
    remote.rpc.mockResolvedValue({data: {...receipt({}).data, id: 'wrong-id'}, error: null});
    await expect(sendBackupJob(job)).rejects.toThrow('não confirmou');
    expect(await db.backupJobs.count()).toBe(1);
    remote.rpc.mockImplementation(async (_name, {p_snapshot}) => receipt(p_snapshot));
    await sendBackupJob(job);
    expect(await db.backupJobs.count()).toBe(0);
    expect((await db.backupStates.get(job.key))?.confirmedHash).toBe(job.contentHash);
    expect((await db.auditRecords.get('reading-1'))?.syncStatus).toBe('pending');
  });
  it('preserves a save made while an older version is in flight', async () => {
    await seed(); await captureBackupQueue(remote.userId); const old = (await db.backupJobs.toArray())[0];
    let complete!: () => void;
    remote.rpc.mockImplementation((_name, {p_snapshot}) => new Promise(resolve => {complete = () => resolve(receipt(p_snapshot));}));
    const sending = sendBackupJob(old); await vi.waitFor(() => expect(complete).toBeTypeOf('function'));
    await db.auditRecords.add(record('reading-2','1600'));
    await captureBackupQueue(remote.userId); const next = (await db.backupJobs.toArray())[0];
    expect(next.snapshotId).not.toBe(old.snapshotId);
    complete(); await sending;
    expect((await db.backupJobs.get(next.key))?.snapshotId).toBe(next.snapshotId);
    expect((await db.backupStates.get(next.key))?.confirmedHash).toBe(old.contentHash);
    expect(await db.auditRecords.count()).toBe(2);
  });
  it('queues a return to the confirmed version instead of accidentally uploading an obsolete pending edit', async () => {
    await seed(); const original = (await captureAudit(audit.id))!;
    await queueDocument(original,remote.userId); const first = (await db.backupJobs.toArray())[0]; await confirmBackup(first,now);
    await db.auditRecords.update('reading-1',{note:'changed'}); await captureBackupQueue(remote.userId);
    await db.auditRecords.update('reading-1',{note:null}); await captureBackupQueue(remote.userId);
    expect((await db.backupJobs.toArray())[0].contentHash).toBe(await documentHash(original));
  });
  it('binds pending and confirmed backups to their account and stops an upload acknowledgement after account change', async () => {
    await seed(); await captureBackupQueue(remote.userId); const job = (await db.backupJobs.toArray())[0];
    remote.userId='owner-b'; await captureBackupQueue(remote.userId);
    expect((await db.backupJobs.toArray())[0].ownerId).toBe('owner-a');
    await expect(sendBackupJob(job)).rejects.toThrow('conta mudou');
    expect(remote.rpc).not.toHaveBeenCalled();
    remote.userId='owner-a'; remote.rpc.mockImplementation(async (_name,{p_snapshot})=> {const answer=receipt(p_snapshot);remote.userId='owner-b';return answer;});
    await expect(sendBackupJob(job)).rejects.toThrow('conta mudou');
    expect(await db.backupJobs.count()).toBe(1);
  });
  it('makes retries idempotent, with an unchanged snapshot ID and no legacy upsert', async () => {
    await seed(); await captureBackupQueue(remote.userId); const job = (await db.backupJobs.toArray())[0];
    remote.rpc.mockResolvedValueOnce({data:null,error:{message:'lost response'}});
    await expect(sendBackupJob(job)).rejects.toThrow(); await sendBackupJob(job);
    expect(remote.rpc.mock.calls.map(call=>call[1].p_snapshot.id)).toEqual([job.snapshotId,job.snapshotId]);
    expect(remote.from).not.toHaveBeenCalled();
  });
  it('never removes or replaces local audits when the account catalog is empty', async () => {
    await seed();
    const query = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),range:vi.fn().mockResolvedValue({data:[],error:null})};
    remote.from.mockReturnValue(query); expect(await listCloudBackups()).toEqual([]);
    expect(await db.audits.get(audit.id)).toEqual(audit); expect(await db.auditRecords.count()).toBe(1);
  });
  it('downloads a selected backup without applying it until explicitly restored', async () => {
    await seed(); const original=(await captureAudit(audit.id))!; const encoded=await encodeDocument(original);
    const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({error:null,data:{payload:encoded.payload,encoding:encoded.encoding,content_hash:encoded.contentHash,payload_hash:encoded.payloadHash}})};
    remote.from.mockReturnValue(query); expect(await readCloudBackup('snapshot')).toEqual(original);
    expect(await db.audits.count()).toBe(1);
  });
  it('restores an older/other-device copy with new IDs and references, preserving all existing data and the farm name', async () => {
    await seed();
    await db.effectiveTagAssignments.add({id:'effective-1',auditId:audit.id,tagNumber:assignment.tagNumber,originalAnimal:'1415',effectiveAnimal:'1415',status:'confirmed',sourceAssignmentId:assignment.id,currentRecordId:'reading-1',relatedRecordId:null,updatedAt:now,syncedAt:null,syncStatus:'pending'});
    const doc=(await captureAudit(audit.id))!;
    await db.auditRecords.update('reading-1',{observedAnimal:'9999'});
    const recoveredId=await restoreDocument(doc);
    expect(recoveredId).not.toBe(audit.id); expect(await db.audits.count()).toBe(2);
    expect((await db.auditRecords.get('reading-1'))?.observedAnimal).toBe('9999');
    const recovered=(await db.auditRecords.where('auditId').equals(recoveredId!).toArray())[0];
    const effective=(await db.effectiveTagAssignments.where('auditId').equals(recoveredId!).toArray())[0];
    expect(recovered.observedAnimal).toBe('1415');expect(effective.currentRecordId).toBe(recovered.id);
    expect(effective.sourceAssignmentId).not.toBe(assignment.id);
    expect((await db.audits.get(recoveredId!))?.farmName).toBe(audit.farmName);
  });
  it('moves an offline audit atomically to trash without any remote delete, and still backs up its final version', async () => {
    await seed(); await moveAuditToTrash(audit.id);
    expect(await db.audits.count()).toBe(0);expect(await db.auditRecords.count()).toBe(0);
    const trash=(await db.auditTrash.toArray())[0];expect(trash.document.scope==='audit'&&trash.document.data.auditRecords).toHaveLength(1);
    expect(remote.from).not.toHaveBeenCalled(); await captureBackupQueue(remote.userId);
    expect(await db.backupJobs.count()).toBe(1);await restoreDocument(trash.document);
    expect(await db.audits.count()).toBe(1);expect(await db.auditTrash.count()).toBe(1);
  });
  it('rolls back the entire removal when the trash copy cannot be written', async () => {
    await seed();const spy=vi.spyOn(db.auditTrash,'add').mockRejectedValueOnce(new Error('quota exceeded'));
    await expect(moveAuditToTrash(audit.id)).rejects.toThrow();spy.mockRestore();
    expect(await db.audits.count()).toBe(1);expect(await db.auditRecords.count()).toBe(1);
  });
  it('backs up and restores registrations and stars without overwriting an existing farm or watch', async () => {
    await db.registrationFarms.add({id:'farm-1',name:'Coroada',nameKey:'coroada',createdAt:now,updatedAt:now});
    await db.registeredTags.add({id:'tag-1',farmId:'farm-1',tagNumber:assignment.tagNumber,animal:'1415',source:'nfc',createdAt:now,updatedAt:now,corrections:[]});
    await db.animalWatches.add({id:'watch-1',farmKey:'coroada',farmName:'Coroada',animal:'1415',note:'medication',status:'looking',createdAt:now,updatedAt:now,foundAt:null});
    const workspace=await captureWorkspace();await captureBackupQueue(remote.userId);
    expect((await db.backupJobs.toArray())[0].scope).toBe('workspace');await restoreDocument(workspace);
    expect(await db.registrationFarms.count()).toBe(2);expect(await db.registeredTags.count()).toBe(2);expect(await db.animalWatches.count()).toBe(2);
    expect((await db.registrationFarms.get('farm-1'))?.name).toBe('Coroada');
    const restored=(await db.registrationFarms.toArray()).find(farm=>farm.id!=='farm-1')!;
    expect((await db.animalWatches.get('watch-1'))?.farmKey).toBe('coroada');
    const copied=await db.animalWatches.where('[farmKey+animal]').equals([restored.nameKey,'1415']).first();
    expect(copied?.note).toBe('medication');expect(copied?.id).not.toBe('watch-1');
  });
  it('exports a complete offline recovery file and rejects damage before restoring any entries', async () => {
    await seed(); const text=await exportDeviceBackup();const damaged=JSON.parse(text);damaged.entries[0].document.data.audit.farmName='altered';
    await expect(importDeviceBackup(JSON.stringify(damaged))).rejects.toThrow('incompleto');expect(await db.audits.count()).toBe(1);
    await importDeviceBackup(text);expect(await db.audits.count()).toBe(2);
  });
  it('also protects removal of the last star or registration as a new empty workspace version', async () => {
    await db.animalWatches.add({id:'watch',farmKey:'coroada',farmName:'Coroada',animal:'1415',note:null,status:'looking',createdAt:now,updatedAt:now,foundAt:null});
    await captureBackupQueue(remote.userId);const old=(await db.backupJobs.toArray())[0];await confirmBackup(old,now);
    await db.animalWatches.clear();await captureBackupQueue(remote.userId);
    const next=(await db.backupJobs.toArray())[0];expect(next.recordCount).toBe(0);expect(next.contentHash).not.toBe(old.contentHash);
  });
  it('keeps the job pending when the connection never returns a receipt',async()=>{
    await seed();await captureBackupQueue(remote.userId);const job=(await db.backupJobs.toArray())[0];
    remote.rpc.mockImplementation(()=>new Promise(()=>{}));
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    try {const result=expect(sendBackupJob(job)).rejects.toThrow('demorou');await vi.advanceTimersByTimeAsync(15001);await result;}
    finally {vi.useRealTimers();}
    expect(await db.backupJobs.count()).toBe(1);expect((await db.backupStates.get(job.key))?.confirmedAt).toBeUndefined();
  });
  it('does not regress a newer receipt when another tab receives an older response late',async()=>{
    await seed();await captureBackupQueue(remote.userId);const old=(await db.backupJobs.toArray())[0];
    await db.auditRecords.update('reading-1',{note:'newer'});await captureBackupQueue(remote.userId);const newer=(await db.backupJobs.toArray())[0];
    await confirmBackup(newer,'2026-12-09T13:02:00Z');await confirmBackup(old,'2026-12-09T13:01:00Z');
    expect((await db.backupStates.get(old.key))?.confirmedHash).toBe(newer.contentHash);
    expect((await db.backupStates.get(old.key))?.confirmedSnapshotId).toBe(newer.snapshotId);
  });
  it('rolls back earlier recovered audits if a later file entry fails a registration constraint',async()=>{
    await seed();const original=(await captureAudit(audit.id))!;
    const workspace={format:'biptag-backup' as const,version:1 as const,scope:'workspace' as const,data:{registrationFarms:[{id:'farm',name:'Farm',nameKey:'farm',createdAt:now,updatedAt:now}],animalWatches:[],registeredTags:[1,2].map(i=>({id:'registration-'+i,farmId:'farm',tagNumber:'98400000000000'+i,animal:'1415',source:'manual' as const,createdAt:now,updatedAt:now,corrections:[]}))}};
    const entries=await Promise.all([original,workspace].map(async document=>({document,hash:await documentHash(document)})));
    await expect(importDeviceBackup(JSON.stringify({format:'biptag-device-backup',version:1,entries}))).rejects.toThrow();
    expect(await db.audits.count()).toBe(1);expect(await db.registrationFarms.count()).toBe(0);expect(await db.registeredTags.count()).toBe(0);
  });
  it('rebuilds only the recovered copy when a snapshot falls between evidence save and interpretation update',async()=>{
    await seed();
    await db.effectiveTagAssignments.add({id:'effective',auditId:audit.id,tagNumber:assignment.tagNumber,originalAnimal:'1415',effectiveAnimal:'1415',status:'confirmed',sourceAssignmentId:assignment.id,currentRecordId:'reading-1',relatedRecordId:null,updatedAt:now,syncedAt:null,syncStatus:'pending'});
    await db.auditRecords.update('reading-1',{isCurrent:false});
    await db.auditRecords.add({...record('reading-2','1600'),sequence:2,status:'divergence',fieldDecision:'confirmed_physical_animal',supersedesRecordId:'reading-1'});
    const id=await restoreDocument((await captureAudit(audit.id))!);
    const current=(await db.effectiveTagAssignments.where('auditId').equals(id!).toArray())[0];
    expect(current.effectiveAnimal).toBe('1600');
    expect((await db.auditRecords.get(current.currentRecordId!))?.observedAnimal).toBe('1600');
    expect((await db.effectiveTagAssignments.get('effective'))?.effectiveAnimal).toBe('1415');
  });
});
