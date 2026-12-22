import {useEffect, useId, useRef, useState} from 'react';
import type {RegistrationFarm} from '../types/registration';
import {renameRegistrationFarm} from '../services/tag-registration';
import {CheckIcon} from '../icons/Icons';
import {ContextHelp} from './ContextHelp';

export function RegistrationFarmRename({farm, onClose}: {farm: RegistrationFarm; onClose: () => void}) {
  const [name, setName] = useState(farm.name); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null); const lock = useRef(false); const id = useId();
  const clean = name.trim().replace(/\s+/g, ' ');
  useEffect(() => {if (!dialog.current?.open) dialog.current?.showModal();}, []);
  async function save() {
    if (lock.current || !clean || clean === farm.name) return;
    lock.current = true; setBusy(true); setError('');
    try {await renameRegistrationFarm({id: farm.id, expectedUpdatedAt: farm.updatedAt, name}); onClose();}
    catch (err) {setError(err instanceof Error ? err.message : 'Não foi possível renomear. Tente novamente.');}
    finally {lock.current = false; setBusy(false);}
  }
  return <dialog ref={dialog} className="animal-watch-dialog registration-rename-dialog" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); if (!lock.current) onClose();}}>
    <form onSubmit={event => {event.preventDefault(); void save();}}>
      <div className="registration-roster-dialog__heading"><h2 id={`${id}-title`}>Renomear fazenda</h2><button type="button" className="app-modal__close" aria-label="Fechar renomeação" disabled={busy} onClick={onClose}>×</button></div>
      <div className="registration-rename-label"><label htmlFor={`${id}-name`}>Nome da fazenda</label><ContextHelp title="Renomear a fazenda"><p>A lista de animais, as tags, o padrão manual e os cadastros são preservados. Os avisos de brincos acompanham o novo nome, mantendo os originais disponíveis para auditorias anteriores.</p></ContextHelp></div>
      <input id={`${id}-name`} className="text-input" type="text" autoFocus autoComplete="off" required maxLength={100} value={name} disabled={busy} onChange={event => {setName(event.target.value); setError('');}} />
      {error && <p className="registration-error" role="alert">{error}</p>}
      <button type="submit" className="button button--primary" disabled={busy || !clean || clean === farm.name}><CheckIcon size={18} />{busy ? 'Salvando…' : 'Salvar nome'}</button>
      <button type="button" className="button button--ghost" disabled={busy} onClick={onClose}>Cancelar</button>
    </form>
  </dialog>;
}
