import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { db } from '../src/db/db';
import { saveAnimalWatch } from '../src/services/animal-watches';

it('upgrades an existing offline database without changing audits, errors, readings or initial registrations', async () => {
  await db.delete();
  const previous = new Dexie('biptag-db');
  previous.version(7).stores({
    audits: 'id, status, createdAt, updatedAt, lastActivityAt, farmName',
    tagAssignments: 'id, auditId, tagNumber, expectedAnimal, validationStatus, [auditId+tagNumber], [auditId+expectedAnimal]',
    effectiveTagAssignments: 'id, auditId, tagNumber, effectiveAnimal, status, currentRecordId, syncStatus, [auditId+tagNumber], [auditId+effectiveAnimal], [auditId+status]',
    auditRecords: 'id, auditId, sequence, tagNumber, status, operationalAction, isCurrent, reviewStatus, scannedAt, createdAt, updatedAt, syncStatus, expectedAnimal, observedAnimal, effectiveAnimal, pairId, [auditId+tagNumber], [auditId+sequence]',
    importIssues: 'id, auditId, type, tagNumber, animal',
    knownIssues: 'id, auditId, tagNumber, type, createdAt, updatedAt, syncStatus, [auditId+tagNumber], [auditId+type]',
    registrationFarms: 'id, &nameKey, updatedAt',
    registeredTags: 'id, farmId, tagNumber, animal, &[farmId+tagNumber], &[farmId+animal], updatedAt'
  });
  const fixtures = {
    audits: { id: 'old-audit', farmName: 'Campo', status: 'in_progress' },
    tagAssignments: { id: 'old-tag', auditId: 'old-audit', tagNumber: '984000010514961', expectedAnimal: '1415' },
    effectiveTagAssignments: { id: 'old-effective', auditId: 'old-audit', tagNumber: '984000010514961', effectiveAnimal: '1415', status: 'confirmed' },
    auditRecords: { id: 'old-reading', auditId: 'old-audit', tagNumber: '984000010514961', observedAnimal: '1415', source: 'nfc', status: 'correct' },
    knownIssues: { id: 'old-error', auditId: 'old-audit', tagNumber: '984000010514961', type: 'stopped_sending', note: 'Manter aviso' },
    registrationFarms: { id: 'old-farm', nameKey: 'campo', name: 'Campo' },
    registeredTags: { id: 'old-registration', farmId: 'old-farm', tagNumber: '984000009159339', animal: '751' }
  };
  for (const [table, value] of Object.entries(fixtures)) await previous.table(table).put(value);
  previous.close();
  await db.open();
  expect(db.verno).toBe(9);
  for (const [table, value] of Object.entries(fixtures)) expect(await db.table(table).get(value.id)).toEqual(value);
  expect(await db.animalWatches.count()).toBe(0);
  await saveAnimalWatch('Campo', '1415', 'Localizar');
  db.close(); await db.open();
  expect(await db.animalWatches.count()).toBe(1);
  expect(await db.auditRecords.get('old-reading')).toEqual(fixtures.auditRecords);
  await db.delete();
});
