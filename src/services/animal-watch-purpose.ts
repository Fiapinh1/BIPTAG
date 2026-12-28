import type {AnimalWatch} from '../types/domain';

export function animalWatchPurpose(watch?: Pick<AnimalWatch, 'purpose'>) {
  return watch?.purpose === 'no_collar' ? 'no_collar' : 'locate';
}

// A restriction lasts until explicitly changed or removed, even in older backups
// where an animal might already have been marked as found.
export function preventsCollar(watch?: AnimalWatch) {
  return animalWatchPurpose(watch) === 'no_collar';
}

export function isActiveAnimalWatch(watch?: AnimalWatch) {
  return preventsCollar(watch) || watch?.status === 'looking';
}

export function animalWatchConfirmationKey(watch: AnimalWatch, tagNumber: string) {
  return JSON.stringify([watch.id, watch.updatedAt, animalWatchPurpose(watch), tagNumber.trim()]);
}
