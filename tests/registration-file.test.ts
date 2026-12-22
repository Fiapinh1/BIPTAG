import {describe, expect, it} from 'vitest';
import * as XLSX from 'xlsx';
import {parseRegistrationRoster} from '../src/services/registration-roster';

const source = 'Animal number,Pen\n00013,Pré Parto\n123456789012345678901234567890,Vacas Secas\n';
function file(bytes: Uint8Array, name: string, type = 'application/octet-stream') {
  return {name, type, size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer} as File;
}
const expected = [{animal: '00013', lot: 'Pré Parto'}, {animal: '123456789012345678901234567890', lot: 'Vacas Secas'}];
function workbookBytes(bookType: 'xlsx' | 'xls' = 'xlsx') {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Animal number', 'Pen'], ...expected.map(item => [item.animal, item.lot])]), 'Animais');
  return new Uint8Array(XLSX.write(book, {type: 'array', bookType}));
}

describe('arquivos de lista compartilhados no celular', () => {
  it.each(['Animais.csv', 'documento', 'Animais.xlsx (1)', 'Animais.xlsx '])('reads genuine Excel bytes independently of provider filename: %s', async name => {
    expect((await parseRegistrationRoster(file(workbookBytes(), name))).roster.animals).toEqual(expected);
  });

  it('reads a genuine older Excel workbook even with a CSV filename and MIME type', async () => {
    expect((await parseRegistrationRoster(file(workbookBytes('xls'), 'Animais.csv', 'text/csv'))).roster.animals).toEqual(expected);
  });

  it.each(['Animais.xlsx', 'Lista de animais', 'Animais.csv'])('reads UTF-8 CSV as text without losing accents or numeric identifiers: %s', async name => {
    expect((await parseRegistrationRoster(file(new TextEncoder().encode(source), name))).roster.animals).toEqual(expected);
  });

  it.each(['utf-16le', 'utf-16be'] as const)('reads Excel Unicode text in %s with BOM and tab-separated columns', async encoding => {
    const text = source.replaceAll(',', '\t'); const bytes = new Uint8Array(2 + text.length * 2);
    const little = encoding === 'utf-16le'; bytes[0] = little ? 0xFF : 0xFE; bytes[1] = little ? 0xFE : 0xFF;
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), little);
    expect((await parseRegistrationRoster(file(bytes, 'Compartilhado.xlsx'))).roster.animals).toEqual(expected);
  });

  it('keeps Windows-1252 CSV accents even when the file has no extension', async () => {
    const bytes = Uint8Array.from(source, char => char.charCodeAt(0));
    expect((await parseRegistrationRoster(file(bytes, 'documento'))).roster.animals).toEqual(expected);
  });

  it('reports access failure separately from an invalid spreadsheet', async () => {
    await expect(parseRegistrationRoster({name: 'Animais.xlsx', arrayBuffer: async () => {throw new Error('NotReadableError');}} as unknown as File)).rejects.toThrow('Downloads');
  });

  it('does not turn an unreadable ZIP or a PDF into a usable animal list', async () => {
    await expect(parseRegistrationRoster(file(new Uint8Array([0x50, 0x4B, 3, 4, 0, 0]), 'Animais.xlsx'))).rejects.toThrow('conteúdo');
    await expect(parseRegistrationRoster(file(new TextEncoder().encode('%PDF-1.7\nnot a worksheet'), 'Animais.xlsx'))).rejects.toThrow('CSV ou Excel');
  });
});
