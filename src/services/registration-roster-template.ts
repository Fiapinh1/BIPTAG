import * as XLSX from 'xlsx';
import {REGISTRATION_CSV_HEADERS} from './registration-export';

export function createRegistrationRosterTemplate() {
  const workbook = XLSX.utils.book_new();
  const animals = XLSX.utils.aoa_to_sheet([
    [...REGISTRATION_CSV_HEADERS],
    ['1001', '', '', '', '', 'Lote 1', '', '', '', '', ''],
    ['1002', '', '', '', '', 'Lote 2', '', '', '', '', ''],
    ['1003', '', '', '', '', '', '', '', '', '', '']
  ]);
  animals['!cols'] = REGISTRATION_CSV_HEADERS.map((_, index) => ({wch: index === 0 || index === 5 ? 22 : 20}));
  animals['!autofilter'] = {ref: 'A1:K4'};
  for (const cell of ['A2', 'A3', 'A4']) animals[cell].z = '@';
  XLSX.utils.book_append_sheet(workbook, animals, 'Animais');
  const instructions = XLSX.utils.aoa_to_sheet([
    ['BIPTAG — Lista de animais para cadastrar novas tags'],
    ['1. Na aba Animais, substitua os três exemplos pelos animais da fazenda.'],
    ['2. Animal number: informe somente o número do brinco, um animal por linha.'],
    ['3. Pen: informe o lote ou grupo, se houver. Pode ficar vazio.'],
    ['4. Mantenha os cabeçalhos originais. Os demais campos podem ficar vazios.'],
    ['5. Deixe Tag 1, Tag 2 e Tag 3 vazios: as tags serão vinculadas no campo.'],
    ['6. Para brincos com zeros iniciais, formate a coluna Animal number como Texto.'],
    ['7. Salve o arquivo e selecione-o em Cadastrar novas tags → Com planilha.']
  ]);
  instructions['!cols'] = [{wch: 100}];
  XLSX.utils.book_append_sheet(workbook, instructions, 'Como preencher');
  return workbook;
}

export function downloadRegistrationRosterTemplate() {
  XLSX.writeFile(createRegistrationRosterTemplate(), 'Modelo_Brincos_BIPTAG.xlsx');
}
