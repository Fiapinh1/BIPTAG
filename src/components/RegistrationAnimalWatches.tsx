import {useEffect, useId, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../db/db';
import {animalFarmKey, animalNumberKey, markAnimalFound, saveAnimalWatch} from '../services/animal-watches';
import type {AnimalWatch} from '../types/domain';
import type {RegisteredTag} from '../types/registration';
import {CheckIcon, StarIcon} from '../icons/Icons';
import {ContextHelp} from './ContextHelp';

export function RegistrationAnimalWatches({farmName, disabled, onOpenChange}: {
  farmName: string; disabled: boolean; onOpenChange: (open: boolean) => void;
}) {
  const watches = useLiveQuery(() => db.animalWatches.where('farmKey').equals(animalFarmKey(farmName)).toArray(), [farmName], []);
  const [open, setOpen] = useState(false);
  const [animal, setAnimal] = useState(''); const [note, setNote] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const locked = useRef(false); const dialog = useRef<HTMLDialogElement>(null); const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const looking = watches.filter(watch => watch.status === 'looking');
  const selected = watches.find(watch => watch.animal === animalNumberKey(animal));
  function changeOpen(next: boolean) {if (locked.current) return; onOpenChange(next); setOpen(next); setError('');}
  useEffect(() => {if (open && !dialog.current?.open) dialog.current?.showModal();}, [open]);
  async function perform(work: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try {await work(); setAnimal(''); setNote(''); input.current?.focus();}
    catch {setError('Não foi possível salvar a marcação. Tente novamente.');}
    finally {locked.current = false; setBusy(false);}
  }
  function edit(watch: AnimalWatch) {setAnimal(watch.animal); setNote(watch.note ?? ''); setError(''); input.current?.focus();}
  return <>
    <button className={`registration-watch-trigger${looking.length ? ' has-watches' : ''}`} type="button" aria-label="Animais procurados" title="Marcar brinco para localizar" aria-haspopup="dialog" disabled={disabled} onClick={() => changeOpen(true)}>
      <StarIcon size={21} fill={looking.length ? 'currentColor' : 'none'} />{looking.length > 0 && <span>{looking.length}</span>}
    </button>
    {open && <dialog ref={dialog} className="animal-watch-dialog registration-watch-manager" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); changeOpen(false);}}>
      <div className="registration-watch-manager__heading"><h2 id={`${id}-title`}>Animais procurados</h2><button type="button" className="app-modal__close" aria-label="Fechar animais procurados" disabled={busy} onClick={() => changeOpen(false)}>×</button></div>
      <div className="registration-watch-manager__farm"><span>{farmName}</span><ContextHelp title="Procurar pelo brinco"><p>Marque um brinco mesmo antes de cadastrar a primeira tag. O aviso aparece quando esse animal for cadastrado nesta fazenda, independentemente da SmartTag.</p><p>A estrela usa as mesmas marcações da auditoria e funciona offline. O animal só é marcado como encontrado quando você confirma.</p></ContextHelp></div>
      <form onSubmit={event => {event.preventDefault(); void perform(() => saveAnimalWatch(farmName, animal, note));}}>
        <label htmlFor={`${id}-animal`}>Número do brinco</label><input ref={input} id={`${id}-animal`} className="text-input" inputMode="numeric" pattern="[0-9A-Za-z_-]+" maxLength={30} required autoComplete="off" placeholder="Ex.: 751" disabled={busy} value={animal} onChange={event => setAnimal(event.target.value.replace(/[^0-9a-z_-]/gi, ''))} />
        <label htmlFor={`${id}-note`}>Observação opcional</label><textarea id={`${id}-note`} className="text-input" rows={2} placeholder="Ex.: avisar a equipe" disabled={busy} value={note} onChange={event => setNote(event.target.value)} />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="button button--primary" disabled={busy || !animal.trim()} type="submit"><StarIcon size={18} />{busy ? 'Salvando…' : selected?.status === 'looking' ? 'Salvar marcação' : 'Marcar animal'}</button>
        {selected && <button className="button button--ghost animal-watch-remove" type="button" disabled={busy} onClick={() => void perform(() => db.animalWatches.delete(selected.id))}>Remover marcação</button>}
      </form>
      <div className="registration-watch-manager__list" aria-label="Brincos procurados">{looking.length ? looking.map(watch => <button type="button" key={watch.id} disabled={busy} onClick={() => edit(watch)} aria-label={`Editar marcação do brinco ${watch.animal}`}><StarIcon size={17} fill="currentColor" /><strong>{watch.animal}</strong><span>{watch.note || 'Aguardando localizar'}</span></button>) : <p>Nenhum brinco marcado.</p>}</div>
      {watches.some(watch => watch.status === 'found') && <details className="registration-watch-manager__found"><summary>Encontrados</summary>{watches.filter(watch => watch.status === 'found').map(watch => <button key={watch.id} type="button" disabled={busy} onClick={() => edit(watch)}><CheckIcon size={16} />Brinco {watch.animal}<span>Marcar novamente</span></button>)}</details>}
    </dialog>}
  </>;
}

export function RegistrationWatchFound({watch, record, onDismiss, onCorrect}: {
  watch: AnimalWatch; record: RegisteredTag; onDismiss: () => void; onCorrect: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null); const locked = useRef(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const id = useId();
  useEffect(() => {if (!dialog.current?.open) dialog.current?.showModal();}, []);
  async function found() {
    if (locked.current) return; locked.current = true; setBusy(true); setError('');
    try {await markAnimalFound(watch.id); onDismiss();}
    catch {setError('Não foi possível atualizar a marcação. O cadastro está salvo.');}
    finally {locked.current = false; setBusy(false);}
  }
  return <dialog ref={dialog} className="animal-watch-dialog animal-watch-dialog--alert" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); if (!busy) onDismiss();}}>
    <div className="animal-watch-alert__icon"><StarIcon size={32} fill="currentColor" /></div><span className="eyebrow">ANIMAL PROCURADO</span><h2 id={`${id}-title`}>Brinco {watch.animal}</h2>
    <p>{watch.note || 'Este animal foi marcado para ser encontrado.'}</p><p className="registration-watch-receipt"><CheckIcon size={16} />Cadastro salvo · {record.tagNumber}</p>
    {error && <p className="registration-error" role="alert">{error}</p>}
    <div className="animal-watch-alert__actions"><button className="button button--primary" type="button" disabled={busy} onClick={() => void found()}><CheckIcon size={18} />Animal encontrado</button><button className="button button--secondary" type="button" disabled={busy} onClick={onDismiss}>Manter aviso</button><button className="button button--ghost" type="button" disabled={busy} onClick={onCorrect}>Corrigir cadastro</button></div>
  </dialog>;
}
