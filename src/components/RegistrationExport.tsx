import {useEffect, useId, useRef, useState} from 'react';
import type {RegisteredTag, RegistrationFarm} from '../types/registration';
import {exportRegistrationCsv, exportRegistrationWorkbook, REGISTRATION_CSV_TAG_FIELDS, type RegistrationCsvTagField} from '../services/registration-export';
import {ChevronRightIcon, DownloadIcon} from '../icons/Icons';

export function RegistrationExport({farm, records, disabled}: {
  farm: RegistrationFarm; records: RegisteredTag[]; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<'choose' | 'csv'>('choose');
  const [tagField, setTagField] = useState<RegistrationCsvTagField>('TAG1');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  function download(kind: 'excel' | 'csv') {
    if (disabled || !records.length) return;
    try {
      if (kind === 'excel') exportRegistrationWorkbook(farm, records);
      else exportRegistrationCsv(farm, records, tagField);
      setOpen(false);
    } catch {setError('Não foi possível exportar. Tente novamente.');}
  }
  return <>
    <button type="button" className="registration-icon-button" aria-label="Exportar cadastros" aria-haspopup="dialog" disabled={disabled || !records.length} onClick={() => {setFormat('choose'); setTagField('TAG1'); setError(''); setOpen(true);}}><DownloadIcon size={20} /><span>Exportar</span></button>
    <dialog ref={dialog} className="registration-export-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-summary`} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}>
      <div className="registration-export-dialog__heading"><h2 id={`${id}-title`}>{format === 'csv' ? 'Exportar CSV' : 'Exportar cadastros'}</h2><button type="button" className="app-modal__close" aria-label="Fechar exportação" onClick={() => setOpen(false)}>×</button></div>
      <p id={`${id}-summary`} className="registration-export-dialog__summary">{farm.name} · {records.length} {records.length === 1 ? 'vínculo' : 'vínculos'}</p>
      {format === 'choose' ? <div className="registration-export-formats">
        <button type="button" aria-label="Exportar cadastros em Excel" disabled={disabled || !records.length} onClick={() => download('excel')}><DownloadIcon size={22} /><span><strong>Excel (.xlsx)</strong><small>Planilha de cadastros</small></span><ChevronRightIcon size={20} /></button>
        <button type="button" aria-label="Exportar cadastros em CSV" disabled={disabled || !records.length} onClick={() => {setFormat('csv'); setError('');}}><DownloadIcon size={22} /><span><strong>CSV (.csv)</strong><small>Modelo de importação</small></span><ChevronRightIcon size={20} /></button>
      </div> : <form onSubmit={event => {event.preventDefault(); download('csv');}}>
        <fieldset><legend>Em qual campo deve aparecer a SmartTag?</legend><div className="registration-export-slots">{REGISTRATION_CSV_TAG_FIELDS.map(field => <label key={field}><input type="radio" name={`${id}-tag-field`} value={field} checked={tagField === field} onChange={() => setTagField(field)} /><span>{field}</span></label>)}</div></fieldset>
        <p className="registration-export-dialog__hint">Brinco em Animal number. Demais campos vazios, com todos os cabeçalhos do modelo.</p>
        <button className="button button--primary button--full" type="submit" disabled={disabled || !records.length}><DownloadIcon size={19} />Baixar CSV</button>
        <button className="button button--ghost button--full" type="button" onClick={() => {setFormat('choose'); setError('');}}>Escolher outro formato</button>
      </form>}
      {error && <p className="registration-error" role="alert">{error}</p>}
    </dialog>
  </>;
}
