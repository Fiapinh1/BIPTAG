import * as XLSX from 'xlsx';
import type { RegisteredTag, RegistrationFarm } from '../types/registration';

// Preserve the supplied import template verbatim, including the spaces before Tag 2/3.
export const REGISTRATION_CSV_HEADERS = [
  'Animal number', 'Life number', 'Tag 1', ' Tag 2', ' Tag 3', 'Pen',
  'Animal name', 'Birth date', 'Insemination date', 'Calving date', 'Lactation'
] as const;
export const REGISTRATION_CSV_TAG_FIELDS = ['TAG1', 'TAG2', 'TAG3'] as const;
export type RegistrationCsvTagField = typeof REGISTRATION_CSV_TAG_FIELDS[number];

function csvCell(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function createRegistrationCsv(records: RegisteredTag[], tagField: RegistrationCsvTagField) {
  const slot = REGISTRATION_CSV_TAG_FIELDS.indexOf(tagField);
  if (slot < 0) throw new Error('Escolha TAG1, TAG2 ou TAG3.');
  const rows: string[][] = [Array.from(REGISTRATION_CSV_HEADERS)];
  for (const record of [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const row: string[] = REGISTRATION_CSV_HEADERS.map(() => '');
    row[0] = record.animal;
    row[2 + slot] = record.tagNumber;
    rows.push(row);
  }
  // Comma-separated UTF-8, without BOM, matching import-csv-template.csv.
  return rows.map(row => row.map(csvCell).join(',')).join('\n') + '\n';
}

export function exportRegistrationCsv(farm: RegistrationFarm, records: RegisteredTag[], tagField: RegistrationCsvTagField) {
  const csv = createRegistrationCsv(records, tagField);
  const safeName = farm.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Fazenda';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `Cadastro_Tags_${safeName}_${tagField}.csv`;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function createRegistrationWorkbook(farm: RegistrationFarm, records: RegisteredTag[]) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['BIPTAG — CADASTRO DE TAGS'], ['Fazenda', farm.name], [],
    ['SMARTTAG', 'ANIMAL', 'DATA DO CADASTRO'],
    ...[...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((record) => [
      record.tagNumber, record.animal, new Date(record.createdAt).toLocaleString('pt-BR')
    ])
  ]);
  sheet['!cols'] = [{ wch: 24 }, { wch: 24 }, { wch: 25 }];
  sheet['!autofilter'] = { ref: `A4:C${Math.max(4, records.length + 4)}` };
  XLSX.utils.book_append_sheet(workbook, sheet, 'CADASTRO DE TAGS');
  return workbook;
}

export function exportRegistrationWorkbook(farm: RegistrationFarm, records: RegisteredTag[]) {
  const safeName = farm.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Fazenda';
  XLSX.writeFile(createRegistrationWorkbook(farm, records), `Cadastro_Tags_${safeName}.xlsx`);
}
