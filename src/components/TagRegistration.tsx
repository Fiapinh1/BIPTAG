import { useEffect, useRef, useState, type RefObject } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { HHR5000Reader } from '../hooks/useHHR5000';
import type { RegisteredTag, RegistrationFarm, RegistrationNewAnimalConfirmation } from '../types/registration';
import { createRegistrationFarm, deleteRegisteredTag, deleteRegistrationFarm, registrationTagError, saveRegisteredTag, RegistrationAnimalNotListedError } from '../services/tag-registration';
import { RegistrationExport } from './RegistrationExport';
import { isWebNfcSupported, startNfcReader } from '../services/nfc';
import { describeReaderError } from '../services/reader-access';
import { feedbackCorrect, feedbackWarning } from '../services/feedback';
import { scrollPageToTop } from '../services/page-scroll';
import { ArrowLeftIcon, CheckIcon, ChevronRightIcon, CowIcon, FarmIcon, KeyboardIcon, PencilIcon, PlusIcon, SearchIcon, SwapIcon, TagIcon, TrashIcon } from '../icons/Icons';
import { HHR5000Connector } from './HHR5000Connector';
import { RegistrationManualTag } from './RegistrationManualTag';
import { ContextHelp } from './ContextHelp';
import { BluetoothAuditStandby } from './BluetoothAuditStandby';
import { NfcAuditStandby, NfcReaderHelp } from './NfcAuditStandby';
import { RegistrationReadModePicker, type RegistrationReadMode } from './RegistrationReadModePicker';
import { bluetoothReadingAlert } from '../presentation/bluetooth-feedback';
import { HHR5000Icon } from './HHR5000Icon';
import { NfcReaderIcon } from './NfcReaderIcon';
import { nfcFeedback } from '../presentation/nfc-feedback';
import {ProfileIllustration} from './ProfileIllustration';
import type {ProfileAvatarOption} from '../config/avatars';
import {RegistrationAnimalWatches, RegistrationWatchNotice} from './RegistrationAnimalWatches';
import {animalFarmKey, getAnimalWatch} from '../services/animal-watches';
import {animalWatchConfirmationKey, isActiveAnimalWatch, preventsCollar} from '../services/animal-watch-purpose';
import {RegistrationRosterFile} from './RegistrationRosterFile';
import {RegistrationRosterSummary, RegistrationRosterList, RegistrationAnimalMatch, RegistrationNewAnimal} from './RegistrationRoster';
import type {RegistrationRosterPreview} from '../services/registration-roster';
import {RegistrationFarmRename} from './RegistrationFarmRename';

export function RegistrationDirectory({ onOpen, onDelete, busy }: {
  onOpen: (id: string) => void;
  onDelete: (farm: RegistrationFarm, count: number) => void;
  busy: boolean;
}) {
  const farms = useLiveQuery(() => db.registrationFarms.orderBy('updatedAt').reverse().toArray(), [], []);
  const tags = useLiveQuery(() => db.registeredTags.toArray(), [], []);
  const [renaming, setRenaming] = useState<RegistrationFarm | null>(null);
  const countByFarm = new Map<string, number>();
  tags.forEach((tag) => countByFarm.set(tag.farmId, (countByFarm.get(tag.farmId) ?? 0) + 1));
  if (!farms.length) return null;
  return <section className="registration-directory" aria-labelledby="registration-directory-title">
    <div className="registration-section-heading"><h2 id="registration-directory-title">Cadastros de tags</h2><ContextHelp title="Cadastros salvos"><p>Abra a fazenda para continuar. Use o lápis para renomear ou a lixeira para excluir o cadastro da fazenda e seus vínculos.</p></ContextHelp></div>
    <ul>{farms.map((farm) => <li key={farm.id}><button className="registration-farm-open" disabled={busy} onClick={() => onOpen(farm.id)}>
      <span className="registration-farm-icon"><TagIcon /></span><span><strong>{farm.name}</strong><small>{countByFarm.get(farm.id) ?? 0} {(countByFarm.get(farm.id) ?? 0) === 1 ? 'animal cadastrado' : 'animais cadastrados'}</small></span><ChevronRightIcon />
    </button><button type="button" className="registration-farm-rename" disabled={busy} aria-label={`Renomear fazenda ${farm.name}`} aria-haspopup="dialog" title="Renomear fazenda" onClick={() => setRenaming(farm)}><PencilIcon size={18} /></button><button className="registration-farm-delete" disabled={busy} onClick={() => onDelete(farm, countByFarm.get(farm.id) ?? 0)} aria-label={`Excluir cadastro de ${farm.name}`} title="Excluir cadastro"><TrashIcon size={19} /></button></li>)}</ul>
    {renaming && <RegistrationFarmRename farm={renaming} onClose={() => setRenaming(null)} />}
  </section>;
}

type Props = {
  avatar?: ProfileAvatarOption;
  farmId: string | null;
  farmNames: string[];
  onSelectFarm: (id: string) => void;
  onHome: () => void;
  reader: HHR5000Reader;
  bluetoothReadHandler: RefObject<((tag: string, raw: string) => void) | null>;
  confirm: (title: string, message: string) => Promise<boolean>;
  confirmDelete: (title: string, message: string) => Promise<boolean>;
};

export function TagRegistration(props: Props) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [withRoster, setWithRoster] = useState(false);
  const [rosterPreview, setRosterPreview] = useState<RegistrationRosterPreview | null>(null);
  const [readingRoster, setReadingRoster] = useState(false);
  const deleteBusy = useRef(false);
  const farms = useLiveQuery(() => db.registrationFarms.orderBy('updatedAt').reverse().toArray(), [], []);
  const farm = useLiveQuery(async () => props.farmId ? await db.registrationFarms.get(props.farmId) : undefined, [props.farmId]);

  async function openFarm() {
    if (creating || deleteBusy.current || readingRoster || (withRoster && !rosterPreview)) return;
    setCreating(true); setError('');
    try { props.onSelectFarm((await createRegistrationFarm(name, withRoster ? rosterPreview!.roster : undefined)).id); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível criar a fazenda. Tente novamente.'); }
    finally { setCreating(false); }
  }

  async function removeFarm(item: RegistrationFarm, count: number) {
    if (deleteBusy.current || creating) return;
    deleteBusy.current = true; setDeleting(true); setDeleteError('');
    try {
      if (!await props.confirmDelete('Excluir cadastro da fazenda?', `Fazenda: ${item.name}. Serão excluídos este cadastro e ${count} vínculo(s) de tags deste aparelho. Essa ação não pode ser desfeita.`)) return;
      await deleteRegistrationFarm({ id: item.id, expectedUpdatedAt: item.updatedAt, expectedTagCount: count });
      try { localStorage.removeItem(draftKey(item.id)); } catch { /* The deleted farm cannot restore this draft. */ }
    } catch (err) { setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir o cadastro.'); }
    finally { deleteBusy.current = false; setDeleting(false); }
  }

  if (farm) return <RegistrationWorkspace key={farm.id} {...props} farm={farm} />;
  return <section className="registration-setup">
    <div className="registration-setup__hero">
      <ProfileIllustration avatar={props.avatar} variant="registration" />
      <div className="registration-setup__hero-copy">
        <div className="registration-setup__eyebrow"><span className="eyebrow">CADASTRO INICIAL</span><ContextHelp title="Como funciona o cadastro"><p>Escolha a fazenda e cadastre com ou sem planilha. Com planilha, importe os brincos e lotes; os vínculos de tags são feitos no campo.</p><p>Os dados ficam neste aparelho, mesmo sem internet. Exporte a planilha para compartilhar ou usar no sistema da fazenda.</p></ContextHelp></div>
        <h1><span>Novas tags,</span> direto no campo.</h1>
      </div>
    </div>
    <form className="registration-panel" onSubmit={(event) => { event.preventDefault(); void openFarm(); }}>
      <label htmlFor="registration-farm"><FarmIcon size={22} />Em qual fazenda?</label>
      <input id="registration-farm" className="text-input" placeholder="Nome da fazenda" value={name} maxLength={100} required disabled={creating || deleting} list="registration-farm-names" onChange={(event) => setName(event.target.value)} />
      <datalist id="registration-farm-names">{[...new Set(props.farmNames)].map((item) => <option value={item} key={item} />)}</datalist>
      <div className="registration-roster-mode" role="group" aria-label="Modo de cadastro"><button type="button" aria-pressed={!withRoster} disabled={creating || deleting || readingRoster} onClick={() => setWithRoster(false)}>Sem planilha</button><button type="button" aria-pressed={withRoster} disabled={creating || deleting || readingRoster} onClick={() => setWithRoster(true)}>Com planilha</button></div>
      {withRoster && <RegistrationRosterFile value={rosterPreview} disabled={creating || deleting} onChange={setRosterPreview} onBusyChange={setReadingRoster} />}
      {error && <p className="registration-error" role="alert">{error}</p>}
      <button className="button button--primary button--full" disabled={creating || deleting || readingRoster || !name.trim() || (withRoster && !rosterPreview)}>{creating ? 'Preparando…' : 'Começar cadastro'}<ChevronRightIcon size={18} /></button>
    </form>
    {deleteError && <p className="registration-error" role="alert">{deleteError}</p>}
    {farms.length > 0 && <RegistrationDirectory onOpen={props.onSelectFarm} onDelete={(item, count) => void removeFarm(item, count)} busy={creating || deleting} />}
  </section>;
}

type Draft = { tagNumber: string; animal: string; source: RegisteredTag['source'] };
const emptyDraft: Draft = { tagNumber: '', animal: '', source: 'manual' };
const draftKey = (id: string) => `biptag-registration-draft-${id}`;
function restoreDraft(id: string): Draft {
  try {
    const value = JSON.parse(localStorage.getItem(draftKey(id)) ?? 'null');
    if (typeof value?.tagNumber === 'string' && typeof value.animal === 'string' && ['manual', 'nfc', 'bluetooth'].includes(value.source)) return value;
  } catch { /* The saved registrations remain in IndexedDB. */ }
  return { ...emptyDraft };
}

function RegistrationWorkspace({ farm, reader, bluetoothReadHandler, onHome, confirm, confirmDelete }: Props & { farm: RegistrationFarm }) {
  const records = useLiveQuery(() => db.registeredTags.where('farmId').equals(farm.id).sortBy('updatedAt').then((items) => items.reverse()), [farm.id], []);
  const watches = useLiveQuery(() => db.animalWatches.where('farmKey').equals(animalFarmKey(farm.name)).toArray(), [farm.name], []);
  const [tab, setTab] = useState<'register' | 'list'>('register');
  const [draft, setDraft] = useState<Draft>(() => restoreDraft(farm.id));
  const [mode, setMode] = useState<RegistrationReadMode>(() => draft.tagNumber || draft.animal ? draft.source === 'nfc' ? 'phone' : draft.source : 'choose');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState<RegisteredTag | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [readerOpen, setReaderOpen] = useState(false);
  const [nfc, setNfc] = useState<'off' | 'starting' | 'on'>('off');
  const [nfcError, setNfcError] = useState('');
  const [editing, setEditing] = useState<RegisteredTag | null>(null);
  const [correctionAnimal, setCorrectionAnimal] = useState('');
  const [correctionTag, setCorrectionTag] = useState('');
  const [watchManagerOpen, setWatchManagerOpen] = useState(false);
  const [acknowledgedWatch, setAcknowledgedWatch] = useState<string | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [newAnimal, setNewAnimal] = useState<{confirmation: RegistrationNewAnimalConfirmation; tagNumber: string; correction: boolean} | null>(null);
  const animalInput = useRef<HTMLInputElement>(null);
  const tagInput = useRef<HTMLInputElement>(null);
  const nfcAttempt = useRef<AbortController | null>(null);
  const stopNfc = useRef<(() => void) | null>(null);
  const savingRef = useRef(false);
  const latest = useRef({ mode, draft, records, tab, editing, readerOpen, watchDialog: false });
  latest.current = { mode, draft, records, tab, editing, readerOpen, watchDialog: watchManagerOpen || Boolean(newAnimal) || rosterOpen };

  function changeDraft(next: Draft) {
    if (next.animal !== latest.current.draft.animal || next.tagNumber !== latest.current.draft.tagNumber) setAcknowledgedWatch(null);
    latest.current.draft = next;
    setDraft(next);
    try {
      if (next.tagNumber || next.animal) localStorage.setItem(draftKey(farm.id), JSON.stringify(next));
      else localStorage.removeItem(draftKey(farm.id));
    } catch { setError('Não foi possível guardar o rascunho. Salve o vínculo antes de sair.'); }
  }

  function receive(tagNumber: string, source: RegisteredTag['source']) {
    const current = latest.current;
    if (savingRef.current || current.tab !== 'register' || current.editing || current.readerOpen || current.watchDialog) return;
    if (current.draft.tagNumber) {
      if (current.draft.tagNumber !== tagNumber) setNotice('Conclua o vínculo atual antes de ler outra tag.');
      return;
    }
    const invalid = registrationTagError(tagNumber);
    if (invalid) { setError(invalid); feedbackWarning(); return; }
    const existing = current.records.find((item) => item.tagNumber === tagNumber);
    if (existing) { setError(`Esta tag já está cadastrada no animal ${existing.animal}. Use Corrigir nos últimos cadastros ou na lista.`); feedbackWarning(); return; }
    setError(''); setNotice(''); setSaved(null);
    changeDraft({ tagNumber, animal: current.draft.animal, source });
    animalInput.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    bluetoothReadHandler.current = (tag) => { if (latest.current.mode === 'bluetooth') receive(tag, 'bluetooth'); };
    return () => { bluetoothReadHandler.current = null; };
  });
  useEffect(() => () => { nfcAttempt.current?.abort(); stopNfc.current?.(); }, []);
  useEffect(() => {
    // Recent corrections pause delivery through receive(), keeping the reader ready on return.
    if (mode !== 'phone' || tab !== 'register') deactivateNfc();
  }, [mode, tab]);
  useEffect(() => { scrollPageToTop(); }, [tab]);

  function deactivateNfc() {
    nfcAttempt.current?.abort(); nfcAttempt.current = null;
    stopNfc.current?.(); stopNfc.current = null; setNfc('off');
  }

  async function activateNfc() {
    deactivateNfc();
    const controller = new AbortController(); nfcAttempt.current = controller;
    setNfc('starting'); setError('');
    try {
      const stop = await startNfcReader((result) => {
        if (latest.current.mode === 'phone') receive(result.tagNumber, 'nfc');
      }, (message) => { setNfcError(message); setError(message); }, controller.signal);
      if (controller.signal.aborted) { stop(); return; }
      stopNfc.current = stop; setNfc('on');
    } catch (err) {
      if (!controller.signal.aborted) { const message = describeReaderError(err, 'nfc').message; setNfcError(message); setError(message); setNfc('off'); }
    }
  }

  async function save(newAnimalConfirmation?: RegistrationNewAnimalConfirmation) {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const nextDraft = {...latest.current.draft};
      const watch = await getAnimalWatch(farm.name, nextDraft.animal);
      if (isActiveAnimalWatch(watch) && !preventsCollar(watch) && watch && acknowledgedWatch !== animalWatchConfirmationKey(watch, nextDraft.tagNumber)) throw new Error('Confirme o aviso do animal procurado antes de salvar.');
      const record = await saveRegisteredTag({ farmId: farm.id, ...nextDraft, newAnimalConfirmation });
      setNewAnimal(null);
      changeDraft({ ...emptyDraft }); setSaved(record); setNotice('');
      feedbackCorrect();
      if (mode === 'manual') tagInput.current?.focus({ preventScroll: true });
      else animalInput.current?.blur();
    } catch (err) {
      if (err instanceof RegistrationAnimalNotListedError) {latest.current.watchDialog = true; setNewAnimal({confirmation: {animal: err.animal, importedAt: err.importedAt}, tagNumber: latest.current.draft.tagNumber, correction: false});}
      else {setNewAnimal(null); setError(err instanceof Error ? err.message : 'Não foi possível salvar. Seus dados continuam na tela.');}
      feedbackWarning();
    }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function clearDraft() {
    if (draft.animal && !await confirm('Limpar esta leitura?', 'O vínculo atual ainda não foi salvo. Deseja limpar a tag e o brinco informados?')) return;
    changeDraft({ ...emptyDraft }); setError(''); setNotice('');
  }

  function otherAnimal() {
    changeDraft({...latest.current.draft, animal: ''}); setError(''); setNotice('');
    animalInput.current?.focus({preventScroll: true});
  }

  async function saveCorrection(newAnimalConfirmation?: RegistrationNewAnimalConfirmation) {
    if (!editing || savingRef.current) return;
    // Lock reader events and repeated taps while the confirmation is open.
    savingRef.current = true; setSaving(true); setError('');
    try {
      const watch = await getAnimalWatch(farm.name, correctionAnimal);
      if (preventsCollar(watch)) throw new Error(`Brinco ${correctionAnimal}: não colocar colar. Informe outro brinco ou altere a marcação na estrela.`);
      if (isActiveAnimalWatch(watch) && watch && acknowledgedWatch !== animalWatchConfirmationKey(watch, correctionTag)) throw new Error('Confirme o aviso do animal procurado antes de salvar.');
      if (!newAnimalConfirmation && !await confirm('Confirmar correção?', `Vínculo atual: tag ${editing.tagNumber}, animal ${editing.animal}. Novo vínculo: tag ${correctionTag.trim()}, animal ${correctionAnimal.trim()}.`)) return;
      const corrected = await saveRegisteredTag({ farmId: farm.id, tagNumber: correctionTag, animal: correctionAnimal, source: editing.source,
        correction: { id: editing.id, expectedUpdatedAt: editing.updatedAt }, newAnimalConfirmation });
      setNewAnimal(null);
      if (saved?.id === corrected.id) setSaved(corrected);
      setEditing(null); setNotice('Vínculo corrigido e salvo neste aparelho.');
    } catch (err) {
      if (err instanceof RegistrationAnimalNotListedError) {latest.current.watchDialog = true; setNewAnimal({confirmation: {animal: err.animal, importedAt: err.importedAt}, tagNumber: correctionTag.trim(), correction: true});}
      else {setNewAnimal(null); setError(err instanceof Error ? err.message : 'Não foi possível corrigir o vínculo.');}
    }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function removeRecord(record: RegisteredTag) {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      if (!await confirmDelete('Excluir vínculo cadastrado?', `Animal ${record.animal} · Tag ${record.tagNumber}. O vínculo será excluído deste cadastro. Essa ação não pode ser desfeita.`)) return;
      await deleteRegisteredTag({ farmId: farm.id, id: record.id, expectedUpdatedAt: record.updatedAt });
      if (saved?.id === record.id) setSaved(null);
      setNotice(`Vínculo do animal ${record.animal} excluído.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível excluir o vínculo.'); }
    finally { savingRef.current = false; setSaving(false); }
  }

  const filtered = records.filter((item) => item.tagNumber.includes(query.trim()) || item.animal.includes(query.trim()));
  const recent = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  function openCorrection(record: RegisteredTag) {latest.current.editing = record; setError(''); setAcknowledgedWatch(null); setEditing(record); setCorrectionAnimal(record.animal); setCorrectionTag(record.tagNumber);}
  async function addRosterAnimal(animal: string) {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      if (latest.current.draft.animal && latest.current.draft.animal !== animal && !await confirm('Trocar o brinco em preenchimento?', `A tag atual será mantida. Deseja informar o brinco ${animal}?`)) return;
      changeDraft({...latest.current.draft, animal}); setSaved(null); setError(''); setNotice(''); setTab('register');
    } finally {savingRef.current = false;}
  }
  const manualEntry = mode === 'manual' && (!draft.tagNumber || draft.source === 'manual');
  const draftPattern = draft.source === 'manual' ? farm.manualTagPattern : undefined;
  const correctionInvalid = editing && correctionTag !== editing.tagNumber ? registrationTagError(correctionTag, editing.source === 'manual' ? farm.manualTagPattern : undefined) : null;
  const pendingReaderAlert = mode === 'bluetooth' && draft.tagNumber ? bluetoothReadingAlert(reader.readError) : null;
  const currentNfcError = mode === 'phone' && error === nfcError ? error : '';
  const pendingNfcAlert = draft.tagNumber ? nfcFeedback(currentNfcError, nfc === 'on') : null;
  const adding = tab === 'register' && mode !== 'choose';
  const draftWatch = watches.find(watch => watch.animal === draft.animal.trim() && isActiveAnimalWatch(watch));
  const correctionWatch = watches.find(watch => watch.animal === correctionAnimal.trim() && isActiveAnimalWatch(watch));
  const draftWatchAcknowledged = Boolean(draftWatch && acknowledgedWatch === animalWatchConfirmationKey(draftWatch, draft.tagNumber));
  const correctionWatchAcknowledged = Boolean(correctionWatch && acknowledgedWatch === animalWatchConfirmationKey(correctionWatch, correctionTag));
  const draftWatchBlocked = Boolean(draftWatch && (preventsCollar(draftWatch) || !draftWatchAcknowledged));
  const correctionWatchBlocked = Boolean(correctionWatch && (preventsCollar(correctionWatch) || !correctionWatchAcknowledged));
  return <section className={`registration-workspace registration-workspace--${mode} ${adding ? 'is-adding' : ''}`}>
    <div className="registration-chrome">
    <header className="registration-header">
      <button className="registration-back" aria-label={adding ? 'Voltar aos cadastros' : 'Início'} onClick={adding ? () => { setTab('list'); setError(''); setNotice(''); } : onHome}><ArrowLeftIcon size={19} /><span>{adding ? 'Voltar' : 'Início'}</span></button>
      <div><span>{adding ? 'ADICIONAR TAG' : 'CADASTRO DE TAGS'}</span><h1>{farm.name}</h1></div>
      <div className="registration-header-tools"><span className="registration-count" aria-label={`${records.length} ${records.length === 1 ? 'animal cadastrado' : 'animais cadastrados'}`}><strong>{records.length}</strong><small>{records.length === 1 ? 'animal' : 'animais'}</small></span>
        <RegistrationAnimalWatches farmName={farm.name} disabled={saving || Boolean(editing)} onOpenChange={open => {latest.current.watchDialog = open; setWatchManagerOpen(open);}} />
      </div>
    </header>
    {!adding && <div className="registration-tabs" role="group" aria-label="Páginas do cadastro">
      <button aria-pressed={tab === 'register'} onClick={() => { setTab('register'); setError(''); setNotice(''); }}><PlusIcon size={18} />Cadastrar</button>
      <button aria-pressed={tab === 'list'} onClick={() => { setTab('list'); setError(''); setNotice(''); }}><TagIcon size={18} />Cadastros <span>{records.length}</span></button>
    </div>}
    </div>
    <div className="registration-body">
      <RegistrationRosterSummary farm={farm} records={records} adding={adding} disabled={saving || Boolean(editing || newAnimal)} onOpenChange={open => {latest.current.watchDialog = open; setRosterOpen(open);}} onShowList={() => setTab('list')} />
      {tab === 'register' ? <>
        {mode === 'choose' ? <>
          <RegistrationReadModePicker onSelect={(next) => { setMode(next); setError(''); setNotice(''); scrollPageToTop(); }} />
          <div className="registration-picker-help"><TagIcon size={17} /><span>{farm.animalRoster ? 'Uma tag, um animal. Lista carregada.' : 'Uma tag, um animal. Sem planilha.'}</span><ContextHelp title="Vincular uma tag"><p>Leia ou digite a SmartTag, confira o brinco no animal e toque em Salvar e adicionar próximo.</p><p>Cada vínculo confirmado fica salvo neste aparelho. Você pode continuar mesmo sem internet. Na aba Cadastros, consulte, corrija ou exporte os vínculos.</p></ContextHelp></div>
        </> : <>
        <div className="registration-method-toolbar">
          <span>{mode === 'manual' ? 'CADASTRO MANUAL' : mode === 'phone' ? 'CADASTRO PELO TELEFONE' : 'CADASTRO COM BASTÃO'}</span>
          <button type="button" className="registration-method-switch" aria-label="Trocar forma de leitura" title={draft.tagNumber || draft.animal ? 'Salve ou limpe o vínculo atual para trocar a leitura' : 'Trocar forma de leitura'} disabled={saving || Boolean(draft.tagNumber || draft.animal)} onClick={() => { setMode('choose'); setError(''); setNotice(''); scrollPageToTop(); }}><SwapIcon size={20} /><span>Leitura</span></button>
          {mode === 'bluetooth' && <HHR5000Connector reader={reader} open={readerOpen} onOpenChange={setReaderOpen} />}
          {mode === 'phone' && draft.tagNumber && <NfcReaderHelp active={nfc === 'on'} connecting={nfc === 'starting'} error={currentNfcError} onActivate={() => void activateNfc()} onStop={deactivateNfc} />}
        </div>
        {saved && <div className="registration-success" role="status"><CheckIcon size={22} /><span><strong>Animal {saved.animal} cadastrado</strong><small>Tag {saved.tagNumber} · Salvo neste aparelho</small></span></div>}
        {!draft.tagNumber && mode === 'bluetooth' && <BluetoothAuditStandby status={reader.status} supported={reader.isSupported} message={reader.message} error={reader.readError} onActivate={() => void reader.connect()} onStop={reader.disconnect} />}
        {!draft.tagNumber && mode === 'phone' && <NfcAuditStandby active={nfc === 'on'} connecting={nfc === 'starting'} supported={isWebNfcSupported()} error={currentNfcError} onActivate={() => void activateNfc()} onStop={deactivateNfc} />}
        <form className="registration-panel registration-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          {manualEntry ? <>
            <div className="registration-form-title"><span className="registration-form-title__icon"><KeyboardIcon size={24} /></span><div><h2>Digite a SmartTag</h2><p>Digite a tag e informe o brinco.</p></div></div>
            <div className="registration-field-heading"><span>1</span><label htmlFor="new-registration-tag">SmartTag</label></div>
            <RegistrationManualTag farm={farm} value={draft.tagNumber} inputRef={tagInput} disabled={saving} onError={setError} onChange={(tagNumber) => { changeDraft({ ...draft, tagNumber, source: 'manual' }); setError(''); }} />
          </> : draft.tagNumber && <>
            <div className="registration-form-title"><span className="registration-form-title__icon">{mode === 'phone' ? <NfcReaderIcon size={36} /> : <HHR5000Icon size={32} state="connected" />}</span><div><h2>Tag recebida</h2><p>Confira o brinco para concluir o vínculo.</p></div></div>
            <div id="new-registration-tag" className="registration-read-value has-tag" role="status"><TagIcon size={20} /><strong>{draft.tagNumber}</strong></div>
          </>}
          <div className="registration-field-heading"><span>2</span><label htmlFor="new-registration-animal">Número do brinco</label><ContextHelp title="Vincular ao animal"><p>Confira o número do brinco no animal antes de salvar. Você pode informá-lo antes ou depois de ler a tag.</p><p>O vínculo só é registrado ao tocar em Salvar e adicionar próximo. Enquanto houver um vínculo em preenchimento, outra leitura não substitui a tag atual. Para trocar a forma de leitura, salve ou limpe o vínculo.</p></ContextHelp></div>
          <input ref={animalInput} id="new-registration-animal" className="text-input registration-animal-input" placeholder="Ex.: 751" inputMode="numeric" pattern="[0-9]+" maxLength={30} autoComplete="off" required value={draft.animal} disabled={saving} onChange={(event) => { changeDraft({ ...draft, animal: event.target.value.replace(/[^0-9]/g, '') }); setError(''); }} />
          <RegistrationAnimalMatch farm={farm} animal={draft.animal} />
          {draftWatch && <RegistrationWatchNotice key={draftWatch.id} watch={draftWatch} acknowledged={draftWatchAcknowledged} disabled={saving} onAcknowledge={() => setAcknowledgedWatch(animalWatchConfirmationKey(draftWatch, draft.tagNumber))} onOtherAnimal={otherAnimal} />}
          {error && !currentNfcError && <p className="registration-error" role="alert">{error}</p>}
          {pendingNfcAlert && <div className="registration-error" role="alert"><strong>{pendingNfcAlert.title}</strong><span> {pendingNfcAlert.message}</span></div>}
          {notice && <p className="registration-notice" role="status">{notice}</p>}
          {!error && !notice && pendingReaderAlert && <div className="registration-error" role="alert"><strong>{pendingReaderAlert.title}</strong><span> {pendingReaderAlert.message}</span></div>}
          <button className="button button--primary button--full registration-save" disabled={saving || draftWatchBlocked || Boolean(registrationTagError(draft.tagNumber, draftPattern)) || !draft.animal.trim()}><CheckIcon size={20} />{saving ? 'Salvando…' : 'Salvar e adicionar próximo'}</button>
          {(draft.tagNumber || draft.animal) && <button type="button" className="registration-text-button" disabled={saving} onClick={() => void clearDraft()}>Limpar leitura atual</button>}
        </form>
        </>}
        {recent.length > 0 && <section className="registration-recent" aria-label="Últimos cadastros"><div className="registration-recent__heading"><h2>Últimos cadastros</h2><ContextHelp title="Corrigir sem sair do lançamento"><p>Os três últimos vínculos adicionados aparecem aqui. Toque em Corrigir para ajustar a tag ou o brinco sem sair desta tela. O preenchimento da próxima tag é preservado.</p></ContextHelp></div><ul>{recent.map(record => <li key={record.id}><button type="button" className="registration-recent__edit" disabled={saving} onClick={() => openCorrection(record)} aria-label={`Corrigir cadastro do animal ${record.animal}`}><CowIcon size={18} /><span><strong>Brinco {record.animal}</strong><small>{record.tagNumber}</small></span><span>Corrigir<ChevronRightIcon size={15} /></span></button></li>)}</ul></section>}
      </> : <>
        <div className="registration-list-heading"><div><h2>{farm.animalRoster ? 'Animais da fazenda' : 'Animais cadastrados'}</h2><p>{records.length} {records.length === 1 ? 'vínculo' : 'vínculos'} nesta fazenda</p></div><div className="registration-list-tools"><ContextHelp title="Cadastros e exportação"><p>Use Corrigir para alterar um vínculo ou a lixeira para excluí-lo.</p><p>Excel mantém a planilha de cadastros. CSV segue o modelo de importação: escolha TAG1, TAG2 ou TAG3 antes de baixar. O brinco vai em Animal number; os demais campos ficam vazios.</p><p>A exportação inclui todos os vínculos desta fazenda, mesmo com uma busca ativa. A importação é feita pelo sistema da fazenda.</p></ContextHelp><RegistrationExport farm={farm} records={records} disabled={saving} /></div></div>
        <label className="registration-search"><SearchIcon size={19} /><input aria-label="Buscar tag ou animal cadastrado" type="search" placeholder={farm.animalRoster ? 'Buscar brinco, tag ou lote' : 'Buscar tag ou animal'} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {error && <p className="registration-error" role="alert">{error}</p>}{notice && <p className="registration-success" role="status">{notice}</p>}
        {farm.animalRoster ? <RegistrationRosterList farm={farm} records={records} watches={watches} query={query} disabled={saving} onAdd={animal => void addRosterAnimal(animal)} onCorrect={openCorrection} onDelete={record => void removeRecord(record)} /> : filtered.length ? <ul className="registration-records">{filtered.map((record) => <li key={record.id}>
          <span className="registration-record-animal"><CowIcon size={20} /><span><small>ANIMAL</small><strong>{record.animal}</strong></span></span>
          <div className="registration-record-actions"><button disabled={saving} onClick={() => openCorrection(record)}>Corrigir</button><button disabled={saving} onClick={() => void removeRecord(record)} aria-label={`Excluir vínculo do animal ${record.animal}`} title="Excluir vínculo"><TrashIcon size={18} /></button></div>
          <div className="registration-record-tag"><TagIcon size={16} /><span>{record.tagNumber}</span></div><small className="registration-record-date">{new Date(record.createdAt).toLocaleString('pt-BR')}{record.corrections.length > 0 ? ' · Corrigido' : ''}</small>
        </li>)}</ul> : <div className="registration-empty"><TagIcon size={30} /><h3>{query ? 'Nenhum vínculo encontrado' : 'Seu primeiro vínculo começa aqui'}</h3><p>{query ? 'Tente outro número de tag ou animal.' : 'Leia uma tag e informe o brinco para montar o cadastro da fazenda.'}</p>{!query && <button className="button button--primary" onClick={() => setTab('register')}>Cadastrar primeira tag</button>}</div>}
      </>}
    </div>
    {editing && <div className="app-modal" role="dialog" aria-modal="true" aria-labelledby="registration-correction-title"><form className="app-modal__panel registration-correction" onSubmit={(event) => { event.preventDefault(); void saveCorrection(); }}>
      <div className="app-modal__header"><h2 id="registration-correction-title">Corrigir vínculo</h2><button type="button" className="app-modal__close" disabled={saving} aria-label="Fechar correção" onClick={() => { setEditing(null); setError(''); }}>×</button></div>
      <label htmlFor="registration-correction-tag">Número correto da SmartTag</label><input id="registration-correction-tag" className="text-input" inputMode="numeric" pattern="[0-9]+" maxLength={30} value={correctionTag} required disabled={saving} onChange={(event) => {setCorrectionTag(event.target.value.replace(/[^0-9]/g, '')); setAcknowledgedWatch(null); setError('');}} />
      <label htmlFor="registration-correction-animal">Número correto do brinco</label><input autoFocus id="registration-correction-animal" className="text-input" inputMode="numeric" pattern="[0-9]+" maxLength={30} value={correctionAnimal} required disabled={saving} onChange={(event) => {setCorrectionAnimal(event.target.value.replace(/[^0-9]/g, '')); setAcknowledgedWatch(null); setError('');}} />
      <RegistrationAnimalMatch farm={farm} animal={correctionAnimal} />
      {correctionWatch && <RegistrationWatchNotice key={correctionWatch.id} watch={correctionWatch} acknowledged={correctionWatchAcknowledged} disabled={saving} onAcknowledge={() => setAcknowledgedWatch(animalWatchConfirmationKey(correctionWatch, correctionTag))} onOtherAnimal={() => {setCorrectionAnimal(''); setAcknowledgedWatch(null); setError(''); document.getElementById('registration-correction-animal')?.focus();}} />}
      {error && <p className="registration-error" role="alert">{error}</p>}
      <button className="button button--primary button--full" disabled={saving || correctionWatchBlocked || Boolean(correctionInvalid) || !correctionAnimal.trim() || (correctionAnimal.trim() === editing.animal && correctionTag === editing.tagNumber)}>{saving ? 'Salvando…' : 'Salvar correção'}</button>
    </form></div>}
    {newAnimal && <RegistrationNewAnimal confirmation={newAnimal.confirmation} tagNumber={newAnimal.tagNumber} busy={saving} onConfirm={() => {if (newAnimal.correction) void saveCorrection(newAnimal.confirmation); else void save(newAnimal.confirmation);}} onCorrect={() => {const correcting = newAnimal.correction; setNewAnimal(null); window.requestAnimationFrame(() => {if (correcting) document.getElementById('registration-correction-animal')?.focus(); else animalInput.current?.focus();});}} />}
  </section>;
}
