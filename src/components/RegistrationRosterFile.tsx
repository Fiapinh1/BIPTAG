import {useEffect, useId, useRef, useState} from 'react';
import {CheckIcon, DownloadIcon, SpreadsheetIcon} from '../icons/Icons';
import {parseRegistrationRoster, type RegistrationRosterPreview} from '../services/registration-roster';
import {downloadRegistrationRosterTemplate} from '../services/registration-roster-template';
import {ContextHelp} from './ContextHelp';

export function RegistrationRosterFile({value, disabled, onChange, onBusyChange}: {
  value: RegistrationRosterPreview | null; disabled: boolean;
  onChange: (preview: RegistrationRosterPreview | null) => void; onBusyChange: (busy: boolean) => void;
}) {
  const id = useId(); const request = useRef(0);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const lotCount = value ? new Set(value.roster.animals.flatMap(item => item.lot ? [item.lot] : [])).size : 0;
  useEffect(() => () => {request.current++;}, []);
  async function select(file: File) {
    const attempt = ++request.current;
    setError(''); setBusy(true); onBusyChange(true); onChange(null);
    try {const preview = await parseRegistrationRoster(file); if (request.current === attempt) onChange(preview);}
    catch (err) {if (request.current === attempt) setError(err instanceof Error ? err.message : 'Não foi possível ler a lista de animais.');}
    finally {if (request.current === attempt) {setBusy(false); onBusyChange(false);}}
  }
  return <div className="registration-roster-file">
    <label className="registration-roster-file__pick" htmlFor={id} aria-disabled={disabled || busy}>
      <SpreadsheetIcon size={25} /><span><strong>{busy ? 'Lendo animais…' : value ? value.roster.sourceFileName : 'Selecionar lista de animais'}</strong><small>CSV ou Excel · brinco e lote opcional</small></span>
      <input id={id} type="file" accept=".csv,.xlsx,.xls" disabled={disabled || busy} onChange={event => {const file = event.target.files?.[0]; event.target.value = ''; if (file) void select(file);}} />
    </label>
    <div className="registration-roster-file__tools">
      <button type="button" className="registration-roster-template" disabled={disabled || busy} onClick={() => {try {downloadRegistrationRosterTemplate();} catch {setError('Não foi possível baixar o modelo. Tente novamente.');}}}><DownloadIcon size={17} />Baixar modelo</button>
      <ContextHelp title="Como preencher o modelo"><p>Baixe o Excel e substitua os três exemplos pelos animais da fazenda, na aba Animais.</p><p>Preencha Animal number com o brinco e Pen com o lote, se houver. Mantenha os cabeçalhos e deixe os demais campos vazios. A aba Como preencher também contém as orientações.</p></ContextHelp>
    </div>
    {value && <div className="registration-roster-file__preview" role="status"><CheckIcon size={17} /><span><strong>{value.roster.animals.length} animais</strong>{lotCount > 0 && ` · ${lotCount} ${lotCount === 1 ? 'lote' : 'lotes'}`}</span></div>}
    {value && (value.duplicateRows > 0 || value.rowsWithTags > 0) && <p className="registration-roster-file__note">{value.duplicateRows > 0 && `${value.duplicateRows} linha(s) repetida(s) unificada(s). `}{value.rowsWithTags > 0 && 'As tags preenchidas no arquivo não serão importadas; os vínculos serão feitos no campo.'}</p>}
    {error && <p className="registration-error" role="alert">{error}</p>}
  </div>;
}
