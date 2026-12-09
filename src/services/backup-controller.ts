import Dexie, {type ObservabilitySet} from 'dexie';
import { db } from '../db/db';
import { captureBackupQueue } from './backup-queue';
import { syncAllAuditsToSupabase } from './cloud-sync';

export type BackupStatus = {phase: 'local' | 'pending' | 'sending' | 'confirmed' | 'error'; message?: string; confirmedAt?: string};
let status: BackupStatus = {phase: 'local'};
const listeners = new Set<() => void>();
const publish = (next: BackupStatus) => {status = next; listeners.forEach(listener => listener());};
export const getBackupStatus = () => status;
export const subscribeBackupStatus = (fn: () => void) => {listeners.add(fn); return () => {listeners.delete(fn);};};
let request: (() => void) | undefined;
export const requestDeviceBackup = () => request?.();

export function startDeviceBackups(userId: string) {
  let stopped = false;
  let busy = false;
  let dirty = 0;
  let lastStarted = 0;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (stopped || busy) return;
    if (lastStarted && Date.now() - lastStarted < 15000) {
      if (!scheduled) scheduled = setTimeout(() => {scheduled = undefined; void run();}, 15000 - (Date.now() - lastStarted));
      return;
    }
    busy = true;
    lastStarted = Date.now();
    const revision = dirty;
    try {
      await captureBackupQueue(userId);
      if (stopped) return;
      const jobs = await db.backupJobs.where('ownerId').equals(userId).count();
      if (!navigator.onLine) {publish({...status, phase: jobs || dirty ? 'pending' : 'local'}); return;}
      if (jobs) publish({...status, phase: 'sending', message: undefined});
      await syncAllAuditsToSupabase(userId);
      if (stopped) return;
      const pending = await db.backupJobs.where('ownerId').equals(userId).count();
      const states = await db.backupStates.where('ownerId').equals(userId).toArray();
      const reserved = await db.backupStates.filter(s => s.ownerId !== userId).count();
      const confirmedAt = states.map(s => s.confirmedAt).filter((s): s is string => Boolean(s)).sort().at(-1);
      publish({phase: pending || dirty !== revision ? 'pending' : confirmedAt && !reserved ? 'confirmed' : 'local', confirmedAt});
    } catch (error) {
      if (!stopped) publish({...status, phase: 'error', message: error instanceof Error ? error.message : 'Backup pendente. Tentaremos novamente.'});
    } finally {busy = false;}
  };
  const schedule = () => {
    dirty++;
    publish({...status, phase: 'pending', message: undefined});
    if (scheduled) return;
    scheduled = setTimeout(() => {scheduled = undefined; void run();}, 3000);
  };
  const changes = (parts: ObservabilitySet) => {
    if (Object.keys(parts).some(part => /^idb:\/\/biptag-db\/(audits|tagAssignments|effectiveTagAssignments|auditRecords|importIssues|knownIssues|registrationFarms|registeredTags|animalWatches|auditTrash)\//.test(part))) schedule();
  };
  const online = () => {schedule();};
  const visible = () => {if (document.visibilityState === 'visible') schedule();};
  Dexie.on('storagemutated', changes);
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', visible);
  const interval = setInterval(() => {void run();}, 20000);
  request = schedule;
  publish({phase: 'pending'});
  schedule();
  return () => {
    stopped = true; clearTimeout(scheduled); clearInterval(interval);
    Dexie.on.storagemutated.unsubscribe(changes);
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', visible);
    if (request === schedule) {request = undefined; publish({phase: 'local'});}
  };
}
