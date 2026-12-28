import 'fake-indexeddb/auto';
import {webcrypto} from 'node:crypto';
import {beforeEach, describe, expect, it, vi, afterEach} from 'vitest';
import {db} from '../src/db/db';
import {getAnimalWatch, markAnimalFound, saveAnimalWatch} from '../src/services/animal-watches';
import {animalWatchPurpose, preventsCollar} from '../src/services/animal-watch-purpose';
import {createRegistrationFarm, deleteRegisteredTag, RegistrationCollarBlockedError, renameRegistrationFarm, saveRegisteredTag} from '../src/services/tag-registration';
import {captureWorkspace, decodeDocument, encodeDocument, restoreDocument} from '../src/services/backup-data';
import type {RegistrationRoster} from '../src/types/registration';

const roster: RegistrationRoster = {sourceFileName: 'Animais.csv', importedAt: '2026-12-28T12:00:00.000Z', animals: [{animal: '751', lot: 'Lote 1'}, {animal: '752', lot: null}]};
const input = {tagNumber: '984000009159339', animal: '751', source: 'nfc' as const};
beforeEach(async () => {vi.stubGlobal('crypto', webcrypto); await db.open(); for (const table of db.tables) await table.clear();});
afterEach(() => {vi.restoreAllMocks(); vi.unstubAllGlobals();});

describe('finalidade da marcação antes de vincular uma tag', () => {
  it('keeps legacy marks as locate without blocking the registration service', async () => {
    const farm = await createRegistrationFarm('Campo');
    const watch = await saveAnimalWatch(farm.name, '751', 'Medicação');
    await db.animalWatches.update(watch.id, {purpose: undefined});
    expect(animalWatchPurpose(await getAnimalWatch(farm.name, '751'))).toBe('locate');
    await saveRegisteredTag({farmId: farm.id, ...input});
    expect((await getAnimalWatch(farm.name, '751'))?.status).toBe('looking');
    await markAnimalFound(watch.id);
    expect((await getAnimalWatch(farm.name, '751'))?.status).toBe('found');
  });

  it.each(['manual', 'nfc', 'bluetooth'] as const)('blocks %s with a roster and leaves the farm, roster and mark untouched', async source => {
    const farm = await createRegistrationFarm('São João', roster);
    const watch = await saveAnimalWatch('sao joao', '751', 'Sem colar', 'no_collar');
    await expect(saveRegisteredTag({farmId: farm.id, ...input, source})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    expect(await db.registeredTags.count()).toBe(0);
    expect(await db.registrationFarms.get(farm.id)).toEqual(farm);
    expect(await db.animalWatches.get(watch.id)).toEqual(watch);
    expect(await db.audits.count()).toBe(0);
    // The very same collar can be assigned to the next, allowed animal.
    const record = await saveRegisteredTag({farmId: farm.id, ...input, animal: '752', source});
    expect(record.tagNumber).toBe(input.tagNumber); expect(record.animal).toBe('752');
  });

  it('also blocks without a roster and never crosses into another farm', async () => {
    const farm = await createRegistrationFarm('Campo'); const other = await createRegistrationFarm('Outra');
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    await expect(saveRegisteredTag({farmId: farm.id, ...input})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    expect((await saveRegisteredTag({farmId: other.id, ...input})).animal).toBe('751');
    expect((await saveRegisteredTag({farmId: farm.id, ...input, animal: '7510'})).animal).toBe('7510');
  });

  it('does not let a new-animal confirmation bypass the current collar restriction', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    await saveAnimalWatch(farm.name, '999', '', 'no_collar');
    await expect(saveRegisteredTag({farmId: farm.id, ...input, animal: '999', newAnimalConfirmation: {animal: '999', importedAt: roster.importedAt}})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    expect(await db.registeredTags.count()).toBe(0);
  });

  it('rejects a correction to a blocked ear without changing the saved link or history', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const record = await saveRegisteredTag({farmId: farm.id, ...input, animal: '752'});
    const before = await db.registrationFarms.get(farm.id);
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    await expect(saveRegisteredTag({farmId: farm.id, ...input, correction: {id: record.id, expectedUpdatedAt: record.updatedAt}})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    expect(await db.registeredTags.toArray()).toEqual([record]);
    expect(await db.registrationFarms.get(farm.id)).toEqual(before);
  });

  it('keeps a restriction until explicit change/removal, even after a found acknowledgement or note edit', async () => {
    const farm = await createRegistrationFarm('Campo');
    const watch = await saveAnimalWatch(farm.name, '751', 'Sem colar', 'no_collar');
    await markAnimalFound(watch.id);
    expect(await db.animalWatches.get(watch.id)).toEqual(watch);
    await saveAnimalWatch(farm.name, '751', 'Nova observação');
    expect(preventsCollar(await getAnimalWatch(farm.name, '751'))).toBe(true);
    await db.animalWatches.update(watch.id, {status: 'found'});
    await expect(saveRegisteredTag({farmId: farm.id, ...input})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    await saveAnimalWatch(farm.name, '751', '', 'locate');
    const record = await saveRegisteredTag({farmId: farm.id, ...input});
    await deleteRegisteredTag({farmId: farm.id, id: record.id, expectedUpdatedAt: record.updatedAt});
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    await db.animalWatches.delete(watch.id);
    expect((await saveRegisteredTag({farmId: farm.id, ...input})).animal).toBe('751');
  });

  it('does not delete an already registered collar when marking its animal', async () => {
    const farm = await createRegistrationFarm('Campo');
    const record = await saveRegisteredTag({farmId: farm.id, ...input});
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    expect(await db.registeredTags.get(record.id)).toEqual(record);
    const corrected = await saveRegisteredTag({farmId: farm.id, ...input, animal: '752', correction: {id: record.id, expectedUpdatedAt: record.updatedAt}});
    expect(corrected.animal).toBe('752');
    await deleteRegisteredTag({farmId: farm.id, id: corrected.id, expectedUpdatedAt: corrected.updatedAt});
    expect(await db.registeredTags.count()).toBe(0);
  });

  it('copies the purpose when renaming and refuses to overwrite a different purpose at the destination', async () => {
    const farm = await createRegistrationFarm('Campo');
    await saveAnimalWatch(farm.name, '751', 'Equipe', 'no_collar');
    await saveAnimalWatch('Destino', '751', 'Equipe', 'locate');
    await expect(renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Destino'})).rejects.toThrow('aviso diferente');
    expect(await db.registrationFarms.get(farm.id)).toEqual(farm);
    const renamed = await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name: 'Novo Campo'});
    expect(preventsCollar(await getAnimalWatch(renamed.name, '751'))).toBe(true);
    await expect(saveRegisteredTag({farmId: farm.id, ...input})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
  });

  it('preserves both purposes in verified backups and in the independent restored farm', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    await saveAnimalWatch(farm.name, '752', 'Medicação', 'locate');
    const original = await captureWorkspace();
    const encoded = await encodeDocument(original);
    const decoded = await decodeDocument({payload: encoded.payload, encoding: encoded.encoding, payload_hash: encoded.payloadHash, content_hash: encoded.contentHash});
    expect(decoded).toEqual(original);
    await restoreDocument(decoded);
    const restored = (await db.registrationFarms.toArray()).find(item => item.id !== farm.id)!;
    expect(preventsCollar(await getAnimalWatch(restored.name, '751'))).toBe(true);
    expect(animalWatchPurpose(await getAnimalWatch(restored.name, '752'))).toBe('locate');
    await expect(saveRegisteredTag({farmId: restored.id, ...input})).rejects.toBeInstanceOf(RegistrationCollarBlockedError);
    expect((await getAnimalWatch(farm.name, '751'))?.purpose).toBe('no_collar');
  });

  it('gives each watch edit a distinct revision even with the same clock tick', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-28T12:00:00.000Z'));
    const first = await saveAnimalWatch('Campo', '751', 'Equipe', 'locate');
    const second = await saveAnimalWatch('Campo', '751', 'Nova observação', 'locate');
    expect(second.id).toBe(first.id); expect(second.updatedAt > first.updatedAt).toBe(true);
  });

  it('avoids a restored-name collision with an unrelated watch without overwriting its purpose', async () => {
    const farm = await createRegistrationFarm('Campo');
    await saveAnimalWatch(farm.name, '751', '', 'no_collar');
    const backup = await captureWorkspace();
    const unrelated = await saveAnimalWatch('Campo (recuperado)', '751', 'Outra procura', 'locate');
    await restoreDocument(backup);
    const restored = (await db.registrationFarms.toArray()).find(item => item.id !== farm.id)!;
    expect(restored.name).toBe('Campo (recuperado 2)');
    expect(await db.animalWatches.get(unrelated.id)).toEqual(unrelated);
    expect(preventsCollar(await getAnimalWatch(restored.name, '751'))).toBe(true);
  });

  it('refuses an unrecognized purpose in a backup before inserting any farm or watch', async () => {
    await createRegistrationFarm('Campo');
    await saveAnimalWatch('Campo', '751', '', 'no_collar');
    const backup = await captureWorkspace();
    if (backup.scope !== 'workspace') throw new Error('Expected workspace');
    const broken = {...backup, data: {...backup.data, animalWatches: backup.data.animalWatches.map(watch => ({...watch, purpose: 'unknown'}))}};
    await expect(restoreDocument(broken as unknown as typeof backup)).rejects.toThrow('Finalidade');
    expect(await db.registrationFarms.count()).toBe(1); expect(await db.animalWatches.count()).toBe(1);
  });
});
