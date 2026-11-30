import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { animalFarmKey, animalNumberKey, lastAnimalConference, markAnimalFound, saveAnimalWatch } from '../services/animal-watches';
import type { AnimalWatch, AuditRecord } from '../types/domain';
import { CheckIcon, StarIcon } from '../icons/Icons';
import { ContextHelp } from './ContextHelp';

export function AnimalWatchLookup({ farmName, animal, records, onSelectAnimal }: {
  farmName: string; animal: string; records: AuditRecord[]; onSelectAnimal: (animal: string) => void;
}) {
  const watches = useLiveQuery(() => db.animalWatches.where('farmKey').equals(animalFarmKey(farmName)).toArray(), [farmName], []);
  const watch = watches.find(item => item.animal === animalNumberKey(animal));
  const active = watch?.status === 'looking';
  const looking = watches.filter(item => item.status === 'looking');
  const conference = lastAnimalConference(records, animal);
  const [editing, setEditing] = useState<{ animal: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (editing && !dialog.current?.open) dialog.current?.showModal(); }, [Boolean(editing)]);

  async function perform(operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await operation(); setEditing(null); }
    catch { setError('Não foi possível salvar a marcação. Tente novamente.'); }
    finally { setBusy(false); }
  }

  return <>
    {animal ? <section className={`animal-watch-card ${active ? 'is-looking' : ''}`} aria-label={`Marcação do animal ${animal}`}>
      <div className="animal-watch-card__heading"><div><span>BRINCO DO ANIMAL</span><strong>{animal}</strong></div><button type="button" className="animal-watch-star" aria-label={`${active ? 'Editar marcação do' : 'Marcar'} animal ${animal}`} aria-pressed={active} onClick={() => { setError(''); setEditing({ animal, note: watch?.note ?? '' }); }}><StarIcon size={23} fill={active ? 'currentColor' : 'none'} /><span>{active ? 'Procurado' : 'Marcar animal'}</span></button></div>
      <p className="animal-watch-card__conference">{conference ? <><CheckIcon size={16} />Conferido em {new Date(conference.scannedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</> : 'Sem conferência confirmada nesta auditoria.'}</p>
      {active && <div className="animal-watch-card__note"><p>{watch.note || 'Avisar quando este brinco passar na conferência.'}</p><button type="button" disabled={busy} onClick={() => void perform(() => markAnimalFound(watch.id))}><CheckIcon size={16} />Animal encontrado</button></div>}
      {watch?.status === 'found' && <p className="animal-watch-card__found">Marcado como encontrado{watch.foundAt ? ` em ${new Date(watch.foundAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}.</p>}
    </section> : looking.length > 0 && <section className="animal-watch-list" aria-label="Animais procurados"><div><h3><StarIcon size={18} />Animais procurados <span>{looking.length}</span></h3><ContextHelp title="Animais procurados"><p>A estrela marca o brinco nesta fazenda, independentemente da SmartTag. O aviso aparece ao conferir o brinco informado.</p><p>As marcações ficam salvas neste aparelho, inclusive sem internet. Não alteram os resultados da auditoria.</p></ContextHelp></div>{looking.map(item => <button type="button" key={item.id} onClick={() => onSelectAnimal(item.animal)}><StarIcon size={17} fill="currentColor" /><strong>{item.animal}</strong><span>{item.note || 'Aguardando encontrar'}</span></button>)}</section>}
    {error && !editing && <p className="registration-error" role="alert">{error}</p>}
    {editing && <dialog ref={dialog} className="animal-watch-dialog" aria-labelledby="watch-editor-title" onCancel={event => { if (busy) event.preventDefault(); else setEditing(null); }}>
      <form onSubmit={event => { event.preventDefault(); void perform(() => saveAnimalWatch(farmName, editing.animal, editing.note)); }}>
        <div className="animal-watch-dialog__heading"><StarIcon size={24} /><h2 id="watch-editor-title">Marcar animal {editing.animal}</h2></div>
        <p>O aviso será pelo brinco, mesmo se o colar mudar. A marcação fica salva neste aparelho.</p>
        <label htmlFor="animal-watch-note">Observação opcional</label><textarea id="animal-watch-note" className="text-input" rows={2} placeholder="Ex.: avisar equipe para medicação" disabled={busy} value={editing.note} onChange={event => setEditing({ ...editing, note: event.target.value })} />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button type="submit" className="button button--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar marcação'}</button>
        {watch && watch.animal === animalNumberKey(editing.animal) && <button type="button" className="button button--ghost animal-watch-remove" disabled={busy} onClick={() => void perform(() => db.animalWatches.delete(watch.id))}>Remover marcação</button>}
        <button type="button" className="button button--ghost" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button>
      </form>
    </dialog>}
  </>;
}

export function AnimalWatchAlert({ watch, knownError, busy, onContinue, onCorrect }: {
  watch: AnimalWatch; knownError?: string; busy: boolean;
  onContinue: (found: boolean) => void; onCorrect: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="animal-watch-dialog animal-watch-dialog--alert" aria-labelledby="watch-alert-title" aria-describedby="watch-alert-note" onCancel={event => { event.preventDefault(); if (!busy) onCorrect(); }}>
    <div className="animal-watch-alert__icon"><StarIcon size={32} fill="currentColor" /></div>
    <span className="eyebrow">ANIMAL PROCURADO</span><h2 id="watch-alert-title">Brinco {watch.animal}</h2>
    <p id="watch-alert-note">{watch.note || 'Este animal foi marcado para ser encontrado.'}</p>
    {knownError && <div className="animal-watch-alert__error">{knownError}</div>}
    <div className="animal-watch-alert__actions"><button type="button" className="button button--primary" disabled={busy} onClick={() => onContinue(true)}><CheckIcon size={18} />Animal encontrado e continuar</button><button type="button" className="button button--secondary" disabled={busy} onClick={() => onContinue(false)}>Continuar e manter aviso</button><button type="button" className="button button--ghost" disabled={busy} onClick={onCorrect}>Corrigir brinco</button></div>
  </dialog>;
}
