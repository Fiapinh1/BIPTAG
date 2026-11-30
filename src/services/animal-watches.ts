import { db, newId } from '../db/db';
import type { AnimalWatch, AuditRecord } from '../types/domain';
import { isConfirmedEvidence } from './reconciliation';
import { registrationFarmKey } from './tag-registration';

export const animalFarmKey = registrationFarmKey;

export function animalNumberKey(animal: string) {
  return animal.trim().toUpperCase();
}

export async function getAnimalWatch(farmName: string, animal: string) {
  return db.animalWatches.where('[farmKey+animal]').equals([animalFarmKey(farmName), animalNumberKey(animal)]).first();
}

export async function saveAnimalWatch(farmName: string, animalNumber: string, note: string) {
  const animal = animalNumberKey(animalNumber);
  const farmKey = animalFarmKey(farmName);
  if (!farmKey || !/^[0-9A-Z_-]+$/.test(animal)) throw new Error('Confira o número do brinco e a fazenda.');
  return db.transaction('rw', db.animalWatches, async () => {
    const existing = await getAnimalWatch(farmName, animal);
    const now = new Date().toISOString();
    const watch: AnimalWatch = {
      id: existing?.id ?? newId('animal_watch'), farmKey, farmName: farmName.trim(), animal,
      note: note.trim() || null, status: 'looking', createdAt: existing?.createdAt ?? now,
      updatedAt: now, foundAt: null
    };
    await db.animalWatches.put(watch);
    return watch;
  });
}

export async function markAnimalFound(id: string) {
  const now = new Date().toISOString();
  await db.animalWatches.update(id, { status: 'found', foundAt: now, updatedAt: now });
}

export function lastAnimalConference(records: AuditRecord[], animal: string) {
  const key = animalNumberKey(animal);
  return records.filter(record => record.isCurrent !== false && record.status !== 'tag_stored'
    && animalNumberKey(record.observedAnimal ?? '') === key && isConfirmedEvidence(record))
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt) || (b.sequence ?? 0) - (a.sequence ?? 0))[0] ?? null;
}
