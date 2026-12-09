import type { AnimalWatch, Audit, AuditRecord, EffectiveTagAssignment, ImportIssue, KnownIssue, TagAssignment } from './domain';
import type { RegisteredTag, RegistrationFarm } from './registration';

export interface AuditBackupData {
  audit: Audit;
  tagAssignments: TagAssignment[];
  effectiveTagAssignments: EffectiveTagAssignment[];
  auditRecords: AuditRecord[];
  importIssues: ImportIssue[];
  knownIssues: KnownIssue[];
}
export interface WorkspaceBackupData {
  registrationFarms: RegistrationFarm[];
  registeredTags: RegisteredTag[];
  animalWatches: AnimalWatch[];
}
export type BackupDocument = { format: 'biptag-backup'; version: 1 } & (
  | { scope: 'audit'; data: AuditBackupData }
  | { scope: 'workspace'; data: WorkspaceBackupData }
  | { scope: 'legacy'; data: Record<string, unknown> }
);
export interface BackupState {
  key: string;
  ownerId: string;
  confirmedHash?: string;
  confirmedAt?: string;
  confirmedSnapshotId?: string;
}
export interface BackupJob {
  key: string;
  ownerId: string;
  snapshotId: string;
  sourceId: string;
  scope: 'audit' | 'workspace';
  farmName: string;
  recordCount: number;
  contentHash: string;
  payloadHash: string;
  payload: string;
  encoding: 'gzip' | 'json';
  createdAt: string;
  deviceId: string;
  deviceName: string;
}
export interface AuditTrash {
  id: string;
  deletedAt: string;
  farmName: string;
  document: BackupDocument;
}
export interface CloudBackup {
  id: string;
  device_id: string;
  source_id: string;
  scope: 'audit' | 'workspace' | 'legacy';
  farm_name: string;
  record_count: number;
  device_name: string;
  received_at: string;
  content_hash: string;
}
