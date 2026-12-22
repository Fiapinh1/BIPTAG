import * as XLSX from 'xlsx';
import type {RegisteredTag, RegistrationRoster, RegistrationRosterAnimal} from '../types/registration';

export interface RegistrationRosterPreview {
  roster: RegistrationRoster;
  duplicateRows: number;
  rowsWithTags: number;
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
  const buffer = await file.arrayBuffer();
  let book: XLSX.WorkBook;
  try {
    if (/\.csv$/i.test(file.name)) {
      let source: string;
      try {source = new TextDecoder('utf-8', {fatal: true}).decode(buffer);}
      catch {source = new TextDecoder('windows-1252').decode(buffer);}
      book = XLSX.read(source.replace(/^\uFEFF/, ''), {type: 'string', raw: true});
    } else if (/\.xlsx?$/i.test(file.name)) {
      book = XLSX.read(buffer, {type: 'array', cellDates: false});
    } else throw new Error('Formato não suportado.');
  } catch {throw new Error('Não foi possível ler a lista. Selecione um arquivo CSV ou Excel (.xlsx ou .xls).');}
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
  const animals = new Map<string, RegistrationRosterAnimal>();
  let duplicateRows = 0; let rowsWithTags = 0;
  for (let index = headerRow + 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row.some(cell => String(cell).trim())) continue;
    const animal = String(row[animalColumns[0]] ?? '').trim();
    if (!/^\d{1,30}$/.test(animal)) throw new Error(`Linha ${index + 1}: informe um brinco numérico com até 30 dígitos.`);
    const lot = lotColumns.length ? String(row[lotColumns[0]] ?? '').trim() || null : null;
    const existing = animals.get(animal);
    if (existing && existing.lot !== lot) throw new Error(`O brinco ${animal} aparece em lotes diferentes. Corrija a lista antes de importar.`);
    if (existing) duplicateRows++;
    else animals.set(animal, {animal, lot});
    if (tagColumns.some(column => String(row[column] ?? '').trim())) rowsWithTags++;
  }
  if (!animals.size) throw new Error('Nenhum brinco encontrado na lista.');
  return {roster: {sourceFileName: file.name, importedAt: new Date().toISOString(), animals: [...animals.values()]}, duplicateRows, rowsWithTags};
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
