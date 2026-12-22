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
  const [review, setReview] = useState<RegistrationRosterPreview | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = value ?? review;
  const lotCount = value ? new Set(value.roster.animals.flatMap(item => item.lot ? [item.lot] : [])).size : 0;
  useEffect(() => () => {request.current++;}, []);
  async function select(file: File) {
    const attempt = ++request.current;
    setError(''); setReview(null); setBusy(true); onBusyChange(true); onChange(null);
    try {
      const preview = await parseRegistrationRoster(file);
      if (request.current === attempt) {
        if (preview.issues.length) setReview(preview);
        else onChange(preview);
      }
    }
    catch (err) {if (request.current === attempt) setError(err instanceof Error ? err.message : 'Não foi possível ler a lista de animais.');}
    finally {if (request.current === attempt) {setBusy(false); onBusyChange(false);}}
  }
  return <div className="registration-roster-file">
    <label className="registration-roster-file__pick" htmlFor={id} aria-disabled={disabled || busy}>
      <SpreadsheetIcon size={25} /><span><strong>{busy ? 'Lendo animais…' : selected ? selected.roster.sourceFileName : 'Selecionar lista de animais'}</strong><small>CSV ou Excel · brinco e lote opcional</small></span>
      <input ref={input} id={id} type="file" accept=".csv,.xlsx,.xls,.txt,.tsv,text/csv,text/plain,text/tab-separated-values,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream" disabled={disabled || busy} onChange={event => {const input = event.currentTarget; const file = input.files?.[0]; if (file) void select(file).finally(() => {input.value = '';});}} />
    </label>
    <div className="registration-roster-file__tools">
      <button type="button" className="registration-roster-template" disabled={disabled || busy} onClick={() => {try {downloadRegistrationRosterTemplate();} catch {setError('Não foi possível baixar o modelo. Tente novamente.');}}}><DownloadIcon size={17} />Baixar modelo</button>
      <ContextHelp title="Como preencher o modelo"><p>Baixe o Excel e substitua os três exemplos pelos animais da fazenda, na aba Animais.</p><p>Preencha Animal number com o brinco e Pen com o lote, se houver. Mantenha os cabeçalhos e deixe os demais campos vazios. A aba Como preencher também contém as orientações.</p><p>No celular, salve o documento recebido pelo WhatsApp em Downloads ou Arquivos e selecione essa cópia. CSV e Excel são reconhecidos pelo conteúdo; não é necessário trocar a extensão do nome.</p></ContextHelp>
    </div>
    {review && <div className="registration-roster-review" role="alert">
      <strong>{review.roster.animals.length ? `${review.roster.animals.length} animais válidos · ${review.issues.length} ${review.issues.length === 1 ? 'linha com erro' : 'linhas com erro'}` : 'Nenhum brinco válido'}</strong>
      <p>{review.roster.animals.length ? 'Deseja ignorar os erros e continuar somente com os válidos?' : 'Corrija a planilha e selecione o arquivo novamente.'}</p>
      <RosterIssues issues={review.issues} />
      {review.roster.animals.length > 0 && <button type="button" className="button button--primary button--full" disabled={disabled || busy} onClick={() => {if (disabled || busy) return; onChange(review); setReview(null);}}>Ignorar erros e continuar</button>}
      <button type="button" className="registration-roster-review__replace" disabled={disabled || busy} onClick={() => input.current?.click()}>Escolher outra planilha</button>
    </div>}
    {value && <div className="registration-roster-file__preview" role="status"><CheckIcon size={17} /><span><strong>{value.roster.animals.length} animais</strong>{lotCount > 0 && ` · ${lotCount} ${lotCount === 1 ? 'lote' : 'lotes'}`}</span></div>}
    {value && value.issues.length > 0 && <div className="registration-roster-ignored"><span>{value.issues.length} {value.issues.length === 1 ? 'linha ignorada' : 'linhas ignoradas'} por confirmação</span><RosterIssues issues={value.issues} /></div>}
    {value && (value.duplicateRows > 0 || value.rowsWithTags > 0) && <p className="registration-roster-file__note">{value.duplicateRows > 0 && `${value.duplicateRows} linha(s) repetida(s) unificada(s). `}{value.rowsWithTags > 0 && 'As tags preenchidas no arquivo não serão importadas; os vínculos serão feitos no campo.'}</p>}
    {error && <p className="registration-error" role="alert">{error}</p>}
  </div>;
}

function RosterIssues({issues}: {issues: RegistrationRosterPreview['issues']}) {
  return <details className="registration-roster-issues"><summary>Ver linhas com erro ({issues.length})</summary><ul>{issues.map(issue => <li key={issue.row}><strong>Linha {issue.row}{issue.animal && ` · ${issue.animal.length > 80 ? `${issue.animal.slice(0, 80)}…` : issue.animal}`}</strong><span>{issue.reason}</span></li>)}</ul></details>;
}
