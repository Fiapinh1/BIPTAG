import * as XLSX from 'xlsx';
import type {RegisteredTag, RegistrationRoster, RegistrationRosterAnimal} from '../types/registration';
import {readRegistrationWorkbook} from './registration-file';

export interface RegistrationRosterPreview {
  roster: RegistrationRoster;
  duplicateRows: number;
  rowsWithTags: number;
  issues: {row: number; animal: string; reason: string}[];
}

function header(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isRegistrationRoster(value: unknown): value is RegistrationRoster {
  if (!value || typeof value !== 'object') return false;
  const roster = value as RegistrationRoster;
  return typeof roster.sourceFileName === 'string' && Boolean(roster.sourceFileName.trim())
    && typeof roster.importedAt === 'string' && Number.isFinite(Date.parse(roster.importedAt))
    && Array.isArray(roster.animals) && roster.animals.length > 0
    && roster.animals.every(item => item && typeof item.animal === 'string' && /^\d{1,30}$/.test(item.animal)
      && (item.lot === null || typeof item.lot === 'string'))
    && new Set(roster.animals.map(item => item.animal)).size === roster.animals.length;
}

export async function parseRegistrationRoster(file: File): Promise<RegistrationRosterPreview> {
  const book = await readRegistrationWorkbook(file);
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error('A planilha não possui uma aba legível.');
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {header: 1, defval: '', raw: false, blankrows: true});
  const headerRow = rows.findIndex(row => row.some(cell => String(cell).trim()));
  if (headerRow < 0) throw new Error('A lista de animais está vazia.');
  const headers = rows[headerRow].map(cell => header(String(cell)));
  const animalColumns = headers.flatMap((name, index) => ['animal number', 'animal', 'brinco', 'numero do brinco', 'numero do animal'].includes(name) ? [index] : []);
  if (animalColumns.length !== 1) throw new Error(animalColumns.length ? 'Há mais de uma coluna de brinco. Mantenha apenas uma para identificar os animais.' : 'Coluna de brinco não encontrada. Use Animal number, Animal ou Brinco.');
  const lotColumns = headers.flatMap((name, index) => ['pen', 'lote', 'grupo'].includes(name) ? [index] : []);
  if (lotColumns.length > 1) throw new Error('Há mais de uma coluna de lote. Mantenha Pen, Lote ou Grupo.');
  const tagColumns = headers.flatMap((name, index) => ['tag 1', 'tag 2', 'tag 3', 'tag1', 'tag2', 'tag3', 'numero de tag', 'smarttag'].includes(name) ? [index] : []);
  const groups = new Map<string, {animal: string; lot: string | null; rows: number[]; tagRows: number; conflict: boolean}>();
  const issues: RegistrationRosterPreview['issues'] = [];
  const rowOffset = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r : 0;
  let duplicateRows = 0; let rowsWithTags = 0;
  for (let index = headerRow + 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row.some(cell => String(cell).trim())) continue;
    const animal = String(row[animalColumns[0]] ?? '').trim();
    const rowNumber = rowOffset + index + 1;
    if (!/^\d{1,30}$/.test(animal)) {
      issues.push({row: rowNumber, animal, reason: animal ? 'Use somente números, com até 30 dígitos.' : 'Brinco vazio.'});
      continue;
    }
    const lot = lotColumns.length ? String(row[lotColumns[0]] ?? '').trim() || null : null;
    const tagRows = tagColumns.some(column => String(row[column] ?? '').trim()) ? 1 : 0;
    const existing = groups.get(animal);
    if (existing) {existing.conflict ||= existing.lot !== lot; existing.rows.push(rowNumber); existing.tagRows += tagRows;}
    else groups.set(animal, {animal, lot, rows: [rowNumber], tagRows, conflict: false});
  }
  const animals: RegistrationRosterAnimal[] = [];
  for (const group of groups.values()) {
    if (group.conflict) {
      for (const row of group.rows) issues.push({row, animal: group.animal, reason: 'Brinco repetido em lotes diferentes.'});
    } else {animals.push({animal: group.animal, lot: group.lot}); duplicateRows += group.rows.length - 1; rowsWithTags += group.tagRows;}
  }
  if (!animals.length && !issues.length) throw new Error('Nenhum brinco encontrado na lista.');
  issues.sort((a, b) => a.row - b.row);
  return {roster: {sourceFileName: file.name?.trim() || 'Lista de animais', importedAt: new Date().toISOString(), animals}, duplicateRows, rowsWithTags, issues};
}

export function registrationRosterProgress(roster: RegistrationRoster, records: RegisteredTag[]) {
  const expected = new Set(roster.animals.map(item => item.animal));
  const registered = new Set(records.map(item => item.animal));
  const matched = [...registered].filter(animal => expected.has(animal)).length;
  return {total: expected.size, matched, remaining: expected.size - matched, added: [...registered].filter(animal => !expected.has(animal)).length};
}

export function registrationLotLabel(lot: string) {
  return /^(lote|grupo|pen)\b/i.test(lot) ? lot : `Lote: ${lot}`;
}
