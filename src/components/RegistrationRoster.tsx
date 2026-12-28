import {useEffect, useId, useMemo, useRef, useState} from 'react';
import type {RegisteredTag, RegistrationFarm, RegistrationNewAnimalConfirmation} from '../types/registration';
import {attachRegistrationRoster} from '../services/tag-registration';
import {registrationLotLabel, registrationRosterProgress, type RegistrationRosterPreview} from '../services/registration-roster';
import {CheckIcon, CowIcon, PlusIcon, SpreadsheetIcon, TagIcon, TrashIcon} from '../icons/Icons';
import {RegistrationRosterFile} from './RegistrationRosterFile';
import {ContextHelp} from './ContextHelp';
import type {AnimalWatch} from '../types/domain';
import {preventsCollar} from '../services/animal-watch-purpose';

export function RegistrationRosterSummary({farm, records, adding, disabled, onOpenChange, onShowList}: {
  farm: RegistrationFarm; records: RegisteredTag[]; adding: boolean; disabled: boolean;
  onOpenChange: (open: boolean) => void; onShowList: () => void;
}) {
  const [open, setOpen] = useState(false); const [preview, setPreview] = useState<RegistrationRosterPreview | null>(null);
  const [reading, setReading] = useState(false); const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null); const lock = useRef(false); const id = useId();
  const roster = farm.animalRoster;
  useEffect(() => {if (open && !dialog.current?.open) dialog.current?.showModal();}, [open]);
  function changeOpen(next: boolean) {if (lock.current || reading) return; onOpenChange(next); setOpen(next); if (next) {setPreview(null); setError('');}}
  async function attach() {
    if (!preview || lock.current || reading || disabled) return;
    lock.current = true; setSaving(true); setError('');
    try {await attachRegistrationRoster(farm.id, farm.updatedAt, preview.roster); onOpenChange(false); setOpen(false);}
    catch (err) {setError(err instanceof Error ? err.message : 'Não foi possível salvar a lista. Tente novamente.');}
    finally {lock.current = false; setSaving(false);}
  }
  if (roster) {
    const progress = registrationRosterProgress(roster, records);
    return <section className="registration-roster-progress" aria-label="Progresso da lista de animais">
      <div><button type="button" onClick={onShowList} disabled={disabled}><SpreadsheetIcon size={17} /><span><strong>{progress.matched} de {progress.total}</strong> com tag</span></button>{progress.added > 0 && <small>+{progress.added} {progress.added === 1 ? 'novo' : 'novos'}</small>}<ContextHelp title="Lista de animais"><p>{roster.sourceFileName}</p><p>{progress.remaining} animais da lista ainda sem tag. Brincos confirmados fora da listagem aparecem separadamente como novos animais.</p><p>O lote mostrado pertence ao brinco informado. A lista não substitui vínculos existentes nem importa tags do arquivo. Lista, lotes e cadastros são salvos no aparelho e incluídos nos backups existentes.</p></ContextHelp></div>
      <progress max={progress.total} value={progress.matched} aria-label="Animais da lista com tag" />
    </section>;
  }
  if (adding) return null;
  return <>
    <button type="button" className="registration-roster-import" aria-haspopup="dialog" disabled={disabled} onClick={() => changeOpen(true)}><SpreadsheetIcon size={19} />Usar lista de animais<PlusIcon size={17} /></button>
    {open && <dialog ref={dialog} className="animal-watch-dialog registration-roster-dialog" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); changeOpen(false);}}>
      <div className="registration-roster-dialog__heading"><h2 id={`${id}-title`}>Lista de animais</h2><button type="button" className="app-modal__close" aria-label="Fechar importação" disabled={reading || saving} onClick={() => changeOpen(false)}>×</button></div>
      <p>{farm.name}</p><RegistrationRosterFile value={preview} disabled={saving} onChange={setPreview} onBusyChange={setReading} />
      {error && <p className="registration-error" role="alert">{error}</p>}
      <button type="button" className="button button--primary" disabled={!preview || reading || saving} onClick={() => void attach()}>{saving ? 'Salvando…' : 'Usar esta lista'}</button>
    </dialog>}
  </>;
}

export function RegistrationAnimalMatch({farm, animal}: {farm: RegistrationFarm; animal: string}) {
  if (!farm.animalRoster || !animal.trim()) return null;
  const match = farm.animalRoster.animals.find(item => item.animal === animal.trim());
  return <div className={`registration-animal-match${match ? '' : ' is-new'}`} role="status">
    {match ? <CheckIcon size={16} /> : <PlusIcon size={16} />}<span>{match ? 'Na listagem' : 'Fora da listagem'}</span>
    {match?.lot && <small aria-label={`Lote do animal: ${match.lot}`}>{registrationLotLabel(match.lot)}</small>}
  </div>;
}

export function RegistrationNewAnimal({confirmation, tagNumber, busy, onConfirm, onCorrect}: {
  confirmation: RegistrationNewAnimalConfirmation; tagNumber: string; busy: boolean;
  onConfirm: () => void; onCorrect: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => {if (!dialog.current?.open) dialog.current?.showModal();}, []);
  return <dialog ref={dialog} className="animal-watch-dialog registration-roster-dialog" aria-labelledby={`${id}-title`} onCancel={event => {event.preventDefault(); if (!busy) onCorrect();}}>
    <div className="registration-new-animal-icon"><CowIcon size={30} /></div><h2 id={`${id}-title`}>Brinco não está na listagem</h2>
    <div className="registration-new-animal-pair"><strong>Brinco {confirmation.animal}</strong><span>SmartTag {tagNumber}</span></div>
    <p>Confirme para adicionar este animal à fazenda.</p>
    <button type="button" className="button button--primary" disabled={busy} onClick={onConfirm}>{busy ? 'Salvando…' : 'Cadastrar novo animal'}</button>
    <button type="button" className="button button--ghost" disabled={busy} onClick={onCorrect}>Corrigir brinco</button>
  </dialog>;
}

export function RegistrationRosterList({farm, records, watches, query, disabled, onAdd, onCorrect, onDelete}: {
  farm: RegistrationFarm; records: RegisteredTag[]; watches: AnimalWatch[]; query: string; disabled: boolean;
  onAdd: (animal: string) => void; onCorrect: (record: RegisteredTag) => void; onDelete: (record: RegisteredTag) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'pending'>('all');
  const animals = useMemo(() => {
    const registered = new Map(records.map(record => [record.animal, record]));
    const expected = new Set(farm.animalRoster!.animals.map(item => item.animal));
    return [...farm.animalRoster!.animals.map(item => ({...item, record: registered.get(item.animal), added: false})),
      ...records.filter(record => !expected.has(record.animal)).map(record => ({animal: record.animal, lot: null, record, added: true}))];
  }, [farm.animalRoster, records]);
  const term = query.trim().toLocaleLowerCase('pt-BR');
  const filtered = animals.filter(item => (filter === 'all' || !item.record) && (!term || item.animal.includes(term) || item.record?.tagNumber.includes(term) || item.lot?.toLocaleLowerCase('pt-BR').includes(term)));
  const pending = animals.filter(item => !item.record).length;
  const excluded = new Set(watches.filter(preventsCollar).map(watch => watch.animal));
  return <>
    <div className="registration-roster-filters" role="group" aria-label="Filtrar animais"><button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos <span>{animals.length}</span></button><button type="button" aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>Sem tag <span>{pending}</span></button></div>
    {filtered.length ? <ul className="registration-records registration-roster-records">{filtered.map(item => <li key={item.animal}>
      <span className="registration-record-animal"><CowIcon size={20} /><span><small>{item.added ? 'NOVO ANIMAL' : 'ANIMAL'}</small><strong>{item.animal}</strong></span></span>
      <div className="registration-record-actions">{item.record ? <><button type="button" disabled={disabled} onClick={() => onCorrect(item.record!)}>Corrigir</button><button type="button" disabled={disabled} onClick={() => onDelete(item.record!)} aria-label={`Excluir vínculo do animal ${item.animal}`}><TrashIcon size={18} /></button></> : !excluded.has(item.animal) && <button type="button" disabled={disabled} onClick={() => onAdd(item.animal)} aria-label={`Cadastrar tag do animal ${item.animal}`}><PlusIcon size={17} />Tag</button>}</div>
      <div className={`registration-record-tag${item.record ? '' : ' is-pending'}`}><TagIcon size={16} /><span>{item.record?.tagNumber ?? 'Sem tag'}</span></div>
      {excluded.has(item.animal) && <small className="registration-no-collar-label">Não colocar colar</small>}
      {item.lot && <small className="registration-roster-lot">{registrationLotLabel(item.lot)}</small>}
    </li>)}</ul> : <div className="registration-roster-empty"><CheckIcon size={24} /><p>{term ? 'Nenhum animal encontrado.' : 'Todos os animais da lista possuem tag.'}</p></div>}
  </>;
}
