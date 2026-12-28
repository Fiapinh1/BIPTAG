import { db, newId } from '../db/db';
import type { RegisteredTag, RegistrationFarm, RegistrationRoster, RegistrationNewAnimalConfirmation } from '../types/registration';
import type { AnimalWatch, SmartTagPattern } from '../types/domain';
import { DEFAULT_MANUAL_PATTERN } from './registration-pattern';
import {isRegistrationRoster} from './registration-roster';
import {animalWatchPurpose, preventsCollar} from './animal-watch-purpose';

export class RegistrationCollarBlockedError extends Error {
  constructor(readonly animal: string) {
    super(`Brinco ${animal}: não colocar colar. Informe outro brinco ou altere a marcação na estrela.`);
  }
}

export class RegistrationAnimalNotListedError extends Error {
  constructor(readonly animal: string, readonly importedAt: string) {
    super('Brinco não está na listagem. Confirme o novo animal ou corrija o brinco.');
  }
}

export function registrationFarmKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export async function createRegistrationFarm(name: string, animalRoster?: RegistrationRoster): Promise<RegistrationFarm> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean || clean.length > 100) throw new Error('Informe um nome de fazenda com até 100 caracteres.');
  if (animalRoster !== undefined && !isRegistrationRoster(animalRoster)) throw new Error('Lista de animais inválida. Importe o arquivo novamente.');
  return db.transaction('rw', db.registrationFarms, async () => {
    const nameKey = registrationFarmKey(clean);
    const existing = await db.registrationFarms.where('nameKey').equals(nameKey).first();
    if (existing) {
      if (!animalRoster) return existing;
      if (existing.animalRoster) throw new Error('Esta fazenda já possui uma lista de animais. Abra o cadastro salvo para continuar.');
      const updated = {...existing, animalRoster, updatedAt: new Date(Math.max(Date.now(), Date.parse(existing.updatedAt) + 1)).toISOString()};
      await db.registrationFarms.put(updated);
      return updated;
    }
    const now = new Date().toISOString();
    const farm: RegistrationFarm = { id: newId('farm'), name: clean, nameKey, createdAt: now, updatedAt: now };
    if (animalRoster) farm.animalRoster = animalRoster;
    await db.registrationFarms.add(farm);
    return farm;
  });
}

export async function attachRegistrationRoster(farmId: string, expectedUpdatedAt: string, animalRoster: RegistrationRoster) {
  if (!isRegistrationRoster(animalRoster)) throw new Error('Lista de animais inválida. Importe o arquivo novamente.');
  return db.transaction('rw', db.registrationFarms, async () => {
    const farm = await db.registrationFarms.get(farmId);
    if (!farm || farm.updatedAt !== expectedUpdatedAt) throw new Error('Este cadastro mudou. Reabra a importação antes de continuar.');
    if (farm.animalRoster) throw new Error('Esta fazenda já possui uma lista de animais.');
    await db.registrationFarms.update(farmId, {animalRoster, updatedAt: new Date(Math.max(Date.now(), Date.parse(farm.updatedAt) + 1)).toISOString()});
  });
}

export async function renameRegistrationFarm(input: {id: string; expectedUpdatedAt: string; name: string}): Promise<RegistrationFarm> {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 100) throw new Error('Informe um nome de fazenda com até 100 caracteres.');
  const nameKey = registrationFarmKey(name);
  return db.transaction('rw', db.registrationFarms, db.animalWatches, async () => {
    const farm = await db.registrationFarms.get(input.id);
    if (!farm || farm.updatedAt !== input.expectedUpdatedAt) throw new Error('Esta fazenda mudou. Feche e abra novamente a opção de renomear.');
    const duplicate = await db.registrationFarms.where('nameKey').equals(nameKey).first();
    if (duplicate && duplicate.id !== farm.id) throw new Error('Já existe uma fazenda cadastrada com esse nome. Escolha outro nome.');
    if (name === farm.name) return farm;
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(farm.updatedAt) + 1)).toISOString();
    const copies: AnimalWatch[] = [];
    if (nameKey !== farm.nameKey) {
      // Watches are shared by farm name with audits. Keep originals for those audits,
      // and carry independent copies to the new registration name without overwrites.
      const watches = await db.animalWatches.where('farmKey').equals(farm.nameKey).toArray();
      for (const watch of watches) {
        const target = await db.animalWatches.where('[farmKey+animal]').equals([nameKey, watch.animal]).first();
        if (target) {
          if (target.note !== watch.note || target.status !== watch.status || target.foundAt !== watch.foundAt || animalWatchPurpose(target) !== animalWatchPurpose(watch)) throw new Error(`Já existe um aviso diferente para o brinco ${watch.animal} nesse nome de fazenda. Escolha outro nome para preservar os dois avisos.`);
        } else copies.push({...watch, id: newId('animal_watch'), farmKey: nameKey, farmName: name, updatedAt});
      }
    }
    const renamed = {...farm, name, nameKey, updatedAt};
    await db.registrationFarms.put(renamed);
    if (copies.length) await db.animalWatches.bulkAdd(copies);
    return renamed;
  });
}

export function registrationTagError(tagNumber: string, pattern: SmartTagPattern = DEFAULT_MANUAL_PATTERN) {
  if (!/^\d+$/.test(tagNumber) || tagNumber.length !== pattern.length) return `Informe os ${pattern.length} dígitos da SmartTag, sem letras ou símbolos.`;
  if (/^0+$/.test(tagNumber)) return 'Uma tag só com zeros não é válida. Leia novamente ou confira a etiqueta.';
  if (pattern.prefix && !tagNumber.startsWith(pattern.prefix)) return `A SmartTag deve começar com ${pattern.prefix}. Confira o prefixo ou o número informado.`;
  return null;
}

export async function saveRegisteredTag(input: {
  farmId: string;
  tagNumber: string;
  animal: string;
  source: RegisteredTag['source'];
  correction?: { id: string; expectedUpdatedAt: string };
  newAnimalConfirmation?: RegistrationNewAnimalConfirmation;
}) {
  const tagNumber = input.tagNumber.trim();
  const animal = input.animal.trim();
  if (!/^\d{1,30}$/.test(animal)) throw new Error('Informe o número do brinco com até 30 dígitos.');
  return db.transaction('rw', db.registrationFarms, db.registeredTags, db.animalWatches, async () => {
    const farm = await db.registrationFarms.get(input.farmId);
    if (!farm) throw new Error('Selecione a fazenda antes de cadastrar.');
    // Check the current restriction in the same transaction as the link. A stale
    // screen, a fast Enter key or a roster confirmation must never bypass it.
    const watch = await db.animalWatches.where('[farmKey+animal]').equals([farm.nameKey, animal]).first();
    if (preventsCollar(watch)) throw new RegistrationCollarBlockedError(animal);
    const previous = input.correction ? await db.registeredTags.get(input.correction.id) : undefined;
    if (input.correction) {
      if (!previous || previous.farmId !== input.farmId || previous.updatedAt !== input.correction.expectedUpdatedAt) {
        throw new Error('Este cadastro mudou. Abra a lista novamente antes de corrigir.');
      }
    }
    // A new manual pattern must not prevent fixing the animal on an older link.
    if (!previous || previous.tagNumber !== tagNumber) {
      const invalid = registrationTagError(tagNumber, input.source === 'manual' ? farm.manualTagPattern : undefined);
      if (invalid) throw new Error(invalid);
    }
    const existing = await db.registeredTags.where('[farmId+tagNumber]').equals([input.farmId, tagNumber]).first();
    if (existing && existing.id !== previous?.id) {
      throw new Error(`Esta tag já está cadastrada no animal ${existing.animal}. Para alterar, use Corrigir na lista.`);
    }
    const conflict = await db.registeredTags.where('[farmId+animal]').equals([input.farmId, animal]).first();
    if (conflict && conflict.id !== previous?.id) throw new Error(`O animal ${animal} já tem a tag ${conflict.tagNumber}. Confira o vínculo antes de continuar.`);
    if (farm.animalRoster && !farm.animalRoster.animals.some(item => item.animal === animal) && !conflict
      && (input.newAnimalConfirmation?.animal !== animal || input.newAnimalConfirmation.importedAt !== farm.animalRoster.importedAt)) {
      throw new RegistrationAnimalNotListedError(animal, farm.animalRoster.importedAt);
    }
    const now = new Date(Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString();
    const record: RegisteredTag = {
      id: previous?.id ?? newId('registration'), farmId: input.farmId, tagNumber, animal,
      source: previous?.source ?? input.source, createdAt: previous?.createdAt ?? now, updatedAt: now,
      corrections: previous ? [...previous.corrections, { tagNumber: previous.tagNumber, animal: previous.animal, changedAt: now }] : []
    };
    await db.registeredTags.put(record);
    await db.registrationFarms.update(input.farmId, { updatedAt: now });
    return record;
  });
}

export async function deleteRegisteredTag(input: { farmId: string; id: string; expectedUpdatedAt: string }) {
  return db.transaction('rw', db.registrationFarms, db.registeredTags, async () => {
    const record = await db.registeredTags.get(input.id);
    if (!record || record.farmId !== input.farmId || record.updatedAt !== input.expectedUpdatedAt) {
      throw new Error('Este vínculo mudou. Atualize a lista antes de excluir.');
    }
    const farm = await db.registrationFarms.get(input.farmId);
    if (!farm) throw new Error('Este cadastro de fazenda não está mais disponível.');
    await db.registeredTags.delete(record.id);
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(farm.updatedAt) + 1)).toISOString();
    await db.registrationFarms.update(farm.id, { updatedAt });
  });
}

export async function deleteRegistrationFarm(input: { id: string; expectedUpdatedAt: string; expectedTagCount: number }) {
  return db.transaction('rw', db.registrationFarms, db.registeredTags, async () => {
    const farm = await db.registrationFarms.get(input.id);
    const records = db.registeredTags.where('farmId').equals(input.id);
    if (!farm || farm.updatedAt !== input.expectedUpdatedAt || await records.count() !== input.expectedTagCount) {
      throw new Error('Este cadastro mudou. Atualize a lista antes de excluir.');
    }
    await records.delete();
    await db.registrationFarms.delete(farm.id);
  });
}
