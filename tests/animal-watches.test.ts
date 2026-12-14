import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { getAnimalWatch, lastAnimalConference, markAnimalFound, saveAnimalWatch } from '../src/services/animal-watches';
import type { AuditRecord } from '../src/types/domain';
import {createRegistrationFarm, saveRegisteredTag} from '../src/services/tag-registration';

beforeEach(async () => { await db.animalWatches.clear(); });

function record(changes: Partial<AuditRecord> = {}): AuditRecord {
  return { id: 'reading', auditId: 'audit-a', sequence: 1, tagNumber: '984000010514961', expectedAnimal: '4199', observedAnimal: '1415',
    status: 'divergence', fieldDecision: 'confirmed_physical_animal', reviewStatus: 'open', note: null,
    scannedAt: '2026-11-30T12:00:00.000Z', createdAt: '2026-11-30T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z',
    syncedAt: null, syncStatus: 'pending', source: 'nfc', isCurrent: true, supersedesRecordId: null, pairId: null, relatedRecordId: null, ...changes };
}

describe('animals being looked for', () => {
  it('stores the ear number independently of tags, audits and their statistics', async () => {
    const counts = await Promise.all([db.auditRecords.count(), db.knownIssues.count(), db.effectiveTagAssignments.count()]);
    const watch = await saveAnimalWatch('Fazenda São João', '1415', ' Avisar equipe para medicação ');
    expect(await getAnimalWatch('  fazenda sao  JOAO ', '1415')).toEqual(watch);
    expect(watch).not.toHaveProperty('tagNumber');
    expect(watch).not.toHaveProperty('auditId');
    expect(watch.note).toBe('Avisar equipe para medicação');
    expect(await Promise.all([db.auditRecords.count(), db.knownIssues.count(), db.effectiveTagAssignments.count()])).toEqual(counts);
  });

  it('never matches the same ear number on another farm or a different ear number', async () => {
    await saveAnimalWatch('Fazenda A', '1415', '');
    expect(await getAnimalWatch('Fazenda B', '1415')).toBeUndefined();
    expect(await getAnimalWatch('Fazenda A', '01415')).toBeUndefined();
    expect(await getAnimalWatch('Fazenda A', '141')).toBeUndefined();
  });

  it('serializes duplicate stars and permits editing a note without duplicate entries', async () => {
    await Promise.all([saveAnimalWatch('Campo', 'A-12', 'Primeira'), saveAnimalWatch('campo', 'a-12', 'Segunda')]);
    expect(await db.animalWatches.count()).toBe(1);
    const watch = await getAnimalWatch('Campo', 'A-12');
    expect(watch?.note).toBe('Segunda');
  });

  it('persists found status and reactivates the same ear number only on an explicit new mark', async () => {
    const watch = await saveAnimalWatch('Campo', '1415', 'Localizar');
    await markAnimalFound(watch.id);
    const found = await getAnimalWatch('Campo', '1415');
    expect(found?.status).toBe('found'); expect(found?.foundAt).toBeTruthy();
    const next = await saveAnimalWatch('Campo', '1415', 'Novo aviso');
    expect(next.id).toBe(watch.id); expect(next.status).toBe('looking'); expect(next.foundAt).toBeNull();
    await db.animalWatches.delete(next.id);
    expect(await getAnimalWatch('Campo', '1415')).toBeUndefined();
  });

  it.each(['', ' ', '1415!', '14 15'])('rejects an invalid ear number %s', async animal => {
    await expect(saveAnimalWatch('Campo', animal, '')).rejects.toThrow();
    expect(await db.animalWatches.count()).toBe(0);
  });

  it('uses the physical ear number and latest confirmed current reading, even on a different collar', () => {
    const first = record(); const next = record({ id: 'next', tagNumber: '984000009159339', scannedAt: '2026-11-30T12:10:00.000Z' });
    expect(lastAnimalConference([first, next], '1415')?.id).toBe('next');
    expect(lastAnimalConference([first, next], '4199')).toBeNull();
  });

  it('does not claim an unconfirmed, corrected, missing, conflicting or stored collar confirms an animal', () => {
    const excluded = [record({ isCurrent: false }), record({ status: 'unconfirmed', fieldDecision: 'could_not_confirm' }),
      record({ status: 'tag_not_found' }), record({ status: 'audit_conflict' }), record({ status: 'tag_stored', fieldDecision: 'tag_without_animal' })];
    expect(lastAnimalConference(excluded, '1415')).toBeNull();
  });
});

describe('shared ear watches during initial tag registration', () => {
  beforeEach(async () => {await db.registeredTags.clear(); await db.registrationFarms.clear();});
  it('can mark an ear before its first tag and only marks it found on explicit acknowledgement', async () => {
    const auditCount = await db.audits.count();
    const farm = await createRegistrationFarm('São João');
    const watch = await saveAnimalWatch('sao joao', '751', 'Avisar equipe');
    expect(await db.registeredTags.count()).toBe(0);
    const record = await saveRegisteredTag({farmId: farm.id, tagNumber: '984000009159339', animal: '751', source: 'nfc'});
    expect((await getAnimalWatch(farm.name, record.animal))?.id).toBe(watch.id);
    expect((await getAnimalWatch(farm.name, record.animal))?.status).toBe('looking');
    await markAnimalFound(watch.id);
    expect((await getAnimalWatch(farm.name, '751'))?.status).toBe('found');
    expect(await db.registeredTags.get(record.id)).toEqual(record);
    expect(await db.audits.count()).toBe(auditCount);
  });
  it('matches the physical ear after correcting a different tag, without crossing farms', async () => {
    const farm = await createRegistrationFarm('Campo');
    const watch = await saveAnimalWatch('Campo', '751', 'Localizar');
    const record = await saveRegisteredTag({farmId: farm.id, tagNumber: '984000009159340', animal: '752', source: 'manual'});
    expect(await getAnimalWatch(farm.name, record.animal)).toBeUndefined();
    const corrected = await saveRegisteredTag({farmId: farm.id, tagNumber: record.tagNumber, animal: '751', source: record.source, correction: {id: record.id, expectedUpdatedAt: record.updatedAt}});
    expect((await getAnimalWatch(farm.name, corrected.animal))?.id).toBe(watch.id);
    expect(await getAnimalWatch('Outra fazenda', corrected.animal)).toBeUndefined();
    expect(corrected.createdAt).toBe(record.createdAt);
    expect((await db.animalWatches.get(watch.id))?.status).toBe('looking');
  });
  it('keeps the watch active when a duplicate tag or ear prevents registration', async () => {
    const farm = await createRegistrationFarm('Campo');
    const record = await saveRegisteredTag({farmId: farm.id, tagNumber: '984000009159339', animal: '751', source: 'bluetooth'});
    const watch = await saveAnimalWatch('Campo', '751', 'Localizar');
    await expect(saveRegisteredTag({farmId: farm.id, tagNumber: '984000009159340', animal: '751', source: 'nfc'})).rejects.toThrow();
    expect(await db.animalWatches.get(watch.id)).toEqual(watch);
    expect(await db.registeredTags.toArray()).toEqual([record]);
  });
});
