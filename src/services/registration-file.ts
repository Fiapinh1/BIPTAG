import * as XLSX from 'xlsx';

async function readBytes(file: File) {
  try {
    if (typeof file.arrayBuffer === 'function') return new Uint8Array(await file.arrayBuffer());
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error('Arquivo ilegível.'));
      reader.onerror = () => reject(reader.error);
      reader.onabort = () => reject(new Error('Leitura interrompida.'));
      reader.readAsArrayBuffer(file);
    });
    return new Uint8Array(buffer);
  } catch {throw new Error('Não foi possível acessar o arquivo. Salve uma cópia em Downloads ou Arquivos e selecione-a novamente.');}
}

function decodeText(bytes: Uint8Array) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  try {return new TextDecoder('utf-8', {fatal: true}).decode(bytes);}
  catch {return new TextDecoder('windows-1252').decode(bytes);}
}

/** Content determines the reader: Android document providers may rename files or omit their extension/MIME type. */
export async function readRegistrationWorkbook(file: File): Promise<XLSX.WorkBook> {
  const bytes = await readBytes(file);
  if (!bytes.length) throw new Error('A lista de animais está vazia. Salve uma cópia completa do arquivo.');
  const binary = (bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 3 && bytes[3] === 4)
    || [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1].every((byte, index) => bytes[index] === byte)
    || (bytes[0] === 0x09 && [0, 2, 4, 8].includes(bytes[1]));
  if (binary) {
    try {return XLSX.read(bytes, {type: 'array', cellDates: false});}
    catch {throw new Error('Não foi possível ler o conteúdo da planilha. No Excel, salve uma cópia completa como .xlsx ou CSV e tente novamente.');}
  }
  const source = decodeText(bytes).replace(/^\uFEFF/, '');
  if (!source.trim()) throw new Error('A lista de animais está vazia.');
  if (source.includes('\0') || /^\s*%PDF-/.test(source)) throw new Error('Formato não reconhecido. Selecione a lista original em CSV ou Excel, em vez de uma imagem ou PDF.');
  try {return XLSX.read(source, {type: 'string', raw: true, cellDates: false});}
  catch {throw new Error('Não foi possível ler o conteúdo da lista. No Excel, salve uma cópia completa como .xlsx ou CSV e tente novamente.');}
}
