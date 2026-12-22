import 'fake-indexeddb/auto';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {db} from '../src/db/db';
import {createRegistrationFarm, renameRegistrationFarm, saveRegisteredTag} from '../src/services/tag-registration';
import {getAnimalWatch, markAnimalFound, saveAnimalWatch} from '../src/services/animal-watches';
import {captureWorkspace} from '../src/services/backup-data';
import type {RegistrationRoster} from '../src/types/registration';

const roster: RegistrationRoster = {sourceFileName: 'Animais.csv', importedAt: '2026-12-22T12:00:00.000Z', animals: [{animal: '751', lot: 'Pré Parto'}, {animal: '752', lot: 'Lote 1'}]};
beforeEach(async () => {await db.open(); for (const table of db.tables) await table.clear();});
afterEach(() => vi.restoreAllMocks());

describe('renomear a fazenda do cadastro inicial', () => {
  it('keeps the farm ID, roster, pattern and full link history, with the new name in captured backups', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const record = await saveRegisteredTag({farmId: farm.id, tagNumber: '984000009159339', animal: '751', source: 'nfc'});
    const corrected = await saveRegisteredTag({farmId: farm.id, tagNumber: record.tagNumber, animal: '752', source: 'nfc', correction: {id: record.id, expectedUpdatedAt: record.updatedAt}});
    await db.registrationFarms.update(farm.id, {manualTagPattern: {prefix: '9840000', length: 15, numericOnly: true}});
    const previous = (await db.registrationFarms.get(farm.id))!;
    const renamed = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: previous.updatedAt, name: '  Fazenda   São João  '});
    expect(renamed).toEqual({...previous, name: 'Fazenda São João', nameKey: 'fazenda sao joao', updatedAt: renamed.updatedAt});
    expect(renamed.updatedAt > previous.updatedAt).toBe(true);
    expect(await db.registeredTags.toArray()).toEqual([corrected]);
    expect(await db.registrationFarms.count()).toBe(1);
    const backup = await captureWorkspace();
    expect(backup.scope === 'workspace' && backup.data.registrationFarms).toEqual([renamed]);
  });

  it('allows an empty farm and a cosmetic name change without duplicating its watches', async () => {
    const farm = await createRegistrationFarm('São João');
    const watch = await saveAnimalWatch(farm.name, '751', 'Avisar equipe');
    const renamed = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'SÃO JOÃO'});
    expect(renamed.name).toBe('SÃO JOÃO');
    expect(await db.animalWatches.toArray()).toEqual([watch]);
    expect(await getAnimalWatch(renamed.name, '751')).toEqual(watch);
    expect(await db.registeredTags.count()).toBe(0);
  });

  it('rejects duplicate normalized names and invalid names without changing either farm', async () => {
    const first = await createRegistrationFarm('Campo');
    const second = await createRegistrationFarm('Fazenda São João');
    for (const name of ['  fazenda  sao JOAO ', '', '  ', 'a'.repeat(101)]) await expect(renameRegistrationFarm({id: first.id, expectedUpdatedAt: first.updatedAt, name})).rejects.toThrow();
    expect(await db.registrationFarms.get(first.id)).toEqual(first);
    expect(await db.registrationFarms.get(second.id)).toEqual(second);
  });

  it('rejects a stale or deleted farm rather than overwriting other work', async () => {
    const farm = await createRegistrationFarm('Campo');
    await expect(renameRegistrationFarm({id: farm.id, expectedUpdatedAt: 'stale', name: 'Novo'})).rejects.toThrow('mudou');
    await db.registrationFarms.delete(farm.id);
    await expect(renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Novo'})).rejects.toThrow('mudou');
    expect(await db.registrationFarms.count()).toBe(0);
  });

  it('carries active and found watches to the new name while keeping originals used by audits', async () => {
    const farm = await createRegistrationFarm('Campo');
    const looking = await saveAnimalWatch(farm.name, '751', 'Medicação');
    const found = await saveAnimalWatch(farm.name, '752', 'Conferido'); await markAnimalFound(found.id);
    const originals = await db.animalWatches.toArray();
    const renamed = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Novo Campo'});
    const copiedLooking = (await getAnimalWatch(renamed.name, '751'))!;
    const copiedFound = (await getAnimalWatch(renamed.name, '752'))!;
    expect(copiedLooking.id).not.toBe(looking.id);
    expect(copiedLooking.note).toBe('Medicação'); expect(copiedLooking.status).toBe('looking');
    expect(copiedFound.status).toBe('found'); expect(copiedFound.foundAt).toBe((await db.animalWatches.get(found.id))?.foundAt);
    expect(await db.animalWatches.bulkGet(originals.map(item => item.id))).toEqual(originals);
    expect(await db.audits.count()).toBe(0);
  });

  it('can rename back without duplicate copies or silently overwriting conflicting target watches', async () => {
    const farm = await createRegistrationFarm('Campo');
    await saveAnimalWatch(farm.name, '751', 'Avisar');
    const renamed = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Novo Campo'});
    const originalName = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: renamed.updatedAt, name: 'Campo'});
    expect(await db.animalWatches.count()).toBe(2);
    const target = await saveAnimalWatch('Destino', '751', 'Outro aviso');
    await expect(renameRegistrationFarm({id: farm.id, expectedUpdatedAt: originalName.updatedAt, name: 'Destino'})).rejects.toThrow('aviso diferente');
    expect(await db.registrationFarms.get(farm.id)).toEqual(originalName);
    expect(await db.animalWatches.get(target.id)).toEqual(target);
  });

  it('rolls back the farm name if carrying its watches fails', async () => {
    const farm = await createRegistrationFarm('Campo'); const watch = await saveAnimalWatch('Campo', '751', 'Avisar');
    vi.spyOn(db.animalWatches, 'bulkAdd').mockRejectedValueOnce(new Error('Falha de armazenamento'));
    await expect(renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Novo'})).rejects.toThrow('armazenamento');
    expect(await db.registrationFarms.get(farm.id)).toEqual(farm);
    expect(await db.animalWatches.toArray()).toEqual([watch]);
  });

  it('serializes concurrent edits so only one can use the original revision', async () => {
    const farm = await createRegistrationFarm('Campo');
    const results = await Promise.allSettled(['Nome A', 'Nome B'].map(name => renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name})));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(await db.registrationFarms.count()).toBe(1);
  });
});
