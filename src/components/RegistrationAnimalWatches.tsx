import {useEffect, useId, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../db/db';
import {animalFarmKey, animalNumberKey, markAnimalFound, saveAnimalWatch} from '../services/animal-watches';
import type {AnimalWatch, AnimalWatchPurpose} from '../types/domain';
import {animalWatchPurpose, isActiveAnimalWatch, preventsCollar} from '../services/animal-watch-purpose';
import {CheckIcon, StarIcon} from '../icons/Icons';
import {ContextHelp} from './ContextHelp';
import {AnimalWatchPurposePicker} from './AnimalWatchPurposePicker';

export function RegistrationAnimalWatches({farmName, disabled, onOpenChange}: {
  farmName: string; disabled: boolean; onOpenChange: (open: boolean) => void;
}) {
  const watches = useLiveQuery(() => db.animalWatches.where('farmKey').equals(animalFarmKey(farmName)).toArray(), [farmName], []);
  const [open, setOpen] = useState(false);
  const [animal, setAnimal] = useState(''); const [note, setNote] = useState('');
  const [purpose, setPurpose] = useState<AnimalWatchPurpose>('locate');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const locked = useRef(false); const dialog = useRef<HTMLDialogElement>(null); const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const looking = watches.filter(isActiveAnimalWatch);
  const selected = watches.find(watch => watch.animal === animalNumberKey(animal));
  function changeOpen(next: boolean) {if (locked.current) return; onOpenChange(next); setOpen(next); setError('');}
  useEffect(() => {if (open && !dialog.current?.open) dialog.current?.showModal();}, [open]);
  async function perform(work: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try {await work(); setAnimal(''); setNote(''); setPurpose('locate'); input.current?.focus();}
    catch {setError('Não foi possível salvar a marcação. Tente novamente.');}
    finally {locked.current = false; setBusy(false);}
  }
  function edit(watch: AnimalWatch) {setAnimal(watch.animal); setNote(watch.note ?? ''); setPurpose(animalWatchPurpose(watch)); setError(''); input.current?.focus();}
  function changeAnimal(value: string) {
    const next = value.replace(/[^0-9a-z_-]/gi, '');
    setAnimal(next);
    const existing = watches.find(watch => watch.animal === animalNumberKey(next));
    setPurpose(animalWatchPurpose(existing)); setNote(existing?.note ?? '');
  }
  return <>
    <button className={`registration-watch-trigger${looking.length ? ' has-watches' : ''}`} type="button" aria-label="Marcações de animais" title="Marcar animal" aria-haspopup="dialog" disabled={disabled} onClick={() => changeOpen(true)}>
      <StarIcon size={21} fill={looking.length ? 'currentColor' : 'none'} />{looking.length > 0 && <span>{looking.length}</span>}
    </button>
    {open && <dialog ref={dialog} className="animal-watch-dialog registration-watch-manager" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); changeOpen(false);}}>
      <div className="registration-watch-manager__heading"><h2 id={`${id}-title`}>Marcações de animais</h2><button type="button" className="app-modal__close" aria-label="Fechar marcações de animais" disabled={busy} onClick={() => changeOpen(false)}>×</button></div>
      <div className="registration-watch-manager__farm"><span>{farmName}</span><ContextHelp title="Marcar pelo brinco"><p>Localizar animal avisa antes de salvar. Confirme que encontrou ou mantenha o aviso para continuar o cadastro.</p><p>Não colocar colar impede novos vínculos com esse brinco. Informe outro brinco para aproveitar a tag lida no próximo animal. A restrição continua até você alterar a finalidade ou remover a marcação.</p><p>Funciona com ou sem planilha, inclusive offline. Marcações antigas continuam como Localizar animal. Nenhum vínculo já salvo é excluído ao marcar.</p></ContextHelp></div>
      <form onSubmit={event => {event.preventDefault(); void perform(() => saveAnimalWatch(farmName, animal, note, purpose));}}>
        <label htmlFor={`${id}-animal`}>Número do brinco</label><input ref={input} id={`${id}-animal`} className="text-input" inputMode="numeric" pattern="[0-9A-Za-z_-]+" maxLength={30} required autoComplete="off" placeholder="Ex.: 751" disabled={busy} value={animal} onChange={event => changeAnimal(event.target.value)} />
        <AnimalWatchPurposePicker value={purpose} disabled={busy} onChange={setPurpose} />
        <label htmlFor={`${id}-note`}>Observação opcional</label><textarea id={`${id}-note`} className="text-input" rows={2} placeholder="Ex.: avisar a equipe" disabled={busy} value={note} onChange={event => setNote(event.target.value)} />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="button button--primary" disabled={busy || !animal.trim()} type="submit"><StarIcon size={18} />{busy ? 'Salvando…' : selected ? 'Salvar marcação' : 'Marcar animal'}</button>
        {selected && <button className="button button--ghost animal-watch-remove" type="button" disabled={busy} onClick={() => void perform(() => db.animalWatches.delete(selected.id))}>Remover marcação</button>}
      </form>
      <div className="registration-watch-manager__list" aria-label="Brincos marcados">{looking.length ? looking.map(watch => <button type="button" key={watch.id} disabled={busy} onClick={() => edit(watch)} aria-label={`Editar marcação do brinco ${watch.animal}`}><StarIcon size={17} fill="currentColor" /><strong>{watch.animal}</strong><span>{preventsCollar(watch) ? 'Não colocar colar' : 'Localizar animal'}{watch.note ? ` · ${watch.note}` : ''}</span></button>) : <p>Nenhum brinco marcado.</p>}</div>
      {watches.some(watch => !isActiveAnimalWatch(watch)) && <details className="registration-watch-manager__found"><summary>Encontrados</summary>{watches.filter(watch => !isActiveAnimalWatch(watch)).map(watch => <button key={watch.id} type="button" disabled={busy} onClick={() => edit(watch)}><CheckIcon size={16} />Brinco {watch.animal}<span>Marcar novamente</span></button>)}</details>}
    </dialog>}
  </>;
}

export function RegistrationWatchNotice({watch, acknowledged, disabled, onAcknowledge, onOtherAnimal}: {
  watch: AnimalWatch; acknowledged: boolean; disabled: boolean; onAcknowledge: () => void; onOtherAnimal: () => void;
}) {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const blocked = preventsCollar(watch);
  async function found() {
    if (locked.current) return; locked.current = true; setBusy(true); setError('');
    try {await markAnimalFound(watch.id); onAcknowledge();}
    catch {setError('Não foi possível atualizar a marcação. Tente novamente.');}
    finally {locked.current = false; setBusy(false);}
  }
  return <aside className={`registration-watch-notice${blocked ? ' is-blocked' : ''}`} aria-label={`Marcação do brinco ${watch.animal}`}>
    <div className="registration-watch-notice__message" role={acknowledged ? 'status' : 'alert'}><StarIcon size={20} fill="currentColor" /><div><strong>{blocked ? 'Não colocar colar' : acknowledged ? 'Aviso confirmado' : 'Animal procurado'} · Brinco {watch.animal}</strong><p>{blocked ? 'Vínculo bloqueado. A tag continua disponível para outro animal.' : acknowledged ? 'Você pode continuar o cadastro.' : 'Avise a equipe antes de continuar.'}</p>{watch.note && <p>{watch.note}</p>}</div></div>
    {error && <p className="registration-error" role="alert">{error}</p>}
    <div className="registration-watch-notice__actions">
      {!blocked && !acknowledged && <><button type="button" disabled={disabled || busy} onClick={() => void found()}><CheckIcon size={16} />Animal encontrado</button><button type="button" disabled={disabled || busy} onClick={onAcknowledge}>Manter aviso</button></>}
      <button type="button" disabled={disabled || busy} onClick={onOtherAnimal}>Informar outro brinco</button>
    </div>
  </aside>;
}
