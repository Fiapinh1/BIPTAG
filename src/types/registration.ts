import type { SmartTagPattern } from './domain';

export interface RegistrationRosterAnimal {
  animal: string;
  lot: string | null;
}

export interface RegistrationRoster {
  sourceFileName: string;
  importedAt: string;
  animals: RegistrationRosterAnimal[];
}

export interface RegistrationNewAnimalConfirmation {
  animal: string;
  importedAt: string;
}

export interface RegistrationFarm {
  id: string;
  name: string;
  nameKey: string;
  createdAt: string;
  updatedAt: string;
  manualTagPattern?: SmartTagPattern;
  animalRoster?: RegistrationRoster;
}

export interface RegisteredTag {
  id: string;
  farmId: string;
  tagNumber: string;
  animal: string;
  source: 'nfc' | 'bluetooth' | 'manual';
  createdAt: string;
  updatedAt: string;
  corrections: { tagNumber: string; animal: string; changedAt: string }[];
}
