import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import * as XLSX from 'xlsx';
import {createRegistrationCsv, REGISTRATION_CSV_HEADERS, REGISTRATION_CSV_TAG_FIELDS, type RegistrationCsvTagField} from '../src/services/registration-export';
import type {RegisteredTag} from '../src/types/registration';

const record: RegisteredTag = {
  id: 'link', farmId: 'farm', tagNumber: '984000000000010', animal: '2001', source: 'nfc',
  createdAt: '2026-12-14T12:00:00.000Z', updatedAt: '2026-12-14T12:00:00.000Z', corrections: []
};
const template = readFileSync(new URL('../docs/import-csv-template.csv', import.meta.url), 'utf8');
const templateLines = template.split(/\r?\n/);

describe('CSV de cadastro no modelo de importação', () => {
  it('preserves all eleven template headers verbatim and does not include template sample animals', () => {
    const csv = createRegistrationCsv([], 'TAG1');
    expect(csv).toBe(templateLines[0] + '\n');
    expect(REGISTRATION_CSV_HEADERS).toHaveLength(11);
    expect(csv.startsWith('\uFEFF')).toBe(false);
    expect(csv).not.toContain('\r');
  });

  it.each(REGISTRATION_CSV_TAG_FIELDS)('puts the ear and SmartTag only in Animal number and %s', field => {
    const csv = createRegistrationCsv([record], field);
    const lines = csv.trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    const cells = lines[1].split(',');
    expect(cells).toHaveLength(11);
    const slot = 2 + REGISTRATION_CSV_TAG_FIELDS.indexOf(field);
    cells.forEach((cell, index) => expect(cell).toBe(index === 0 ? record.animal : index === slot ? record.tagNumber : ''));
    expect(lines[0]).toBe(templateLines[0]);
  });

  it('matches the template example mapping without copying unused sample information', () => {
    const sample = templateLines[1].split(',');
    const cells = createRegistrationCsv([{...record, animal: sample[0], tagNumber: sample[2]}], 'TAG1').split('\n')[1].split(',');
    expect(cells[0]).toBe(sample[0]);
    expect(cells[2]).toBe(sample[2]);
    expect(cells[1]).toBe('');
    expect(cells.slice(3)).toEqual(Array(8).fill(''));
  });

  it('keeps leading zeros and identifiers longer than safe JS integers as literal strings', () => {
    const row = {...record, animal: '000000000000000000000000000001', tagNumber: '000984000000000000000000000123'};
    const csv = createRegistrationCsv([row], 'TAG3');
    expect(csv.split('\n')[1]).toBe(`${row.animal},,,,${row.tagNumber},,,,,,`);
    const book = XLSX.read(csv, {type: 'string', raw: true, FS: ','});
    expect(book.Sheets[book.SheetNames[0]].A2.v).toBe(row.animal);
    expect(book.Sheets[book.SheetNames[0]].E2.v).toBe(row.tagNumber);
  });

  it('exports every current link in creation order without mutating or exporting correction history', () => {
    const recent = {...record, id: 'recent', animal: '2002', tagNumber: '984000000000011', createdAt: '2026-12-14T13:00:00.000Z'};
    const corrected = {...record, animal: '2101', corrections: [{animal: '2001', tagNumber: record.tagNumber, changedAt: record.updatedAt}]};
    const records = [recent, corrected];
    const before = structuredClone(records);
    const lines = createRegistrationCsv(records, 'TAG2').trimEnd().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2101,,,984000000000010,,,,,,,');
    expect(lines[2]).toBe('2002,,,984000000000011,,,,,,,');
    expect(records).toEqual(before);
  });

  it('escapes commas, quotes and newlines using CSV quoting', () => {
    const special = {...record, animal: '20,"01\n'};
    const csv = createRegistrationCsv([special], 'TAG1');
    expect(csv).toContain('"20,""01\n",,984000000000010');
    const book = XLSX.read(csv, {type: 'string', raw: true, FS: ','});
    expect(book.Sheets[book.SheetNames[0]].A2.v).toBe(special.animal);
  });

  it('rejects an unknown tag field instead of silently exporting to a wrong column', () => {
    expect(() => createRegistrationCsv([record], 'TAG4' as RegistrationCsvTagField)).toThrow('Escolha TAG1, TAG2 ou TAG3.');
  });
});
