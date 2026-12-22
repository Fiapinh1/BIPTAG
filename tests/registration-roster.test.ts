import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import * as XLSX from 'xlsx';
import {db} from '../src/db/db';
import type {RegistrationRoster} from '../src/types/registration';
import {parseRegistrationRoster, registrationRosterProgress} from '../src/services/registration-roster';
import {attachRegistrationRoster, createRegistrationFarm, deleteRegisteredTag, RegistrationAnimalNotListedError, saveRegisteredTag} from '../src/services/tag-registration';
import {captureWorkspace, decodeDocument, encodeDocument, restoreDocument, validateDocument} from '../src/services/backup-data';
import {exportDeviceBackup, importDeviceBackup} from '../src/services/backup-file';
import {createRegistrationRosterTemplate} from '../src/services/registration-roster-template';
import {REGISTRATION_CSV_HEADERS} from '../src/services/registration-export';

const roster: RegistrationRoster = {sourceFileName: 'Animais.csv', importedAt: '2026-12-21T12:00:00.000Z', animals: [{animal: '13', lot: 'Lote 1'}, {animal: '150', lot: 'Vacas Secas'}]};
const input = {tagNumber: '984000000000010', animal: '13', source: 'nfc' as const};
function csv(source: string, name = 'Animais.csv') {return {name, arrayBuffer: async () => new TextEncoder().encode(source).buffer} as File;}
beforeEach(async () => {vi.stubGlobal('crypto', webcrypto); await db.open(); for (const table of db.tables) await table.clear();});
afterEach(() => vi.unstubAllGlobals());

describe('lista de brincos para primeiro cadastro', () => {
  it('generates an Excel template that can be imported directly, with the correct headers and optional lot examples', async () => {
    const book = createRegistrationRosterTemplate();
    expect(book.SheetNames).toEqual(['Animais', 'Como preencher']);
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Animais, {header: 1, raw: false, defval: ''});
    expect(rows[0]).toEqual([...REGISTRATION_CSV_HEADERS]);
    expect(rows.slice(1).every(row => row.every((cell, index) => index === 0 || index === 5 || cell === ''))).toBe(true);
    const buffer = XLSX.write(book, {type: 'array', bookType: 'xlsx'});
    const preview = await parseRegistrationRoster({name: 'Modelo_Brincos_BIPTAG.xlsx', arrayBuffer: async () => buffer} as File);
    expect(preview.roster.animals).toEqual([{animal: '1001', lot: 'Lote 1'}, {animal: '1002', lot: 'Lote 2'}, {animal: '1003', lot: null}]);
    expect(preview.rowsWithTags).toBe(0);
    expect(await db.registrationFarms.count()).toBe(0);
  });

  it('imports the supplied BOM CSV with 62 animals and all four lots, without needing any tag', async () => {
    const source = readFileSync(new URL('../docs/arquivo/Modelo Brinco Cadastro.csv', import.meta.url), 'utf8');
    const preview = await parseRegistrationRoster(csv(source, 'Modelo Brinco Cadastro.csv'));
    expect(preview.roster.animals).toHaveLength(62);
    expect(preview.roster.animals[0]).toEqual({animal: '13', lot: 'Lote 1'});
    expect(new Set(preview.roster.animals.map(item => item.lot))).toEqual(new Set(['Lote 1', 'Lote 2', 'Vacas Secas', 'Pré Parto']));
    expect(preview.rowsWithTags).toBe(0);
    expect(preview.duplicateRows).toBe(0);
    expect(await db.registrationFarms.count()).toBe(0);
    expect(await db.registeredTags.count()).toBe(0);
  });

  it('accepts a brinco-only list, preserving zero prefixes and long IDs as strings', async () => {
    const {roster} = await parseRegistrationRoster(csv('Animal number\n00013\n123456789012345678901234567890\n'));
    expect(roster.animals).toEqual([{animal: '00013', lot: null}, {animal: '123456789012345678901234567890', lot: null}]);
  });

  it('accepts semicolons and Portuguese headers without requiring optional columns', async () => {
    const {roster} = await parseRegistrationRoster(csv('Brinco;Lote\n13;Pré Parto\n150;\n'));
    expect(roster.animals).toEqual([{animal: '13', lot: 'Pré Parto'}, {animal: '150', lot: null}]);
  });

  it('reads formatted numeric ears from XLSX without losing leading zeros', async () => {
    const book = XLSX.utils.book_new(); const sheet = XLSX.utils.aoa_to_sheet([['Animal', 'Grupo'], [13, 'Pré Parto']]);
    sheet.A2 = {t: 'n', v: 13, z: '00000'}; XLSX.utils.book_append_sheet(book, sheet, 'Animais');
    const buffer = XLSX.write(book, {type: 'array', bookType: 'xlsx'});
    const preview = await parseRegistrationRoster({name: 'Animais.xlsx', arrayBuffer: async () => buffer} as File);
    expect(preview.roster.animals).toEqual([{animal: '00013', lot: 'Pré Parto'}]);
  });

  it('unifies identical duplicates and reports filled tag rows without turning them into registrations', async () => {
    const preview = await parseRegistrationRoster(csv('Animal number,Pen,Tag 1\n13,Lote 1,984000000000010\n13,Lote 1,\n\n'));
    expect(preview.roster.animals).toEqual([{animal: '13', lot: 'Lote 1'}]);
    expect(preview.duplicateRows).toBe(1); expect(preview.rowsWithTags).toBe(1);
    expect(await db.registeredTags.count()).toBe(0);
  });

  it.each([
    ['Pen\nLote 1', 'Coluna de brinco'],
    ['Animal number,Brinco\n13,150', 'mais de uma coluna de brinco'],
    ['Animal number,Pen,Lote\n13,1,2', 'mais de uma coluna de lote'],
    ['Animal number\n', 'Nenhum brinco'],
    ['', 'vazia']
  ])('rejects an ambiguous or invalid list without partially importing: %s', async (source, message) => {
    await expect(parseRegistrationRoster(csv(source))).rejects.toThrow(message);
    expect(await db.registrationFarms.count()).toBe(0);
  });

  it('previews all row errors and keeps only numeric ears, without coercing letters into numbers or writing a farm', async () => {
    const preview = await parseRegistrationRoster(csv('Animal number,Pen\n00013,Lote 1\nabc,Lote 2\n,Lote 2\n12A,Lote 2\n1234567890123456789012345678901,Lote 2\n150,Pré Parto\n'));
    expect(preview.roster.animals).toEqual([{animal: '00013', lot: 'Lote 1'}, {animal: '150', lot: 'Pré Parto'}]);
    expect(preview.issues).toEqual([
      {row: 3, animal: 'abc', reason: 'Use somente números, com até 30 dígitos.'},
      {row: 4, animal: '', reason: 'Brinco vazio.'},
      {row: 5, animal: '12A', reason: 'Use somente números, com até 30 dígitos.'},
      {row: 6, animal: '1234567890123456789012345678901', reason: 'Use somente números, com até 30 dígitos.'}
    ]);
    expect(await db.registrationFarms.count()).toBe(0);
    expect(await db.registeredTags.count()).toBe(0);
  });

  it('excludes every occurrence of an ear with conflicting lots while retaining unrelated valid animals', async () => {
    const preview = await parseRegistrationRoster(csv('Animal number,Pen\n13,Lote 1\n13,Lote 2\n150,Pré Parto\n13,Lote 1\n150,Pré Parto\n'));
    expect(preview.roster.animals).toEqual([{animal: '150', lot: 'Pré Parto'}]);
    expect(preview.issues.map(issue => issue.row)).toEqual([2, 3, 5]);
    expect(preview.issues.every(issue => issue.animal === '13' && issue.reason.includes('lotes diferentes'))).toBe(true);
    expect(preview.duplicateRows).toBe(1);
  });

  it('reports all-invalid rows without enabling an empty or invalid roster to be saved', async () => {
    const preview = await parseRegistrationRoster(csv('Animal number,Pen\nABC,1\n,1\n'));
    expect(preview.roster.animals).toEqual([]);
    expect(preview.issues).toHaveLength(2);
    await expect(createRegistrationFarm('Vazia', preview.roster)).rejects.toThrow('Lista de animais inválida');
    expect(await db.registrationFarms.count()).toBe(0);
  });

  it('uses the original Excel row numbers even when the table starts below row one and has gaps', async () => {
    const book = XLSX.utils.book_new(); const sheet: XLSX.WorkSheet = {};
    XLSX.utils.sheet_add_aoa(sheet, [['Animal number', 'Pen'], ['13', '1'], [], ['abc', '2']], {origin: 'B5'});
    XLSX.utils.book_append_sheet(book, sheet, 'Animais');
    const buffer = XLSX.write(book, {type: 'array', bookType: 'xlsx'});
    const preview = await parseRegistrationRoster({name: 'Animais.xlsx', arrayBuffer: async () => buffer} as File);
    expect(preview.roster.animals).toEqual([{animal: '13', lot: '1'}]);
    expect(preview.issues).toEqual([{row: 8, animal: 'abc', reason: 'Use somente números, com até 30 dígitos.'}]);
  });

  it('creates a farm with an independent list, without creating tags or an audit', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    expect((await db.registrationFarms.get(farm.id))?.animalRoster).toEqual(roster);
    expect(await db.registeredTags.count()).toBe(0); expect(await db.audits.count()).toBe(0);
  });

  it('adds a list to an existing farm while preserving its current links and refusing later replacement', async () => {
    const farm = await createRegistrationFarm('Campo');
    const record = await saveRegisteredTag({farmId: farm.id, ...input});
    const current = (await db.registrationFarms.get(farm.id))!;
    await attachRegistrationRoster(farm.id, current.updatedAt, roster);
    expect(await db.registeredTags.get(record.id)).toEqual(record);
    expect(registrationRosterProgress(roster, [record])).toEqual({total: 2, matched: 1, remaining: 1, added: 0});
    await expect(createRegistrationFarm('Campo', roster)).rejects.toThrow('já possui');
    const updated = (await db.registrationFarms.get(farm.id))!;
    await expect(attachRegistrationRoster(farm.id, updated.updatedAt, roster)).rejects.toThrow('já possui');
  });

  it('refuses stale attachment and malformed lists without changing saved registrations', async () => {
    const farm = await createRegistrationFarm('Campo');
    await expect(attachRegistrationRoster(farm.id, 'stale', roster)).rejects.toThrow('mudou');
    await expect(createRegistrationFarm('Inválida', {...roster, animals: []})).rejects.toThrow('inválida');
    expect(await db.registrationFarms.toArray()).toEqual([farm]);
  });

  it('saves a listed ear through every existing reading source without a new-animal prompt', async () => {
    for (const source of ['manual', 'nfc', 'bluetooth'] as const) {
      const farm = await createRegistrationFarm(`Campo ${source}`, roster);
      expect((await saveRegisteredTag({farmId: farm.id, ...input, source})).animal).toBe('13');
    }
  });

  it('requires a matching explicit confirmation for an unlisted ear and leaves no partial write', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const unknown = {farmId: farm.id, ...input, animal: '999'};
    await expect(saveRegisteredTag(unknown)).rejects.toBeInstanceOf(RegistrationAnimalNotListedError);
    await expect(saveRegisteredTag({...unknown, newAnimalConfirmation: {animal: '998', importedAt: roster.importedAt}})).rejects.toBeInstanceOf(RegistrationAnimalNotListedError);
    await expect(saveRegisteredTag({...unknown, newAnimalConfirmation: {animal: '999', importedAt: 'stale'}})).rejects.toBeInstanceOf(RegistrationAnimalNotListedError);
    expect(await db.registeredTags.count()).toBe(0); expect(await db.registrationFarms.get(farm.id)).toEqual(farm);
    const record = await saveRegisteredTag({...unknown, newAnimalConfirmation: {animal: '999', importedAt: roster.importedAt}});
    expect(registrationRosterProgress(roster, [record])).toEqual({total: 2, matched: 0, remaining: 2, added: 1});
    expect((await db.registrationFarms.get(farm.id))?.animalRoster).toEqual(roster);
  });

  it('keeps duplicate tag/ear protection and allows editing the tag of an already confirmed extra animal', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const record = await saveRegisteredTag({farmId: farm.id, ...input, animal: '999', newAnimalConfirmation: {animal: '999', importedAt: roster.importedAt}});
    await expect(saveRegisteredTag({farmId: farm.id, ...input, animal: '150'})).rejects.toThrow('já está cadastrada');
    await expect(saveRegisteredTag({farmId: farm.id, ...input, tagNumber: '984000000000011', animal: '999'})).rejects.toThrow('já tem a tag');
    const corrected = await saveRegisteredTag({farmId: farm.id, ...input, animal: '999', tagNumber: '984000000000012', correction: {id: record.id, expectedUpdatedAt: record.updatedAt}});
    expect(corrected.corrections).toHaveLength(1);
  });

  it('requires confirmation on correction to a new ear and returns a corrected/deleted listed animal to pending', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const record = await saveRegisteredTag({farmId: farm.id, ...input});
    const change = {farmId: farm.id, ...input, animal: '999', correction: {id: record.id, expectedUpdatedAt: record.updatedAt}};
    await expect(saveRegisteredTag(change)).rejects.toBeInstanceOf(RegistrationAnimalNotListedError);
    expect(await db.registeredTags.get(record.id)).toEqual(record);
    const corrected = await saveRegisteredTag({...change, newAnimalConfirmation: {animal: '999', importedAt: roster.importedAt}});
    expect(registrationRosterProgress(roster, [corrected])).toEqual({total: 2, matched: 0, remaining: 2, added: 1});
    const restoredEar = await saveRegisteredTag({farmId: farm.id, ...input, correction: {id: corrected.id, expectedUpdatedAt: corrected.updatedAt}});
    expect(registrationRosterProgress(roster, [restoredEar])).toEqual({total: 2, matched: 1, remaining: 1, added: 0});
    await deleteRegisteredTag({farmId: farm.id, id: restoredEar.id, expectedUpdatedAt: restoredEar.updatedAt});
    expect(registrationRosterProgress(roster, await db.registeredTags.toArray()).remaining).toBe(2);
  });

  it('roundtrips the full roster and lots in protected backups and restores an independent copy', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    const record = await saveRegisteredTag({farmId: farm.id, ...input});
    const original = await captureWorkspace();
    const encoded = await encodeDocument(original);
    const decoded = await decodeDocument({payload: encoded.payload, encoding: encoded.encoding, payload_hash: encoded.payloadHash, content_hash: encoded.contentHash});
    expect(decoded).toEqual(original);
    await restoreDocument(decoded);
    const restored = (await db.registrationFarms.toArray()).find(item => item.id !== farm.id)!;
    expect(restored.animalRoster).toEqual(roster); expect(restored.name).toContain('recuperado');
    expect(await db.registeredTags.get(record.id)).toEqual(record);
    expect(registrationRosterProgress(restored.animalRoster!, await db.registeredTags.where('farmId').equals(restored.id).toArray()).matched).toBe(1);
  });

  it('includes an unstarted roster in complete JSON backups and still accepts farms without the new field', async () => {
    const farm = await createRegistrationFarm('Campo', roster);
    await createRegistrationFarm('Sem planilha');
    const file = await exportDeviceBackup();
    expect(file).toContain('Vacas Secas');
    await importDeviceBackup(file);
    expect(await db.registrationFarms.count()).toBe(4);
    expect((await db.registrationFarms.get(farm.id))?.animalRoster).toEqual(roster);
    const doc = await captureWorkspace(); expect(() => validateDocument(doc)).not.toThrow();
    if (doc.scope === 'workspace') doc.data.registrationFarms[0].animalRoster = {...roster, animals: [{animal: '13', lot: null}, {animal: '13', lot: null}]};
    expect(() => validateDocument(doc)).toThrow('Lista de animais');
  });
});
