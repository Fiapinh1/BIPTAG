import { Children, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newId } from './db/db';
import { EmptyState } from './components/EmptyState';
import { FarmDirectory } from './components/FarmDirectory';
import { WaveHeader } from './components/WaveHeader';
import { TagRegistration } from './components/TagRegistration';
import { AuditSummary } from './components/AuditSummary';
import { NewAuditForm } from './components/NewAuditForm';
import { TagReadOnlyList } from './components/TagReadOnlyList';
import { HHR5000Connector } from './components/HHR5000Connector';
import { AuditReadModePicker, AuditReaderStandby, type AuditReadMode } from './components/AuditReaderWorkspace';
import { AuditConferenceHistory } from './components/BluetoothAuditStandby';
import { AuditReviewHeader } from './components/AuditReviewHeader';
import { ContextHelp } from './components/ContextHelp';
import { AnimalWatchAlert, AnimalWatchLookup } from './components/AnimalWatchLookup';
import { KnownIssueTagPicker } from './components/KnownIssueTagPicker';
import { AuditScanSummary } from './components/AuditScanSummary';
import { AuditResultCard } from './components/AuditResultCard';
import { ImportValidationIssues } from './components/ImportValidationIssues';
import { ReaderPermissionsPanel } from './components/ReaderPermissionsPanel';
import { ReaderSetupNotice } from './components/ReaderSetupNotice';
import { AppInstallPanel, AppUpdateNotice } from './components/AppInstallPanel';
import { blockAppUpdates } from './services/app-updates';
import { PageNavigation } from './components/PageNavigation';
import { SettingsWorkspace } from './components/SettingsWorkspace';
import { scrollPageToTop } from './services/page-scroll';
import { getFieldReadingProgress } from './services/audit-progress';
import { describeReaderError } from './services/reader-access';
import { StatCard } from './components/StatCard';
import {
  ActionIcon,
  AnimalIcon,
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  CloudIcon,
  CloudDownloadIcon,
  ClipboardIcon,
  CowIcon,
  HomeIcon,
  ImportIcon,
  IssuesIcon,
  MoreIcon,
  PauseIcon,
  PlusIcon,
  ReportIcon,
  ScanIcon,
  SearchIcon,
  UserIcon,
  LogOutIcon,
  ShareIcon,
  SettingsIcon,
  SwapIcon,
  TagIcon
} from './icons/Icons';
import { parseNedapWorkbook, exportAuditWorkbook, validateSmartTag, buildAuditWhatsAppText } from './services/excel';
import { knownIssueActionLabel, knownIssueLabel, operationalActionLabel, readingSourceLabel, statusLabel } from './services/audit-labels';
import { composeKnownIssueTag, emptyKnownIssueSelection, knownIssueTagError, type KnownIssueSelection } from './services/known-issues';
import { getAnimalWatch, markAnimalFound } from './services/animal-watches';
import { feedbackCorrect, feedbackWarning, primeFeedbackAudio } from './services/feedback';
import { useHHR5000, type HHR5000Reader } from './hooks/useHHR5000';
import { isWebNfcSupported, startNfcReader } from './services/nfc';
import { deriveReconciliation, hasPhysicalEvidence, isConfirmedEvidence, type ReconciledAnimalGap } from './services/reconciliation';
import { isSupabaseConfigured, supabase } from './services/supabase';
import { deleteAuditEverywhere, pullAuditsFromSupabase, syncAllAuditsToSupabase, syncAuditToSupabase } from './services/cloud-sync';
import {
  classifyReading,
  correctConfirmedReading,
  defaultOperationalAction,
  detectReciprocalSwap,
  getAnimalTagContext,
  getPossibleTagTypos,
  getCurrentRecord,
  getRelatedContext,
  markPendingTagsNotFound,
  saveReading,
  updateConfirmedTagAction,
  type AnimalTagContext,
  type RelatedContext
} from './services/audit-engine';
import type {
  Audit,
  AnimalWatch,
  AuditRecord,
  EffectiveTagAssignment,
  ImportIssue,
  ImportPreview,
  KnownIssue,
  KnownIssueType,
  OperationalAction,
  RecordStatus,
  SmartTagPattern,
  TagAssignment
} from './types/domain';
import type { Session } from '@supabase/supabase-js';

type View = 'home' | 'import' | 'audit' | 'lookup' | 'issues' | 'knownIssues' | 'settings' | 'registration';

const VIEW_STORAGE_KEY = 'biptag-current-view';
const SELECTED_AUDIT_STORAGE_KEY = 'biptag-selected-audit';
const RESTORABLE_VIEWS: View[] = ['home', 'import', 'audit', 'lookup', 'issues', 'knownIssues', 'settings', 'registration'];

function readStoredView(): View {
  try {
    const value = localStorage.getItem(VIEW_STORAGE_KEY) as View | null;
    return value && RESTORABLE_VIEWS.includes(value) ? value : 'home';
  } catch {
    return 'home';
  }
}

function readStoredAuditId() {
  try {
    return localStorage.getItem(SELECTED_AUDIT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function baseEffectiveAssignments(items: EffectiveTagAssignment[]) {
  return items.filter((item) => Boolean(item.sourceAssignmentId) && !['suspicious', 'invalid'].includes(item.status));
}

function countAuditedBaseTags(effectiveAssignments: EffectiveTagAssignment[], records: AuditRecord[]) {
  const baseItems = baseEffectiveAssignments(effectiveAssignments);
  if (baseItems.length) return new Set(baseItems.filter((item) => item.status !== 'pending').map((item) => item.tagNumber)).size;
  return new Set(records.filter((record) => record.status !== 'unconfirmed' && record.expectedAnimal !== null).map((record) => record.tagNumber)).size;
}

type DialogTone = 'default' | 'danger' | 'warning' | 'success';

type AppDialogRequest =
  | {
      kind: 'alert';
      title: string;
      message: string;
      confirmLabel?: string;
      tone?: DialogTone;
      resolve: () => void;
    }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      tone?: DialogTone;
      resolve: (value: boolean) => void;
    }
  | {
      kind: 'prompt';
      title: string;
      message?: string;
      placeholder?: string;
      initialValue?: string;
      confirmLabel?: string;
      cancelLabel?: string;
      tone?: DialogTone;
      resolve: (value: string | null) => void;
    };

const DIALOG_EVENT = 'biptag:dialog';

const appDialog = {
  alert(options: Omit<Extract<AppDialogRequest, { kind: 'alert' }>, 'kind' | 'resolve'>) {
    return new Promise<void>((resolve) => {
      window.dispatchEvent(new CustomEvent(DIALOG_EVENT, { detail: { ...options, kind: 'alert', resolve } }));
    });
  },
  confirm(options: Omit<Extract<AppDialogRequest, { kind: 'confirm' }>, 'kind' | 'resolve'>) {
    return new Promise<boolean>((resolve) => {
      window.dispatchEvent(new CustomEvent(DIALOG_EVENT, { detail: { ...options, kind: 'confirm', resolve } }));
    });
  },
  prompt(options: Omit<Extract<AppDialogRequest, { kind: 'prompt' }>, 'kind' | 'resolve'>) {
    return new Promise<string | null>((resolve) => {
      window.dispatchEvent(new CustomEvent(DIALOG_EVENT, { detail: { ...options, kind: 'prompt', resolve } }));
    });
  }
};

type ScanState = {
  tagNumber: string;
  rawValue: string;
  assignment: TagAssignment | null;
  existingRecord: AuditRecord | null;
  related: RelatedContext;
  patternWarning: { status: 'suspicious_tag' | 'invalid_tag'; reason: string } | null;
  patternConfirmed: boolean;
  knownIssue: KnownIssue | null;
  source: AuditRecord['source'];
};

const KNOWN_ISSUE_OPTIONS: { value: KnownIssueType; label: string }[] = [
  { value: 'never_sent_data', label: 'NEVER SENT DATA' },
  { value: 'stopped_sending', label: 'PAROU DE ENVIAR DADOS' },
  { value: 'without_linked_animal', label: 'SEM ANIMAL VINCULADO' },
  { value: 'reversed_collar', label: 'DE TRAS PARA FRENTE' },
  { value: 'tag_out_of_use', label: 'TAG FORA DE USO' },
  { value: 'other', label: 'OUTRO' }
];

const MAX_SMARTTAG_DIGITS = 15;

type DecisionState = {
  status: Exclude<RecordStatus, 'correct'>;
  observedAnimal: string | null;
  animalTagContext: AnimalTagContext | null;
  typoCandidates: TagAssignment[];
};

type KnownIssueDraft = {
  id: string;
  tagNumber: string;
  type: KnownIssueType;
  note: string;
};

type OutcomeState =
  | {
      kind: 'issue';
      status: RecordStatus;
      title: string;
      message: string;
      tagNumber: string;
      expectedAnimal: string | null;
      observedAnimal: string | null;
    }
  | {
      kind: 'swap';
      title: string;
      current: AuditRecord;
      other: AuditRecord;
    }
  | {
      kind: 'action';
      title: string;
      message: string;
      actionLabel: string;
      tagNumber: string | null;
      animal: string | null;
    };

function NfcReaderGlyph({ className = '' }: { className?: string }) {
  return <span className={`nfc-reader-glyph ${className}`} aria-hidden="true" />;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatRelativeTime(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return seconds <= 1 ? 'Agora' : `Há ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return `Há ${minutes} min`;
}

function App() {
  const [view, setView] = useState<View>(() => readStoredView());
  const [online, setOnline] = useState(navigator.onLine);
  const [toast, setToast] = useState<string | null>(null);
  const [dialog, setDialog] = useState<AppDialogRequest | null>(null);
  const [cloudSession, setCloudSession] = useState<Session | null>(null);
  const [pulledCloudUserId, setPulledCloudUserId] = useState<string | null>(null);
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(() => readStoredAuditId());
  const [directoryResetKey, setDirectoryResetKey] = useState(0);
  const [registrationFarmId, setRegistrationFarmId] = useState<string | null>(() => {
    try { return localStorage.getItem('biptag-registration-farm'); } catch { return null; }
  });
  const autoSyncBusy = useRef(false);
  const bluetoothReadHandler = useRef<((tagNumber: string, rawValue: string) => void) | null>(null);
  const pendingAuditRead = useRef(false);
  const [settingsReturnView, setSettingsReturnView] = useState<View>('home');

  const audits = useLiveQuery(() => db.audits.orderBy('createdAt').reverse().toArray(), [], []);
  const pendingSyncSignal = useLiveQuery(async () => {
    const [records, effective, known] = await Promise.all([
      db.auditRecords.where('syncStatus').equals('pending').count(),
      db.effectiveTagAssignments.where('syncStatus').equals('pending').count(),
      db.knownIssues.where('syncStatus').equals('pending').count()
    ]);
    return `${records}:${effective}:${known}`;
  }, [], '0:0:0');
  const auditUpdateSignal = useMemo(
    () => audits.map((audit) => `${audit.id}:${audit.status}:${audit.updatedAt}`).join('|'),
    [audits]
  );

  const selectedAudit = useMemo(() => {
    if (!audits.length || !selectedAuditId) return null;
    return audits.find((audit) => audit.id === selectedAuditId) ?? null;
  }, [audits, selectedAuditId]);
  const hhr5000 = useHHR5000((tag, raw) => bluetoothReadHandler.current?.(tag, raw), view === 'registration' ? MAX_SMARTTAG_DIGITS : selectedAudit?.tagPattern?.length ?? MAX_SMARTTAG_DIGITS);

  useEffect(() => {
    try {
      if (registrationFarmId) localStorage.setItem('biptag-registration-farm', registrationFarmId);
      else localStorage.removeItem('biptag-registration-farm');
    } catch { /* The active farm remains available in memory. */ }
  }, [registrationFarmId]);

  useEffect(() => {
    if (view !== 'home' || hhr5000.status === 'conectando') return blockAppUpdates();
  }, [view, hhr5000.status]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => {
      if (viewport && Math.abs(viewport.scale - 1) > 0.05) return;
      document.documentElement.style.setProperty('--app-viewport-height', `${Math.round(viewport?.height ?? window.innerHeight)}px`);
      document.documentElement.style.setProperty('--app-viewport-top', `${Math.round(viewport?.offsetTop ?? 0)}px`);
    };
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.documentElement.style.removeProperty('--app-viewport-height');
      document.documentElement.style.removeProperty('--app-viewport-top');
    };
  }, []);

  useEffect(() => { scrollPageToTop(); }, [view, selectedAudit?.id]);

  useEffect(() => {
    if (!selectedAuditId || audits.some((audit) => audit.id === selectedAuditId)) return;
    let cancelled = false;
    // A committed import can be selected before the live audit list refreshes.
    void db.audits.get(selectedAuditId).then((audit) => {
      if (!cancelled && !audit) setSelectedAuditId((current) => current === selectedAuditId ? null : current);
    }).catch(() => { /* Keep the selection if local storage cannot be read. */ });
    return () => { cancelled = true; };
  }, [audits, selectedAuditId]);

  useEffect(() => {
    if (selectedAuditId) {
      localStorage.setItem(SELECTED_AUDIT_STORAGE_KEY, selectedAuditId);
    } else {
      localStorage.removeItem(SELECTED_AUDIT_STORAGE_KEY);
    }
  }, [selectedAuditId]);

  useEffect(() => {
    localStorage.setItem(VIEW_STORAGE_KEY, view);
  }, [view]);

  useEffect(() => {
    if (!selectedAuditId && ['audit', 'lookup', 'issues', 'knownIssues'].includes(view)) {
      setView('home');
    }
  }, [selectedAuditId, view]);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const unlockAudio = () => primeFeedbackAudio();
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handleDialog = (event: Event) => {
      setDialog((event as CustomEvent<AppDialogRequest>).detail);
    };
    window.addEventListener(DIALOG_EVENT, handleDialog);
    return () => window.removeEventListener(DIALOG_EVENT, handleDialog);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setCloudSession(data.session);
    }).catch(() => undefined);

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setCloudSession(nextSession);
      if (!nextSession) setPulledCloudUserId(null);
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function syncAllInBackground() {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession || autoSyncBusy.current) return;
    autoSyncBusy.current = true;
    try {
      await syncAllAuditsToSupabase();
    } catch (err) {
      console.warn('Nao foi possivel sincronizar automaticamente com o Supabase.', err);
    } finally {
      autoSyncBusy.current = false;
    }
  }

  async function syncCreatedAuditInBackground(auditId: string) {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    if (autoSyncBusy.current) {
      window.setTimeout(() => void syncCreatedAuditInBackground(auditId), 1800);
      return;
    }
    autoSyncBusy.current = true;
    try {
      await syncAuditToSupabase(auditId);
      setToast('Auditoria salva no banco. Ela ja pode aparecer nos outros dispositivos.');
    } catch (err) {
      console.warn('Nao foi possivel sincronizar a auditoria criada com o Supabase.', err);
      setToast('Auditoria salva neste aparelho. Abra Configuracao para sincronizar com o banco.');
    } finally {
      autoSyncBusy.current = false;
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    void syncAllInBackground();
    const timer = window.setInterval(() => void syncAllInBackground(), 45000);
    return () => window.clearInterval(timer);
  }, [online, cloudSession?.user.id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    const timer = window.setInterval(() => {
      pullAuditsFromSupabase().catch((err) => console.warn('Nao foi possivel atualizar auditorias do Supabase.', err));
    }, 60000);
    return () => window.clearInterval(timer);
  }, [online, cloudSession?.user.id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    const timer = window.setTimeout(() => void syncAllInBackground(), 5000);
    return () => window.clearTimeout(timer);
  }, [pendingSyncSignal, auditUpdateSignal, online, cloudSession?.user.id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession || pulledCloudUserId === cloudSession.user.id) return;
    setPulledCloudUserId(cloudSession.user.id);
    pullAuditsFromSupabase()
      .then((result) => {
        if (result.audits) setToast(`${result.audits} auditoria(s) carregada(s) do banco de dados.`);
      })
      .catch((err) => console.warn('Nao foi possivel carregar auditorias do Supabase.', err));
  }, [online, cloudSession?.user.id, pulledCloudUserId]);

  useEffect(() => {
    if (view !== 'home' || !isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    pullAuditsFromSupabase().catch((err) => console.warn('Nao foi possivel atualizar auditorias na Home.', err));
  }, [view, online, cloudSession?.user.id]);

  useEffect(() => {
    if (!['issues', 'knownIssues'].includes(view) || !isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    pullAuditsFromSupabase()
      .then((result) => {
        if (result.records || result.issues || result.knownIssues || result.effectiveAssignments) {
          setToast('Revisao atualizada com dados do banco.');
        }
      })
      .catch((err) => console.warn('Nao foi possivel atualizar a Revisao pelo Supabase.', err));
  }, [view, online, cloudSession?.user.id]);

  function syncAuditInBackground(auditId: string) {
    if (!isSupabaseConfigured || !supabase || !online || !cloudSession) return;
    if (autoSyncBusy.current) {
      window.setTimeout(() => syncAuditInBackground(auditId), 1800);
      return;
    }
    autoSyncBusy.current = true;
    syncAuditToSupabase(auditId)
      .catch((err) => console.warn('Nao foi possivel sincronizar a auditoria com o Supabase.', err))
      .finally(() => {
        autoSyncBusy.current = false;
      });
  }

  async function chooseAudit(audit: Audit) {
    setSelectedAuditId(audit.id);
    if (audit.status === 'paused') {
      const now = new Date().toISOString();
      await db.audits.update(audit.id, { status: 'in_progress', pausedAt: undefined, updatedAt: now, lastActivityAt: now });
    }
  }

  async function deleteAudit(audit: Audit) {
    const ok = await appDialog.confirm({
      title: 'Excluir auditoria?',
      message: `A auditoria de ${audit.farmName} sera removida deste aparelho${cloudSession ? ' e do banco de dados' : ''}. Essa acao nao altera o Nedap.`,
      confirmLabel: 'Excluir auditoria',
      cancelLabel: 'Cancelar',
      tone: 'danger'
    });
    if (!ok) return;

    try {
      await deleteAuditEverywhere(audit.id);
      setSelectedAuditId(null);
      setView('home');
      setToast('Auditoria excluida.');
    } catch (err) {
      await appDialog.alert({
        title: 'Nao foi possivel excluir',
        message: err instanceof Error ? err.message : 'Tente novamente com conexao ativa.',
        tone: 'danger'
      });
    }
  }

  const auditNavActive = Boolean(selectedAudit) && !['import', 'settings', 'registration'].includes(view);
  const viewTitles: Record<View, string> = { home: selectedAudit ? 'Resumo da fazenda' : 'Fazendas', import: 'Nova auditoria', audit: 'Conferência', lookup: 'Consulta', issues: 'Revisão', knownIssues: 'Erros de SmartTags', settings: 'Configurações', registration: 'Cadastro de tags' };
  const backView = view === 'settings' ? settingsReturnView : 'home';

  async function navigate(next: View, allFarms = false) {
    if (view === 'audit' && (next !== 'audit' || allFarms) && pendingAuditRead.current) {
      const leave = await appDialog.confirm({
        title: 'Sair desta leitura?', message: 'A tag atual ainda não foi confirmada. Você pode continuar conferindo ou sair sem salvar esta leitura.',
        confirmLabel: 'Sair desta leitura', cancelLabel: 'Continuar conferindo', tone: 'warning'
      });
      if (!leave) return;
    }
    if (next === 'settings' && view !== 'settings') setSettingsReturnView(view);
    if (allFarms) {
      setSelectedAuditId(null);
      setDirectoryResetKey((key) => key + 1);
    }
    setView(next);
    scrollPageToTop();
  }

  return (
    <div className={`app-shell app-shell--${view}`}>
      <WaveHeader online={online} onHome={() => void navigate('home', true)} onSettings={() => void navigate('settings')} />

      <main className="main-content">
        {view === 'home' && <AppUpdateNotice />}
        {view === 'home' && <ReaderSetupNotice reader={hhr5000} onSettings={() => void navigate('settings')} />}
        {view !== 'home' && view !== 'audit' && view !== 'registration' && view !== 'settings' && view !== 'lookup' && view !== 'issues' && <PageNavigation onHome={() => void navigate('home', true)}
          onBack={selectedAudit || backView !== 'home' ? () => void navigate(backView) : undefined} backHint={viewTitles[backView]} />}
        {view === 'home' && (
          <HomeView
            directoryResetKey={directoryResetKey}
            audits={audits}
            activeAudit={selectedAudit}
            onSelectAudit={(audit) => void chooseAudit(audit)}
            onResumeAudit={(audit) => { void chooseAudit(audit).then(() => setView('audit')); }}
            onDeleteAudit={(audit) => void deleteAudit(audit)}
            onRegister={(farmId) => { setRegistrationFarmId(farmId ?? null); setView('registration'); }}
            onClearAudit={() => setSelectedAuditId(null)}
            onImportCreated={(auditId) => {
              setSelectedAuditId(auditId);
              setToast('Fazenda criada. Confira o resumo e a base importada.');
              setView('home');
              void syncCreatedAuditInBackground(auditId);
            }}
            onIssues={() => setView('issues')}
            onKnownIssues={() => setView('knownIssues')}
            setToast={setToast}
          />
        )}
        {view === 'import' && (
          <ImportView
            onCreated={(auditId) => {
              setSelectedAuditId(auditId);
              setToast('Base importada. Confira o resumo da fazenda.');
              setView('home');
              void syncCreatedAuditInBackground(auditId);
            }}
          />
        )}
        {view === 'audit' && (
          <AuditView key={selectedAudit?.id} audit={selectedAudit} hhr5000={hhr5000} bluetoothReadHandler={bluetoothReadHandler} pendingRead={pendingAuditRead} onBack={() => void navigate('home')} onHome={() => void navigate('home', true)} onNeedImport={() => setView('import')} setToast={setToast} onPaused={() => setView('home')} onAuditChanged={(auditId) => syncAuditInBackground(auditId)} />
        )}
        {view === 'lookup' && (
          <LookupView audit={selectedAudit} onNeedImport={() => setView('import')} />
        )}
        {view === 'issues' && (
          <IssuesView audit={selectedAudit} onNeedImport={() => setView('import')} onAuditChanged={(auditId) => syncAuditInBackground(auditId)} />
        )}
        {view === 'knownIssues' && (
          <KnownIssuesView audit={selectedAudit} onNeedImport={() => setView('import')} setToast={setToast} />
        )}
        {view === 'settings' && <CloudSettingsView activeAudit={selectedAudit} setToast={setToast} reader={hhr5000}
          onHome={() => void navigate('home', true)} onBack={selectedAudit || backView !== 'home' ? () => void navigate(backView) : undefined} backHint={viewTitles[backView]} />}
        {view === 'registration' && <TagRegistration farmId={registrationFarmId} farmNames={audits.map((audit) => audit.farmName)}
          onSelectFarm={setRegistrationFarmId} onHome={() => void navigate('home', true)} reader={hhr5000} bluetoothReadHandler={bluetoothReadHandler}
          confirm={(title, message) => appDialog.confirm({ title, message, confirmLabel: 'Confirmar', cancelLabel: 'Voltar', tone: 'warning' })}
          confirmDelete={(title, message) => appDialog.confirm({ title, message, confirmLabel: 'Excluir', cancelLabel: 'Cancelar', tone: 'danger' })} />}
      </main>

      <nav className={`bottom-nav ${auditNavActive ? 'bottom-nav--audit' : 'bottom-nav--home'}`} aria-label="Navegação principal">
        {auditNavActive ? (
          <>
            <NavButton active={view === 'home'} label="Resumo" icon={<HomeIcon />} onClick={() => void navigate('home')} />
            <NavButton active={view === 'audit'} label="Auditar" icon={<ScanIcon />} onClick={() => void navigate('audit')} />
            <NavButton active={view === 'lookup'} label="Consultar" icon={<SearchIcon />} onClick={() => void navigate('lookup')} />
            <NavButton active={view === 'issues' || view === 'knownIssues'} label="Revisão" icon={<ClipboardIcon />} onClick={() => void navigate('issues')} />
          </>
        ) : (
          <>
            <NavButton active={view !== 'settings'} label="Início" icon={<HomeIcon />} onClick={() => void navigate('home', true)} />
            <NavButton active={view === 'settings'} label="Configurações" icon={<SettingsIcon />} onClick={() => void navigate('settings')} />
          </>
        )}
      </nav>

      {toast ? <div className="toast">{toast}</div> : null}
      <AppDialogModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function NavButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button className={`nav-button ${active ? 'is-active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function AppDialogModal({ dialog, onClose }: { dialog: AppDialogRequest | null; onClose: () => void }) {
  const [promptValue, setPromptValue] = useState('');

  useEffect(() => {
    setPromptValue(dialog?.kind === 'prompt' ? dialog.initialValue ?? '' : '');
  }, [dialog]);

  if (!dialog) return null;

  function finish(value: boolean | string | null | undefined) {
    if (!dialog) return;
    if (dialog.kind === 'alert') dialog.resolve();
    if (dialog.kind === 'confirm') dialog.resolve(Boolean(value));
    if (dialog.kind === 'prompt') dialog.resolve(typeof value === 'string' ? value : null);
    onClose();
  }

  return (
    <div className="app-modal app-dialog" role="dialog" aria-modal="true" aria-labelledby="app-dialog-title">
      <div className={`app-modal__panel app-dialog__panel app-dialog__panel--${dialog.tone ?? 'default'}`}>
        <div className="app-dialog__icon">
          {dialog.tone === 'danger' || dialog.tone === 'warning' ? <IssuesIcon size={34} /> : <CheckIcon size={34} />}
        </div>
        <div className="app-dialog__body">
          <span className="eyebrow">BIPTAG</span>
          <h2 id="app-dialog-title">{dialog.title}</h2>
          {dialog.message && <p>{dialog.message}</p>}
          {dialog.kind === 'prompt' && (
            <input
              className="text-input"
              autoFocus
              placeholder={dialog.placeholder}
              value={promptValue}
              onChange={(event) => setPromptValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') finish(promptValue);
                if (event.key === 'Escape') finish(null);
              }}
            />
          )}
        </div>
        <div className="app-dialog__actions">
          {dialog.kind !== 'alert' && (
            <button className="button button--ghost button--full" onClick={() => finish(dialog.kind === 'confirm' ? false : null)}>
              {dialog.kind === 'prompt' ? dialog.cancelLabel ?? 'Cancelar' : dialog.cancelLabel ?? 'Voltar'}
            </button>
          )}
          <button
            className={`button button--full ${dialog.tone === 'danger' ? 'button--danger' : 'button--primary'}`}
            onClick={() => finish(dialog.kind === 'prompt' ? promptValue : true)}
          >
            {dialog.confirmLabel ?? (dialog.kind === 'alert' ? 'Entendi' : 'Confirmar')}
          </button>
        </div>
      </div>
    </div>
  );
}

function HomeView({
  directoryResetKey,
  audits,
  activeAudit,
  onSelectAudit,
  onResumeAudit,
  onDeleteAudit,
  onRegister,
  onClearAudit,
  onImportCreated,
  onIssues,
  onKnownIssues,
  setToast
}: {
  directoryResetKey: number;
  audits: Audit[];
  activeAudit: Audit | null;
  onSelectAudit: (audit: Audit) => void;
  onResumeAudit: (audit: Audit) => void;
  onDeleteAudit: (audit: Audit) => void;
  onRegister: (farmId?: string) => void;
  onClearAudit: () => void;
  onImportCreated: (auditId: string) => void;
  onIssues: () => void;
  onKnownIssues: () => void;
  setToast: (value: string) => void;
}) {
  const [showCreateFarmModal, setShowCreateFarmModal] = useState(false);
  const assignments = useLiveQuery(
    () => activeAudit ? db.tagAssignments.where('auditId').equals(activeAudit.id).toArray() : Promise.resolve<TagAssignment[]>([]),
    [activeAudit?.id],
    [] as TagAssignment[]
  );
  const records = useLiveQuery(
    () => activeAudit ? db.auditRecords.where('auditId').equals(activeAudit.id).toArray() : Promise.resolve<AuditRecord[]>([]),
    [activeAudit?.id],
    [] as AuditRecord[]
  );
  const effectiveAssignments = useLiveQuery(
    () => activeAudit ? db.effectiveTagAssignments.where('auditId').equals(activeAudit.id).toArray() : Promise.resolve<EffectiveTagAssignment[]>([]),
    [activeAudit?.id],
    [] as EffectiveTagAssignment[]
  );
  const knownIssues = useLiveQuery(
    () => activeAudit ? db.knownIssues.where('auditId').equals(activeAudit.id).toArray() : Promise.resolve<KnownIssue[]>([]),
    [activeAudit?.id],
    [] as KnownIssue[]
  );

  const currentRecords = records.filter((record) => record.isCurrent !== false);
  const metrics = useMemo(() => {
    const correct = currentRecords.filter((record) => record.status === 'correct').length;
    const problems = currentRecords.filter((record) => record.status !== 'correct').length;
    const auditedUnique = countAuditedBaseTags(effectiveAssignments, currentRecords);
    const total = activeAudit?.validTags ?? activeAudit?.totalTags ?? 0;
    return {
      ...getFieldReadingProgress(records, effectiveAssignments, total, assignments),
      correct,
      problems,
      auditedUnique,
      pending: Math.max(total - auditedUnique, 0),
      percent: total ? Math.min(Math.round((auditedUnique / total) * 100), 100) : 0
    };
  }, [currentRecords, records, effectiveAssignments, assignments, activeAudit]);
  async function pauseAudit() {
    if (!activeAudit || activeAudit.status === 'finished') return;
    const now = new Date().toISOString();
    await db.audits.update(activeAudit.id, { status: 'paused', pausedAt: now, updatedAt: now, lastActivityAt: now });
    setToast('Auditoria pausada. Você pode continuar outro dia neste aparelho.');
  }

  async function finishAudit() {
    if (!activeAudit || activeAudit.status === 'finished') return;
    const pendingTags = effectiveAssignments.filter((item) => item.status === 'pending');
    if (pendingTags.length) {
      const review = await appDialog.confirm({
        title: 'Revisar tags pendentes?',
        message: `Existem ${pendingTags.length} SmartTags da base que ainda nao foram localizadas. Revise antes de finalizar para o relatorio ficar completo.`,
        confirmLabel: 'Abrir revisao',
        cancelLabel: 'Continuar depois',
        tone: 'warning'
      });
      if (review) onIssues();
      return;
    }
    const ok = await appDialog.confirm({
      title: 'Finalizar auditoria?',
      message: `Finalizar a auditoria de ${activeAudit.farmName}? Os dados continuam salvos para abrir depois, exportar relatorio e sincronizar no banco.`,
      confirmLabel: 'Finalizar',
      cancelLabel: 'Voltar',
      tone: 'success'
    });
    if (!ok) return;
    const now = new Date().toISOString();
    await db.audits.update(activeAudit.id, { status: 'finished', finishedAt: now, updatedAt: now, lastActivityAt: now });
    setToast('Auditoria finalizada e mantida no histórico.');
  }

  function handleImportCreated(auditId: string) {
    setShowCreateFarmModal(false);
    onImportCreated(auditId);
  }

  const createFarmModal = showCreateFarmModal ? (
    <div className="app-modal app-modal--create-audit" role="dialog" aria-modal="true" aria-labelledby="create-farm-title">
      <div className="app-modal__panel app-modal__panel--wide create-audit-modal">
        <div className="app-modal__header create-audit-modal__navigation">
          <button className="new-audit__back" onClick={() => setShowCreateFarmModal(false)}><ArrowLeftIcon size={17} />Voltar</button>
        </div>
        <ImportView onCreated={handleImportCreated} embedded />
      </div>
    </div>
  ) : null;

  if (!activeAudit) {
    return (
      <>
        <FarmDirectory key={directoryResetKey} audits={audits} onOpen={onSelectAudit} onResume={onResumeAudit} onCreate={() => setShowCreateFarmModal(true)} onDelete={onDeleteAudit} onRegister={onRegister} />
        {createFarmModal}
      </>
    );
  }

  return (
    <>
      <AuditSummary audit={activeAudit} metrics={metrics} assignments={assignments} knownIssueCount={knownIssues.length} onBack={onClearAudit} onContinue={() => onResumeAudit(activeAudit)} onPause={() => void pauseAudit()} onFinish={() => void finishAudit()} onReview={onIssues} onKnownIssues={onKnownIssues} />
      {createFarmModal}
    </>
  );
}

function LookupView({ audit, onNeedImport }: { audit: Audit | null; onNeedImport: () => void }) {
  const [lookupMode, setLookupMode] = useState<'animal' | 'tag'>('animal');
  const [searchValue, setSearchValue] = useState('');
  const records = useLiveQuery(
    () => audit ? db.auditRecords.where('auditId').equals(audit.id).toArray() : Promise.resolve<AuditRecord[]>([]),
    [audit?.id],
    [] as AuditRecord[]
  );
  const tagAssignments = useLiveQuery(
    () => audit ? db.tagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<TagAssignment[]>([]),
    [audit?.id],
    [] as TagAssignment[]
  );
  const effectiveAssignments = useLiveQuery(
    () => audit ? db.effectiveTagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<EffectiveTagAssignment[]>([]),
    [audit?.id],
    [] as EffectiveTagAssignment[]
  );

  const currentRecords = records.filter((record) => record.isCurrent !== false);
  const lookupPrefix = audit?.tagPattern?.prefix ?? '';
  const lookupRestLength = Math.max((audit?.tagPattern?.length ?? MAX_SMARTTAG_DIGITS) - lookupPrefix.length, 0);
  const normalizedSearch = searchValue.replace(/[^0-9A-Za-z_-]/g, '').trim();
  const normalizedTagSearch = searchValue.replace(/[^0-9]/g, '').trim();
  const composedTagSearch = lookupMode === 'tag' && lookupPrefix && normalizedTagSearch && !normalizedTagSearch.startsWith(lookupPrefix)
    ? `${lookupPrefix}${normalizedTagSearch}`
    : normalizedTagSearch;
  const lookupResult = useMemo(() => {
    const query = lookupMode === 'animal' ? normalizedSearch : composedTagSearch;
    if (!query) return null;

    if (lookupMode === 'tag') {
      const assignment = tagAssignments.find((item) => item.tagNumber === query) ?? null;
      const effective = effectiveAssignments.find((item) => item.tagNumber === query) ?? null;
      const record = currentRecords
        .filter((item) => item.tagNumber === query)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.scannedAt.localeCompare(a.scannedAt))[0] ?? null;
      return {
        mode: lookupMode,
        query,
        tags: assignment || effective || record
          ? [{ tagNumber: query, assignment, effective, record }]
          : []
      };
    }

    const assignments = tagAssignments.filter((assignment) => assignment.expectedAnimal === query);
    const recordMatches = currentRecords.filter(
      (record) =>
        record.expectedAnimal === query ||
        record.observedAnimal === query ||
        record.effectiveAnimal === query
    );
    const effectiveMatches = effectiveAssignments.filter(
      (item) => item.originalAnimal === query || item.effectiveAnimal === query
    );
    const tagNumbers = Array.from(new Set([
      ...assignments.map((assignment) => assignment.tagNumber),
      ...recordMatches.map((record) => record.tagNumber),
      ...effectiveMatches.map((item) => item.tagNumber)
    ]));
    const latestRecordForTag = (tagNumber: string) =>
      recordMatches
        .filter((record) => record.tagNumber === tagNumber)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.scannedAt.localeCompare(a.scannedAt))[0] ?? null;

    return {
      mode: lookupMode,
      query,
      tags: tagNumbers.map((tagNumber) => {
        const assignment = assignments.find((item) => item.tagNumber === tagNumber) ?? tagAssignments.find((item) => item.tagNumber === tagNumber) ?? null;
        const effective = effectiveMatches.find((item) => item.tagNumber === tagNumber) ?? effectiveAssignments.find((item) => item.tagNumber === tagNumber) ?? null;
        const record = latestRecordForTag(tagNumber) ?? currentRecords.find((item) => item.tagNumber === tagNumber) ?? null;
        return { tagNumber, assignment, effective, record };
      })
    };
  }, [lookupMode, normalizedSearch, composedTagSearch, tagAssignments, currentRecords, effectiveAssignments]);

  if (!audit) {
    return (
      <section className="page page--centered">
        <EmptyState
          icon={<CowIcon size={42} />}
          title="Sem fazenda aberta"
          text="Abra uma fazenda para consultar a SmartTag pelo numero do brinco."
          action={<button className="button button--primary" onClick={onNeedImport}>Criar auditoria</button>}
        />
      </section>
    );
  }

  return (
    <section className="page lookup-page">
      <div className="section-heading lookup-heading">
        <div>
          <span className="eyebrow">CONSULTA DA FAZENDA</span>
          <h1>Consultar base</h1>
          <p>{audit.farmName} - busque sem registrar leitura.</p>
        </div>
      </div>

      <div className="animal-lookup-card animal-lookup-card--page">
        <div className="animal-lookup-card__header">
          {lookupMode === 'animal' ? <CowIcon size={28} /> : <TagIcon size={28} />}
          <div>
            <span className="eyebrow">BUSCA RAPIDA</span>
            <h2>{lookupMode === 'animal' ? 'Brinco do animal' : 'SmartTag'}</h2>
          </div>
        </div>

        <div className="segmented-toggle" role="tablist" aria-label="Tipo de consulta">
          <span className={`segmented-toggle__thumb ${lookupMode === 'tag' ? 'is-right' : ''}`} />
          <button type="button" className={lookupMode === 'animal' ? 'is-active' : ''} onClick={() => { setLookupMode('animal'); setSearchValue(''); }}>
            Animal
          </button>
          <button type="button" className={lookupMode === 'tag' ? 'is-active' : ''} onClick={() => { setLookupMode('tag'); setSearchValue(''); }}>
            Tag
          </button>
        </div>

        <div className="animal-lookup-card__search">
          {lookupMode === 'tag' && lookupPrefix ? (
            <div className="tag-compose-input tag-compose-input--lookup">
              <span>{lookupPrefix}</span>
              <input
                className="text-input"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={lookupRestLength ? `${lookupRestLength} finais` : 'SmartTag'}
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>
          ) : (
            <input
              className="text-input"
              inputMode="numeric"
              placeholder={lookupMode === 'animal' ? 'Ex.: 4105' : '9840000...'}
              value={searchValue}
              onChange={(event) => setSearchValue(lookupMode === 'animal' ? event.target.value.replace(/[^0-9A-Za-z_-]/g, '') : event.target.value.replace(/[^0-9]/g, ''))}
            />
          )}
          {searchValue && <button className="button button--ghost" onClick={() => setSearchValue('')}>Limpar</button>}
        </div>

        {lookupMode === 'animal' && <AnimalWatchLookup key={audit.id} farmName={audit.farmName} animal={normalizedSearch} records={records} onSelectAnimal={animal => setSearchValue(animal)} />}

        {!lookupResult && (
          <div className="animal-lookup-empty animal-lookup-empty--idle">
            <ScanIcon size={24} />
            <span>A consulta nao altera a auditoria.</span>
          </div>
        )}

        {lookupResult && (
          lookupResult.tags.length ? (
            <div className="animal-lookup-results">
              {lookupResult.tags.map(({ tagNumber, assignment, effective, record }) => {
                const action = operationalActionLabel(record?.operationalAction) || (record ? statusLabel(record.status) : '');
                const status = action || (effective && effective.status !== 'pending' ? 'Alterado na auditoria' : 'Cadastro Nedap');
                const animalAnswer = effective?.effectiveAnimal ?? record?.effectiveAnimal ?? assignment?.expectedAnimal ?? record?.observedAnimal ?? record?.expectedAnimal ?? null;
                const isTagSearch = lookupMode === 'tag';
                const primaryLabel = isTagSearch ? 'ANIMAL' : 'SMARTTAG';
                const primaryValue = isTagSearch ? (animalAnswer ?? 'SEM ANIMAL VINCULADO') : tagNumber;
                const secondaryLabel = isTagSearch ? 'SmartTag' : 'Animal';
                const secondaryValue = isTagSearch ? tagNumber : lookupResult.query;
                const detail = record
                  ? `Nedap ${record.expectedAnimal ?? 'sem vinculo'} | campo ${record.observedAnimal ?? 'nao informado'}`
                  : effective?.effectiveAnimal && effective.effectiveAnimal !== assignment?.expectedAnimal
                    ? `Cadastro ${effective.originalAnimal ?? 'sem vinculo'} | atual ${effective.effectiveAnimal}`
                    : `Animal ${assignment?.expectedAnimal ?? effective?.originalAnimal ?? 'sem vinculo'}`;
                return (
                  <div className={`animal-lookup-result animal-lookup-result--answer ${isTagSearch ? 'animal-lookup-result--tag-query' : 'animal-lookup-result--animal-query'} ${isTagSearch && !animalAnswer ? 'is-empty-link' : ''}`} key={tagNumber}>
                    {isTagSearch ? <AnimalIcon size={26} /> : <TagIcon size={26} />}
                    <div className="animal-lookup-result__content">
                      <span className="animal-lookup-result__status">{status}</span>
                      <div className="animal-lookup-result__primary">
                        <span>{primaryLabel}</span>
                        <strong>{primaryValue}</strong>
                      </div>
                      <div className="animal-lookup-result__secondary">
                        <span>{secondaryLabel}</span>
                        <strong>{secondaryValue}</strong>
                      </div>
                      <small>{detail}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="animal-lookup-empty animal-lookup-empty--answer">
              <IssuesIcon size={22} />
              <div>
                <strong>{lookupMode === 'animal' ? 'SEM SMARTTAG VINCULADA' : 'TAG NAO ENCONTRADA'}</strong>
                <span>Nenhum resultado para {lookupMode === 'animal' ? 'animal' : 'tag'} {lookupResult.query} nesta base.</span>
              </div>
            </div>
          )
        )}
      </div>
    </section>
  );
}

function ImportView({ onCreated, embedded = false }: { onCreated: (auditId: string) => void; embedded?: boolean }) {
  useEffect(blockAppUpdates, []);
  const [farmName, setFarmName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [preparationOpen, setPreparationOpen] = useState(false);
  const [patternDraft, setPatternDraft] = useState<SmartTagPattern | null>(null);
  const [patternConfirmed, setPatternConfirmed] = useState(false);
  const [prepStep, setPrepStep] = useState<'summary' | 'pattern' | 'alerts'>('summary');
  const prepTitleRef = useRef<HTMLHeadingElement>(null);
  const prepBodyRef = useRef<HTMLDivElement>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [knownIssueSelection, setKnownIssueSelection] = useState<KnownIssueSelection>(emptyKnownIssueSelection);
  const knownIssueTag = knownIssueSelection.tagNumber;
  const [knownIssueType, setKnownIssueType] = useState<KnownIssueType>('reversed_collar');
  const [knownIssueNote, setKnownIssueNote] = useState('');
  const [knownIssueDrafts, setKnownIssueDrafts] = useState<KnownIssueDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!preview || !preparationOpen) return;
    prepTitleRef.current?.focus();
    prepBodyRef.current?.scrollTo({ top: 0 });
  }, [prepStep, Boolean(preview), preparationOpen]);

  function goToPrepStep(step: typeof prepStep) {
    setError(null);
    setPrepStep(step);
  }

  async function handleFile(selected: File | null) {
    setFile(selected);
    setPreparationOpen(false);
    setPreview(null);
    setPatternDraft(null);
    setPatternConfirmed(false);
    setPrepStep('summary');
    setKnownIssueDrafts([]);
    setKnownIssueSelection(emptyKnownIssueSelection());
    setKnownIssueNote('');
    setError(null);
    if (!selected) return;
    setBusy(true);
    try {
      const nextPreview = await parseNedapWorkbook(selected);
      setPreview(nextPreview);
      setPatternDraft(nextPreview.pattern);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler a planilha.');
    } finally {
      setBusy(false);
    }
  }

  function handleFileDrag(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDraggingFile(event.type === 'dragover' || event.type === 'dragenter');
  }

  function handleFileDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDraggingFile(false);
    if (busy) return;
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (!dropped) return;
    if (!/\.(xlsx|xls)$/i.test(dropped.name)) {
      setError('Arraste uma planilha .xlsx ou .xls exportada do Nedap.');
      return;
    }
    void handleFile(dropped);
  }

  const issuePattern = patternDraft ?? preview?.pattern ?? null;
  const knownIssueExpectedLength = issuePattern?.length ?? MAX_SMARTTAG_DIGITS;
  const knownIssueRestLength = Math.max(knownIssueExpectedLength - (issuePattern?.prefix.length ?? 0), 0);
  const knownIssuePreview = composeKnownIssueTag(knownIssueTag, issuePattern);

  function addKnownIssueDraft() {
    const normalizedTag = knownIssuePreview.trim();
    const validationError = knownIssueTagError(normalizedTag, preview?.assignments ?? [], issuePattern);
    if (validationError) {
      setError(validationError);
      return;
    }

    const nextDraft: KnownIssueDraft = {
      id: newId('known_draft'),
      tagNumber: normalizedTag,
      type: knownIssueType,
      note: knownIssueNote.trim()
    };
    setKnownIssueDrafts((current) => {
      const existing = current.find((item) => item.tagNumber === normalizedTag);
      if (existing) {
        return current.map((item) => item.tagNumber === normalizedTag ? { ...nextDraft, id: item.id } : item);
      }
      return [nextDraft, ...current];
    });
    setKnownIssueSelection(emptyKnownIssueSelection());
    setKnownIssueNote('');
    setError(null);
  }

  function removeKnownIssueDraft(id: string) {
    setKnownIssueDrafts((current) => current.filter((item) => item.id !== id));
    setError(null);
  }

  async function applyPattern() {
    if (!file || !patternDraft) return;
    if (!Number.isInteger(patternDraft.length) || patternDraft.length < 1
      || patternDraft.length < patternDraft.prefix.length || patternDraft.length > 30) {
      setError('Confira o padrão: o total deve ser maior ou igual ao prefixo e ter até 30 dígitos.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const nextPreview = await parseNedapWorkbook(file, patternDraft);
      setPreview(nextPreview);
      setPatternDraft(nextPreview.pattern);
      setPatternConfirmed(true);
      setPrepStep('alerts');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nao foi possivel aplicar o padrao.');
    } finally {
      setBusy(false);
    }
  }

  async function saveImport() {
    if (!file || !preview || !farmName.trim() || !patternConfirmed || prepStep !== 'alerts' || busy) return;
    if (knownIssueSelection.query.trim() || knownIssueNote.trim()) {
      setError('Há um erro em preenchimento. Toque em “Adicionar erro” ou limpe os campos antes de continuar.');
      return;
    }
    const invalidDraft = knownIssueDrafts.find((issue) => knownIssueTagError(issue.tagNumber, preview.assignments, preview.pattern));
    if (invalidDraft) {
      setError(`A SmartTag ${invalidDraft.tagNumber} não é válida para esta base. Remova o erro ou revise o padrão antes de continuar.`);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const auditId = newId('audit');
      const now = new Date().toISOString();
      const audit: Audit = {
        id: auditId,
        farmName: farmName.trim(),
        sourceFileName: file.name,
        createdAt: now,
        updatedAt: now,
        lastActivityAt: now,
        startedAt: now,
        status: 'in_progress',
        totalTags: preview.stats.totalTags,
        totalRows: preview.stats.totalRows,
        validTags: preview.stats.validTags,
        suspiciousTags: preview.stats.suspiciousTags,
        invalidTags: preview.stats.invalidTags,
        tagPattern: preview.pattern,
        linkedTags: preview.stats.linkedTags,
        issueCount: preview.issues.length + knownIssueDrafts.length
      };

      const assignmentRows = preview.assignments.map((assignment) => ({ ...assignment, id: newId('tag'), auditId }));
      const effectiveRows = assignmentRows.map((assignment) => ({
        id: newId('effective'),
        auditId,
        tagNumber: assignment.tagNumber,
        originalAnimal: assignment.expectedAnimal,
        effectiveAnimal: null,
        status: assignment.validationStatus === 'invalid_tag'
          ? 'invalid' as const
          : assignment.validationStatus === 'suspicious_tag'
            ? 'suspicious' as const
            : 'pending' as const,
        sourceAssignmentId: assignment.id,
        currentRecordId: null,
        relatedRecordId: null,
        updatedAt: now,
        syncedAt: null,
        syncStatus: 'pending' as const
      }));
      const knownIssueRows: KnownIssue[] = knownIssueDrafts.map((issue) => ({
        id: newId('known_issue'),
        auditId,
        tagNumber: issue.tagNumber,
        type: issue.type,
        note: issue.note || null,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending'
      }));

      await db.transaction('rw', db.audits, db.tagAssignments, db.effectiveTagAssignments, db.importIssues, db.knownIssues, async () => {
        await db.audits.add(audit);
        await db.tagAssignments.bulkAdd(assignmentRows);
        await db.effectiveTagAssignments.bulkAdd(effectiveRows);
        if (preview.issues.length) {
          await db.importIssues.bulkAdd(preview.issues.map((issue) => ({ ...issue, id: newId('issue'), auditId })));
        }
        if (knownIssueRows.length) await db.knownIssues.bulkAdd(knownIssueRows);
      });
      onCreated(auditId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar a auditoria.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`new-audit ${embedded ? 'embedded-import' : 'page'}`}>
      <NewAuditForm
        embedded={embedded}
        farmName={farmName}
        fileName={file?.name}
        tagCount={preview?.stats.totalTags}
        busy={busy}
        dragging={draggingFile}
        error={!preparationOpen ? error : null}
        onFarmChange={setFarmName}
        onFileChange={(selected) => void handleFile(selected)}
        onFileDrag={handleFileDrag}
        onFileDrop={handleFileDrop}
        onPrepare={() => setPreparationOpen(true)}
      />

      {preview && preparationOpen && (
        <div
          className={`import-prep-overlay import-prep-overlay--${prepStep}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-prep-title"
          aria-describedby="import-prep-description"
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return;
            const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)');
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === prepTitleRef.current)) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
        >
          <div className="import-prep-panel">
            <div className="import-prep-header">
              <div>
                <span className="eyebrow">{prepStep === 'summary' ? 'PREPARO DA AUDITORIA' : prepStep === 'pattern' ? 'ETAPA 1 DE 2 · PADRÃO' : 'ETAPA 2 DE 2 · ALERTAS'}</span>
                <h2 id="import-prep-title" ref={prepTitleRef} tabIndex={-1}>{prepStep === 'summary' ? farmName.trim() || 'Nova fazenda' : prepStep === 'pattern' ? 'Confirmar padrão' : 'Alertas de SmartTag'}</h2>
                <p>{prepStep === 'summary' ? file?.name : `${farmName.trim()} · ${file?.name}`}</p>
              </div>
              <button className="app-modal__close" disabled={busy} onClick={() => void handleFile(null)} aria-label="Fechar preparo e trocar arquivo">×</button>
            </div>

            <div className="import-prep-body" ref={prepBodyRef} key={prepStep}>
              <p className="import-prep-description" id="import-prep-description">
                {prepStep === 'summary'
                  ? 'Confira o resumo da planilha. Ao iniciar, vamos confirmar o padrão e preparar os alertas.'
                  : prepStep === 'pattern'
                    ? 'Confira o prefixo e o total de dígitos das tags da planilha antes de continuar.'
                    : 'Registre os erros de SmartTags. Se não houver nenhum, pode iniciar a conferência.'}
              </p>
              {prepStep === 'summary' && <>
              <section className="import-prep-section import-prep-section--farm">
                <label className="field-label" htmlFor="prep-farm">Nome da fazenda</label>
                <input id="prep-farm" className="text-input" placeholder="Ex.: Fazenda Santa Juliana" value={farmName} onChange={(event) => setFarmName(event.target.value)} />
              </section>

              <section className="import-prep-section import-prep-section--summary">
                <div className="import-prep-title-row">
                  <div><span className="eyebrow">BASE NEDAP</span><h3>Resumo reconhecido</h3></div>
                  <span className="import-prep-file">{file?.name}</span>
                </div>
                <div className="stats-grid import-prep-stats">
                  <StatCard label="Total de tags" value={preview.stats.totalTags} />
                  <StatCard label="Animais vinculados" value={preview.stats.linkedTags} />
                  <StatCard label="Tags sem vinculo" value={preview.stats.tagsWithoutAnimal} tone={preview.stats.tagsWithoutAnimal ? 'warning' : 'default'} />
                  <StatCard label="Animais multitag" value={preview.stats.animalsWithMultipleTags} tone={preview.stats.animalsWithMultipleTags ? 'warning' : 'default'} />
                </div>
              </section>

              {preview.issues.length > 0 && <section className="import-prep-section"><h3>Avisos da planilha</h3><ImportValidationIssues issues={preview.issues} /></section>}
              </>}

              {prepStep === 'pattern' && patternDraft && (
                  <section className="pattern-card import-prep-section import-prep-pattern">
                    <div>
                      <span className="eyebrow">PREFIXO DAS SMARTTAGS</span>
                      <h2>{patternDraft.prefix || 'Sem prefixo'}</h2>
                    </div>
                    <div className="pattern-card__fields">
                      <label>
                        <span>Prefixo</span>
                        <input className="text-input" inputMode="numeric" disabled={busy} value={patternDraft.prefix} onChange={(event) => { setPatternDraft({ ...patternDraft, prefix: event.target.value.replace(/[^0-9]/g, '') }); setPatternConfirmed(false); setError(null); }} />
                      </label>
                      <label>
                        <span>Total de dígitos</span>
                        <input className="text-input" inputMode="numeric" disabled={busy} value={patternDraft.length} onChange={(event) => { setPatternDraft({ ...patternDraft, length: Number(event.target.value.replace(/[^0-9]/g, '')) || 0 }); setPatternConfirmed(false); setError(null); }} />
                      </label>
                    </div>
                    <p className="import-prep-description">{knownIssueRestLength > 0 ? `Com esse padrão, você digitará apenas os ${knownIssueRestLength} dígitos finais da SmartTag.` : 'Com esse padrão, confira o número completo da SmartTag.'}</p>
                  </section>
              )}

              {prepStep === 'alerts' && <>
              <div className="import-prep-pattern-summary"><CheckIcon size={18} /><span>Padrão confirmado: {preview.pattern.prefix || 'sem prefixo'} · {preview.pattern.length} dígitos</span></div>
              <section className="import-prep-section prep-known-issues">
                <div className="import-prep-title-row">
                  <div><span className="eyebrow">ANTES DA ORDENHA</span><h3>Erros de SmartTags</h3></div>
                  <strong>{knownIssueDrafts.length}</strong>
                </div>
                <div className="prep-known-issues__form">
                  <KnownIssueTagPicker assignments={preview.assignments} pattern={issuePattern} selection={knownIssueSelection} disabled={busy} onChange={selection => { setKnownIssueSelection(selection); setError(null); }} />
                  <label className="field-label" htmlFor="prep-known-type">Tipo de erro</label>
                  <select id="prep-known-type" className="text-input" disabled={busy} value={knownIssueType} onChange={(event) => setKnownIssueType(event.target.value as KnownIssueType)}>
                    {KNOWN_ISSUE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <label className="field-label" htmlFor="prep-known-note">Observação opcional</label>
                  <input id="prep-known-note" className="text-input" disabled={busy} placeholder="Ex.: conferir posição do colar" value={knownIssueNote} onChange={(event) => setKnownIssueNote(event.target.value)} />
                  <button className="button button--secondary button--full" disabled={busy || !knownIssueSelection.tagNumber} onClick={addKnownIssueDraft}>Adicionar erro</button>
                  {error && <div className="alert alert--danger" role="alert"><IssuesIcon /> <span>{error}</span></div>}
                </div>
                {knownIssueDrafts.length > 0 ? (
                  <div className="prep-known-issues__list">
                    {knownIssueDrafts.map((issue) => (
                      <div className="prep-known-issue" key={issue.id}>
                        <IssuesIcon size={18} />
                        <div>
                          <strong>{knownIssueLabel(issue.type)}</strong>
                          <span>{issue.tagNumber}</span>
                          {issue.note && <small>{issue.note}</small>}
                        </div>
                        <button type="button" disabled={busy} onClick={() => removeKnownIssueDraft(issue.id)} aria-label="Remover erro">×</button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="prep-known-issues__empty">Cadastre aqui tags invertidas, fora de uso ou com falha conhecida antes de entrar no campo.</p>
                )}
              </section>
              </>}
            </div>

            <div className="import-prep-footer">
              {error && prepStep !== 'alerts' && <div className="alert alert--danger" role="alert"><IssuesIcon /> <span>{error}</span></div>}
              {prepStep === 'summary' && <>
              <div className="summary-strip">
                <span><CheckIcon /> Estrutura Nedap reconhecida</span>
                <span>{preview.stats.duplicateTags} duplicadas · {preview.issues.length} alertas · {knownIssueDrafts.length} erros de SmartTags</span>
              </div>
              <button className="button button--primary button--full button--large" disabled={!farmName.trim() || busy} onClick={() => goToPrepStep('pattern')}>
                Iniciar auditoria
              </button>
              </>}
              {prepStep !== 'summary' && <div className="import-prep-actions">
                <button className="button button--ghost" disabled={busy} onClick={() => goToPrepStep(prepStep === 'pattern' ? 'summary' : 'pattern')}><ArrowLeftIcon size={18} />{prepStep === 'pattern' ? 'Voltar ao resumo' : 'Voltar ao padrão'}</button>
                <button className="button button--primary button--large" disabled={busy || (prepStep === 'alerts' && !patternConfirmed)} onClick={() => void (prepStep === 'pattern' ? applyPattern() : saveImport())}>
                  {busy ? (prepStep === 'pattern' ? 'Confirmando…' : 'Abrindo…') : prepStep === 'pattern' ? 'Confirmar e continuar' : 'Criar auditoria'}
                </button>
              </div>}
            </div>
          </div>
        </div>
      )}

    </section>
  );
}

function KnownIssuesView({
  audit,
  onNeedImport,
  setToast
}: {
  audit: Audit | null;
  onNeedImport: () => void;
  setToast: (value: string) => void;
}) {
  const knownIssues = useLiveQuery(
    () => audit ? db.knownIssues.where('auditId').equals(audit.id).toArray() : Promise.resolve<KnownIssue[]>([]),
    [audit?.id],
    [] as KnownIssue[]
  );
  const assignments = useLiveQuery(() => audit ? db.tagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<TagAssignment[]>([]), [audit?.id], [] as TagAssignment[]);
  const [tagSelection, setTagSelection] = useState<KnownIssueSelection>(emptyKnownIssueSelection);
  const tagNumber = tagSelection.tagNumber;
  const [type, setType] = useState<KnownIssueType>('never_sent_data');
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const composedKnownIssueTag = composeKnownIssueTag(tagNumber, audit?.tagPattern);

  if (!audit) {
    return (
      <section className="page page--centered">
        <EmptyState icon={<IssuesIcon size={42} />} title="Sem auditoria" text="Importe uma base antes de cadastrar erros de SmartTags." action={<button className="button button--primary" onClick={onNeedImport}>Importar planilha</button>} />
      </section>
    );
  }

  const activeAudit = audit;
  const normalizedFilter = filter.replace(/[^0-9]/g, '');
  const visibleIssues = knownIssues
    .filter((issue) => !normalizedFilter || issue.tagNumber.includes(normalizedFilter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  function resetForm() {
    setTagSelection(emptyKnownIssueSelection());
    setType('never_sent_data');
    setNote('');
    setEditingId(null);
  }

  function editKnownIssue(issue: KnownIssue) {
    setEditingId(issue.id);
    setTagSelection({ mode: 'tag', query: issue.tagNumber, tagNumber: issue.tagNumber });
    setType(issue.type);
    setNote(issue.note ?? '');
    scrollPageToTop('smooth');
  }

  async function saveKnownIssue() {
    const normalizedTag = composedKnownIssueTag.trim();
    const currentAssignments = await db.tagAssignments.where('[auditId+tagNumber]').equals([activeAudit.id, normalizedTag]).toArray();
    const validationError = knownIssueTagError(normalizedTag, currentAssignments, activeAudit.tagPattern);
    if (validationError) {
      setToast(validationError);
      return;
    }

    const now = new Date().toISOString();
    const existing = knownIssues.find((issue) => issue.tagNumber === normalizedTag && issue.id !== editingId);
    if (editingId) {
      await db.knownIssues.update(editingId, {
        tagNumber: normalizedTag,
        type,
        note: note.trim() || null,
        updatedAt: now,
        syncStatus: 'pending'
      });
      setToast('Erro de SmartTag atualizado.');
      resetForm();
      return;
    }

    if (existing) {
      await db.knownIssues.update(existing.id, {
        type,
        note: note.trim() || null,
        updatedAt: now,
        syncStatus: 'pending'
      });
      setToast('Erro de SmartTag atualizado para esta tag.');
      resetForm();
      return;
    }

    await db.knownIssues.add({
      id: newId('known_issue'),
      auditId: activeAudit.id,
      tagNumber: normalizedTag,
      type,
      note: note.trim() || null,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending'
    });
    setToast('Erro de SmartTag cadastrado.');
    resetForm();
  }

  async function removeKnownIssue(issue: KnownIssue) {
    const ok = await appDialog.confirm({
      title: 'Remover erro de SmartTag?',
      message: `A tag ${issue.tagNumber} deixara de mostrar aviso automatico durante a leitura.`,
      confirmLabel: 'Remover',
      cancelLabel: 'Cancelar',
      tone: 'danger'
    });
    if (!ok) return;
    await db.knownIssues.delete(issue.id);
    if (editingId === issue.id) resetForm();
    setToast('Erro de SmartTag removido.');
  }

  return (
    <section className="page known-issues-page">
      <div className="section-heading">
        <div><span className="eyebrow">SMARTTAG</span><h1>Erros de SmartTags</h1><p>Busque pelo animal ou pela tag.</p></div>
        <ContextHelp title="Erros de SmartTags"><p>Confira o animal e a SmartTag antes de selecionar o cadastro. O erro pertence à tag escolhida e gera um aviso durante a leitura.</p><p>Para procurar um animal, use a estrela na consulta por brinco.</p></ContextHelp>
      </div>

      <div className="form-card known-issue-form">
        <KnownIssueTagPicker assignments={assignments} pattern={audit.tagPattern} selection={tagSelection} onChange={setTagSelection} />

        <label className="field-label" htmlFor="known-type">Tipo</label>
        <select id="known-type" className="text-input" value={type} onChange={(event) => setType(event.target.value as KnownIssueType)}>
          {KNOWN_ISSUE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>

        <label className="field-label" htmlFor="known-note">Observacao opcional</label>
        <textarea id="known-note" className="text-input known-issue-note" rows={3} placeholder="Ex.: conferir posicao do colar na proxima passagem" value={note} onChange={(event) => setNote(event.target.value)} />

        <button className="button button--primary button--full" disabled={!tagSelection.tagNumber} onClick={() => void saveKnownIssue()}>
          {editingId ? 'Atualizar erro de SmartTag' : 'Adicionar erro de SmartTag'}
        </button>
        {editingId && <button className="button button--ghost button--full" onClick={resetForm}>Cancelar edicao</button>}
      </div>

      <div className="section-heading section-heading--compact">
        <div><span className="eyebrow">LISTA</span><h2>{knownIssues.length} {knownIssues.length === 1 ? 'erro de SmartTag' : 'erros de SmartTags'}</h2></div>
      </div>
      <input className="text-input" inputMode="numeric" placeholder="Filtrar por tag" value={filter} onChange={(event) => setFilter(event.target.value.replace(/[^0-9]/g, ''))} />

      <div className="issue-list">
        {visibleIssues.length ? visibleIssues.map((issue) => (
          <KnownIssueCard key={issue.id} issue={issue} animal={Array.from(new Set(assignments.filter(item => item.tagNumber === issue.tagNumber).map(item => item.expectedAnimal).filter(Boolean))).join(', ') || null} onEdit={editKnownIssue} onRemove={(item) => void removeKnownIssue(item)} />
        )) : <p className="muted-block">Nenhum erro de SmartTag cadastrado.</p>}
      </div>
    </section>
  );
}

function KnownIssueCard({
  issue,
  animal,
  onEdit,
  onRemove
}: {
  issue: KnownIssue;
  animal?: string | null;
  onEdit?: (issue: KnownIssue) => void;
  onRemove?: (issue: KnownIssue) => void;
}) {
  return (
    <div className="review-card review-card--warning">
      <span className="issue-row__icon"><IssuesIcon /></span>
      <div className="review-card__body">
        <strong>{knownIssueLabel(issue.type)}</strong>
        <span>Tag {issue.tagNumber}</span>
        {animal !== undefined && <span>Animal na planilha: {animal || 'Sem vínculo'}</span>}
        <div className="review-card__meta">
          <small>Acao sugerida: {knownIssueActionLabel(issue.type)}</small>
          <small>Atualizado: {formatDate(issue.updatedAt)}</small>
          {issue.note && <small>{issue.note}</small>}
        </div>
        {(onEdit || onRemove) && (
          <div className="known-issue-actions">
            {onEdit && <button className="button button--ghost" onClick={() => onEdit(issue)}>Editar</button>}
            {onRemove && <button className="button button--ghost" onClick={() => onRemove(issue)}>Remover</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function AuditView({
  audit,
  hhr5000,
  bluetoothReadHandler,
  pendingRead,
  onBack,
  onHome,
  onNeedImport,
  setToast,
  onPaused,
  onAuditChanged
}: {
  audit: Audit | null;
  hhr5000: HHR5000Reader;
  bluetoothReadHandler: RefObject<((tagNumber: string, rawValue: string) => void) | null>;
  pendingRead: RefObject<boolean>;
  onBack: () => void;
  onHome: () => void;
  onNeedImport: () => void;
  setToast: (value: string) => void;
  onPaused: () => void;
  onAuditChanged: (auditId: string) => void;
}) {
  const [readerActive, setReaderActive] = useState(false);
  const [readerMessage, setReaderMessage] = useState('Leitor NFC desativado');
  const [scan, setScan] = useState<ScanState | null>(null);
  const [observedAnimal, setObservedAnimal] = useState('');
  const [manualTag, setManualTag] = useState('');
  const [readMode, setReadMode] = useState<AuditReadMode>('choose');
  const manualMode = readMode === 'manual';
  const [showReaderSettings, setShowReaderSettings] = useState(false);
  const [nfcStarting, setNfcStarting] = useState(false);
  const [nfcError, setNfcError] = useState<string | null>(null);
  const [showPatternModal, setShowPatternModal] = useState(false);
  const [patternPrefixDraft, setPatternPrefixDraft] = useState('');
  const [patternLengthDraft, setPatternLengthDraft] = useState(String(MAX_SMARTTAG_DIGITS));
  const [decision, setDecision] = useState<DecisionState | null>(null);
  const [outcome, setOutcome] = useState<OutcomeState | null>(null);
  const [lastSuccess, setLastSuccess] = useState<AuditRecord | null>(null);
  const [savingReading, setSavingReading] = useState(false);
  const [correctionTarget, setCorrectionTarget] = useState<AuditRecord | null>(null);
  const [correctionDraft, setCorrectionDraft] = useState('');
  const [correctionEditing, setCorrectionEditing] = useState(false);
  const [correctionConfirming, setCorrectionConfirming] = useState(false);
  const [showCorrectOptions, setShowCorrectOptions] = useState(false);
  const [dismissedAttentionKey, setDismissedAttentionKey] = useState<string | null>(null);
  const [animalWatchAlert, setAnimalWatchAlert] = useState<{ watch: AnimalWatch; action: 'reading' | 'correction' } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const stopReader = useRef<null | (() => void)>(null);
  const lastRead = useRef<{ tag: string; at: number } | null>(null);
  const readInFlight = useRef(false);
  const savingReadingRef = useRef(false);
  const manualInputRef = useRef<HTMLInputElement>(null);
  const phoneReadHandler = useRef<((tag: string, raw: string) => void) | null>(null);
  const nfcAttempt = useRef<AbortController | null>(null);
  const currentReadMode = useRef(readMode);
  currentReadMode.current = readMode;
  const nfcExpectedLength = useRef(audit?.tagPattern?.length ?? MAX_SMARTTAG_DIGITS);
  nfcExpectedLength.current = audit?.tagPattern?.length ?? MAX_SMARTTAG_DIGITS;
  useEffect(() => {
    pendingRead.current = Boolean(scan && !outcome);
    return () => { pendingRead.current = false; };
  }, [scan, outcome, pendingRead]);

  useEffect(() => () => { nfcAttempt.current?.abort(); stopReader.current?.(); }, []);
  useEffect(() => {
    bluetoothReadHandler.current = handleHHR5000Read;
    phoneReadHandler.current = (tag, raw) => { if (audit && readMode === 'phone') void processRead(tag, raw, 'nfc'); };
    return () => { bluetoothReadHandler.current = null; phoneReadHandler.current = null; };
  });
  useEffect(() => {
    if (!audit) return;
    setPatternPrefixDraft(audit.tagPattern?.prefix ?? '');
    setPatternLengthDraft(String(audit.tagPattern?.length ?? MAX_SMARTTAG_DIGITS));
  }, [audit?.id, audit?.tagPattern?.prefix, audit?.tagPattern?.length]);
  useEffect(() => {
    if (!lastSuccess) return;
    const timer = window.setTimeout(() => {
      setLastSuccess(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [lastSuccess?.id]);
  useEffect(() => {
    if (lastSuccess && manualMode) manualInputRef.current?.focus({ preventScroll: true });
  }, [lastSuccess?.id, manualMode]);
  useEffect(() => {
    if (!manualMode || scan || outcome) return;
    const timer = window.setTimeout(() => {
      scrollPageToTop();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [manualMode, scan, outcome]);
  useEffect(() => {
    scrollPageToTop();
  }, [readMode, scan?.tagNumber, outcome?.kind, Boolean(decision)]);

  const auditRecords = useLiveQuery(
    () => audit ? db.auditRecords.where('auditId').equals(audit.id).toArray() : Promise.resolve<AuditRecord[]>([]),
    [audit?.id],
    [] as AuditRecord[]
  );
  const effectiveAssignments = useLiveQuery(
    () => audit ? db.effectiveTagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<EffectiveTagAssignment[]>([]),
    [audit?.id],
    [] as EffectiveTagAssignment[]
  );

  const latestConfirmedRecords = useMemo(
    () => auditRecords
      .filter((record) =>
        record.isCurrent !== false &&
        Boolean(record.observedAnimal) &&
        isConfirmedEvidence(record)
      )
      .sort((a, b) => (b.sequence ?? 0) - (a.sequence ?? 0) || b.scannedAt.localeCompare(a.scannedAt))
      .slice(0, 2),
    [auditRecords]
  );
  const manualRecentRecords = latestConfirmedRecords;

  const fieldMetrics = useMemo(() => {
    const current = auditRecords.filter((record) => record.isCurrent !== false);
    const auditedUnique = countAuditedBaseTags(effectiveAssignments, current);
    const issues = current.filter((record) => record.status !== 'correct').length;
    const total = audit?.validTags ?? audit?.totalTags ?? 0;
    return {
      ...getFieldReadingProgress(auditRecords, effectiveAssignments, total),
      auditedUnique,
      issues,
      pending: Math.max(total - auditedUnique, 0),
      percent: total ? Math.min(Math.round((auditedUnique / total) * 100), 100) : 0
    };
  }, [auditRecords, effectiveAssignments, audit]);

  if (!audit) {
    return (
      <section className="page page--centered">
        <EmptyState icon={<ImportIcon size={42} />} title="Nenhuma base importada" text="Importe o Tags.xlsx antes de iniciar a leitura das SmartTags." action={<button className="button button--primary" onClick={onNeedImport}>Importar planilha</button>} />
      </section>
    );
  }

  if (audit.status === 'finished') {
    return (
      <section className="page page--centered audit-finished-page">
        <EmptyState icon={<CheckIcon size={42} />} title="Auditoria finalizada" text="Esta auditoria está bloqueada para novas leituras. Os resultados continuam disponíveis em Revisão e no relatório." action={<button className="button button--primary" onClick={onNeedImport}>Criar nova auditoria</button>} />
      </section>
    );
  }

  const activeAudit = audit;

  function handleHHR5000Read(tagNumber: string, rawValue: string) {
    if (!audit || audit.status === 'finished' || readMode !== 'bluetooth') return;
    if (tagNumber.length !== (audit.tagPattern?.length ?? MAX_SMARTTAG_DIGITS)) return;
    void processRead(tagNumber, rawValue, 'bluetooth');
  }

  async function processRead(tagNumber: string, rawValue = tagNumber, source: AuditRecord['source'] = 'nfc') {
    const normalized = tagNumber.replace(/[^0-9]/g, '').trim();
    if (!normalized) return false;
    if (source !== 'manual' && /^0+$/.test(normalized)) return false;
    if (savingReadingRef.current || readInFlight.current || scan || outcome || decision) {
      if (source !== 'manual' && lastRead.current?.tag !== normalized) setToast('Conclua a tag atual antes de ler outra.');
      return false;
    }
    if (correctionTarget || showPatternModal || showReaderSettings) return false;
    const now = Date.now();
    if (source !== 'manual' && lastRead.current?.tag === normalized && now - lastRead.current.at < 1800) return false;
    lastRead.current = { tag: normalized, at: now };
    readInFlight.current = true;
    setLastSuccess(null);

    try {
    const [assignment, existingRecord, knownIssue] = await Promise.all([
      db.tagAssignments.where('[auditId+tagNumber]').equals([activeAudit.id, normalized]).first(),
      getCurrentRecord(activeAudit.id, normalized),
      db.knownIssues.where('[auditId+tagNumber]').equals([activeAudit.id, normalized]).first()
    ]);
    const patternCheck = activeAudit.tagPattern ? validateSmartTag(normalized, activeAudit.tagPattern) : null;
    const patternWarning = patternCheck && patternCheck.status !== 'valid_tag'
      ? { status: patternCheck.status, reason: patternCheck.reason }
      : null;
    const related = await getRelatedContext(activeAudit.id, assignment ?? null);

    setObservedAnimal('');
    setDecision(null);
    setOutcome(null);
    setShowCorrectOptions(false);
    setDismissedAttentionKey(null);
    setScan({
      tagNumber: normalized,
      rawValue,
      assignment: assignment ?? null,
      existingRecord,
      related,
      patternWarning,
      patternConfirmed: !patternWarning,
      knownIssue: knownIssue ?? null,
      source
    });
    setReaderMessage(`Tag lida: ${normalized}`);
    setNfcError(null);
    feedbackCorrect();
    return true;
    } catch (err) {
      readInFlight.current = false;
      lastRead.current = null;
      setToast(err instanceof Error ? err.message : 'Não foi possível consultar esta tag. Tente novamente.');
      return false;
    }
  }

  async function activateReader() {
    if (nfcAttempt.current && !nfcAttempt.current.signal.aborted && !stopReader.current) return;
    const controller = new AbortController();
    nfcAttempt.current?.abort();
    nfcAttempt.current = controller;
    setReaderActive(false);
    setNfcStarting(true);
    setNfcError(null);
    try {
      setReaderMessage('Solicitando acesso ao NFC…');
      stopReader.current?.();
      stopReader.current = null;
      const stop = await startNfcReader(
        (result) => { if (currentReadMode.current === 'phone') phoneReadHandler.current?.(result.tagNumber, result.rawValue); },
        (message) => { if (!readInFlight.current) { setNfcError(message); feedbackWarning(); } },
        controller.signal,
        () => nfcExpectedLength.current
      );
      if (controller.signal.aborted) { stop(); return; }
      stopReader.current = stop;
      setReaderActive(true);
      const now = new Date().toISOString();
      void db.audits.update(activeAudit.id, { status: 'in_progress', pausedAt: undefined, updatedAt: now, lastActivityAt: now })
        .catch(() => setToast('O NFC está ativo. Não foi possível atualizar o estado local da auditoria; tente salvar novamente.'));
      setReaderMessage('Leitor ativo. Aproxime uma SmartTag.');
    } catch (err) {
      if (controller.signal.aborted) return;
      controller.abort();
      stopReader.current?.();
      stopReader.current = null;
      setReaderActive(false);
      setNfcError(describeReaderError(err, 'nfc').message);
      setReaderMessage('Não foi possível ativar o NFC. Confira as orientações abaixo e tente novamente.');
      feedbackWarning();
    } finally {
      if (nfcAttempt.current === controller) {
        setNfcStarting(false);
        if (!stopReader.current) nfcAttempt.current = null;
      }
    }
  }

  function deactivateReader() {
    nfcAttempt.current?.abort();
    nfcAttempt.current = null;
    stopReader.current?.();
    stopReader.current = null;
    setReaderActive(false);
    setNfcStarting(false);
    setNfcError(null);
    setReaderMessage('Leitor NFC desativado');
  }

  async function runFieldSave(operation: () => Promise<void>) {
    if (savingReadingRef.current) return;
    savingReadingRef.current = true;
    setSavingReading(true);
    try { await operation(); }
    catch (error) {
      setToast(error instanceof Error ? error.message : 'Não foi possível salvar. Tente novamente.');
      feedbackWarning();
    } finally {
      savingReadingRef.current = false;
      setSavingReading(false);
    }
  }

  async function pauseForWatchedAnimal(animal: string, action: 'reading' | 'correction') {
    const watch = await getAnimalWatch(activeAudit.farmName, animal);
    if (watch?.status !== 'looking') return false;
    setAnimalWatchAlert({ watch, action });
    feedbackWarning();
    return true;
  }

  async function continueWatchedAnimal(found: boolean) {
    if (!animalWatchAlert) return;
    if (found) await markAnimalFound(animalWatchAlert.watch.id);
    const action = animalWatchAlert.action;
    setAnimalWatchAlert(null);
    if (action === 'correction') await confirmCorrection(true);
    else await evaluateObserved(true);
  }

  async function evaluateObserved(skipAnimalWatch = false) {
    if (!scan) return;
    const observed = observedAnimal.trim() || null;
    if (!observed) {
      setToast('Digite o brinco visto ou escolha Tag sem animal / Não consegui confirmar.');
      return;
    }

    if (!skipAnimalWatch && await pauseForWatchedAnimal(observed, 'reading')) return;

    const status = await classifyReading(activeAudit.id, scan.tagNumber, scan.assignment, observed);
    if (status === 'correct') {
      const saved = await saveReading({
        auditId: activeAudit.id,
        tagNumber: scan.tagNumber,
        assignment: scan.assignment,
        expectedAnimal: scan.assignment?.expectedAnimal ?? null,
        observedAnimal: observed,
        status,
        fieldDecision: 'confirmed_match',
        source: scan.source,
        existingRecord: scan.existingRecord,
        operationalAction: 'keep_tag'
      });
      feedbackCorrect();
      resetForNext('Tag correta e salva. Pronto para a próxima leitura.');
      setLastSuccess(saved);
      onAuditChanged(activeAudit.id);
      return;
    }

    setDecision({ status, observedAnimal: observed, animalTagContext: await getAnimalTagContext(activeAudit.id, observed), typoCandidates: status === 'possible_typo' ? await getPossibleTagTypos(activeAudit.id, scan.tagNumber, observed) : [] });
    feedbackWarning();
  }

  async function confirmPhysicalFact() {
    if (!scan || !decision) return;
    const movementOrigin = scan.existingRecord?.operationalAction === 'remove_tag'
      ? scan.existingRecord.observedAnimal ?? scan.existingRecord.expectedAnimal ?? scan.assignment?.expectedAnimal ?? null
      : null;
    const isTagMovement = Boolean(movementOrigin && decision.observedAnimal && movementOrigin !== decision.observedAnimal);
    const movementNote = decision.status === 'possible_typo'
      ? `Possível erro de digitação na planilha para o animal ${decision.observedAnimal}. Tag lida: ${scan.tagNumber}. Cadastro(s) semelhante(s): ${decision.typoCandidates.map((item) => item.tagNumber).join(', ')}. Confirmar o cadastro antes de alterar o Nedap.`
      : isTagMovement
      ? `Movimentacao de tag: remover vinculo do animal ${movementOrigin} e vincular a SmartTag ${scan.tagNumber} ao animal ${decision.observedAnimal}.`
      : null;
    const operationalAction: OperationalAction = isTagMovement ? 'move_tag' : defaultOperationalAction(decision.status);
    const saved = await saveReading({
      auditId: activeAudit.id,
      tagNumber: scan.tagNumber,
      assignment: scan.assignment,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: decision.observedAnimal,
      status: decision.status,
      fieldDecision: 'confirmed_physical_animal',
      source: scan.source,
      existingRecord: scan.existingRecord,
      actionNote: movementNote,
      operationalAction
    });

    if (saved.status === 'divergence' || saved.status === 'reassignment') {
      const swap = await detectReciprocalSwap(saved);
      if (swap) {
        setScan((currentScan) => currentScan ? { ...currentScan, existingRecord: swap.current } : currentScan);
        setOutcome({ kind: 'swap', title: 'Troca relacionada identificada', current: swap.current, other: swap.other });
        setDecision(null);
        feedbackWarning();
        onAuditChanged(activeAudit.id);
        return;
      }
    }

    setScan((currentScan) => currentScan ? { ...currentScan, existingRecord: saved } : currentScan);
    setOutcome({
      kind: 'issue',
      status: saved.status,
      title: issueSavedTitle(saved.status),
      message: issueSavedMessage(saved.status, saved.observedAnimal),
      tagNumber: saved.tagNumber,
      expectedAnimal: saved.expectedAnimal,
      observedAnimal: saved.observedAnimal
    });
    setDecision(null);
    feedbackWarning();
    onAuditChanged(activeAudit.id);
  }

  async function couldNotConfirm() {
    if (!scan) return;
    const saved = await saveReading({
      auditId: activeAudit.id,
      tagNumber: scan.tagNumber,
      assignment: scan.assignment,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: observedAnimal.trim() || null,
      status: 'unconfirmed',
      fieldDecision: 'could_not_confirm',
      source: scan.source,
      existingRecord: scan.existingRecord
    });
    setDecision(null);
    setScan({ ...scan, existingRecord: saved });
    setOutcome({
      kind: 'issue',
      status: saved.status,
      title: 'Separado para revisão',
      message: 'Você não precisou decidir o problema agora. O BIPTAG guardou esta leitura nas pendências.',
      tagNumber: scan.tagNumber,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: observedAnimal.trim() || null
    });
    onAuditChanged(activeAudit.id);
  }

  async function markTagWithoutAnimal() {
    if (!scan) return;
    const hasNedapLink = Boolean(scan.assignment?.expectedAnimal);
    const saved = await saveReading({
      auditId: activeAudit.id,
      tagNumber: scan.tagNumber,
      assignment: scan.assignment,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: null,
      status: 'tag_stored',
      fieldDecision: 'tag_without_animal',
      source: scan.source,
      existingRecord: scan.existingRecord,
      operationalAction: hasNedapLink ? 'remove_tag' : null,
      actionNote: hasNedapLink
        ? 'Tag lida fisicamente sem animal. Remover vinculo no Nedap depois da auditoria.'
        : 'Tag ja estava sem animal no Nedap. Nenhuma correcao necessaria.'
    });
    setDecision(null);
    setScan({ ...scan, existingRecord: saved });
    setOutcome({
      kind: 'action',
      title: 'Tag sem animal',
      message: hasNedapLink
        ? 'A tag foi registrada como guardada/sem animal. O relatorio vai pedir remover o vinculo no Nedap.'
        : 'A tag foi registrada como guardada/sem animal e ja estava sem vinculo no Nedap.',
      actionLabel: hasNedapLink ? 'REMOVER VINCULO' : 'SEM ACAO NEDAP',
      tagNumber: scan.tagNumber,
      animal: scan.assignment?.expectedAnimal ?? null
    });
    feedbackWarning();
    onAuditChanged(activeAudit.id);
  }

  async function markAnimalWithoutEarTag() {
    if (!scan) return;
    const saved = await saveReading({
      auditId: activeAudit.id,
      tagNumber: scan.tagNumber,
      assignment: scan.assignment,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: null,
      status: 'animal_without_ear_tag',
      fieldDecision: 'animal_without_ear_tag',
      source: scan.source,
      existingRecord: scan.existingRecord,
      operationalAction: null,
      note: 'SmartTag lida em animal sem brinco visual. Nao foi criado vinculo novo.',
      actionNote: 'Ocorrencia registrada sem alterar vinculo efetivo para outro animal.'
    });
    setDecision(null);
    setScan({ ...scan, existingRecord: saved });
    setOutcome({
      kind: 'issue',
      status: saved.status,
      title: 'Animal sem brinco',
      message: 'Ocorrencia salva. O BIPTAG nao inventou numero de animal nem criou movimento para esta SmartTag.',
      tagNumber: scan.tagNumber,
      expectedAnimal: scan.assignment?.expectedAnimal ?? null,
      observedAnimal: null
    });
    feedbackWarning();
    onAuditChanged(activeAudit.id);
  }

  async function saveTagOptions(record: AuditRecord, changes: Omit<Parameters<typeof updateConfirmedTagAction>[0], 'auditId' | 'recordId'>) {
    const updated = await updateConfirmedTagAction({ auditId: activeAudit.id, recordId: record.id, ...changes });
    if (!updated) {
      setToast('Esta leitura foi atualizada. Abra os detalhes da conferência mais recente.');
      setCorrectionTarget(null);
      return null;
    }
    setLastSuccess(null);
    setCorrectionTarget(null);
    setShowCorrectOptions(false);
    onAuditChanged(activeAudit.id);
    return updated;
  }

  async function removeCorrectTag(record: AuditRecord) {
    if (!await saveTagOptions(record, { action: 'remove_tag', actionNote: 'Remover vínculo desta tag no Nedap após a auditoria.' })) return;
    setOutcome({
      kind: 'action',
      title: 'Remoção registrada',
      message: 'O relatorio final vai listar esta SmartTag para remover o vinculo no Nedap depois da auditoria.',
      actionLabel: 'REMOVER VINCULO',
      tagNumber: record.tagNumber,
      animal: record.observedAnimal
    });
  }

  async function replaceCorrectTag(record: AuditRecord) {
    if (!await saveTagOptions(record, { action: 'replace_tag', actionNote: 'Substituir esta tag no Nedap após a auditoria.' })) return;
    setOutcome({
      kind: 'action',
      title: 'Substituição registrada',
      message: 'O relatorio final vai listar esta SmartTag como substituicao operacional para executar no Nedap.',
      actionLabel: 'SUBSTITUIR TAG',
      tagNumber: record.tagNumber,
      animal: record.observedAnimal
    });
  }

  async function addCorrectObservation(record: AuditRecord) {
    const note = await appDialog.prompt({
      title: 'Adicionar observacao',
      message: 'Escreva a observacao que deve aparecer no relatorio final desta SmartTag.',
      placeholder: 'Ex.: conferir colar na proxima ordenha',
      confirmLabel: 'Salvar observacao'
    });
    if (note === null) return;
    if (!await saveTagOptions(record, { note: note.trim() || 'Observação adicionada em campo.' })) return;
    setOutcome({
      kind: 'action',
      title: 'Observação salva',
      message: note.trim() || 'Observacao adicionada em campo.',
      actionLabel: 'OBSERVACAO',
      tagNumber: record.tagNumber,
      animal: record.observedAnimal
    });
  }

  async function markCorrectTagOutOfUse(record: AuditRecord) {
    const note = await appDialog.prompt({
      title: 'Tag fora de uso',
      message: 'Informe o motivo para o relatorio operacional.',
      placeholder: 'Ex.: colar retirado em campo',
      confirmLabel: 'Registrar'
    });
    if (note === null) return;
    if (!await saveTagOptions(record, { action: 'tag_out_of_use', actionNote: note.trim() || 'Tag marcada como fora de uso em campo.' })) return;
    setOutcome({
      kind: 'action',
      title: 'Tag fora de uso',
      message: note.trim() || 'Tag marcada como fora de uso em campo.',
      actionLabel: 'TAG FORA DE USO',
      tagNumber: record.tagNumber,
      animal: record.observedAnimal
    });
  }

  function correctObservedNumber() {
    setDecision(null);
    focusObservedInput();
  }

  function returnToConference(observed: string | null = null) {
    if (scan?.existingRecord && !scan.knownIssue && !scan.related.message) {
      setDismissedAttentionKey(`existing-${scan.tagNumber}-${scan.existingRecord.id}`);
    }
    setOutcome(null);
    setDecision(null);
    setShowCorrectOptions(false);
    if (observed) setObservedAnimal(observed);
    focusObservedInput();
  }

  function cancelCurrentRead() {
    resetForNext(readerActive ? 'Leitor ativo. Aproxime a proxima SmartTag.' : 'Leitura cancelada. Voce pode digitar outra tag.');
  }

  function selectReadMode(mode: typeof readMode) {
    if (readInFlight.current) return;
    deactivateReader();
    currentReadMode.current = mode;
    setReadMode(mode);
    setManualTag('');
    scrollPageToTop();
  }

  async function saveSmartTagPattern() {
    const prefix = patternPrefixDraft.replace(/[^0-9]/g, '');
    const length = Number(patternLengthDraft.replace(/[^0-9]/g, ''));

    if (!length || length < prefix.length || length > 30) {
      feedbackWarning();
      setToast('Confira o padrao: o total deve ser maior ou igual ao prefixo e no maximo 30 digitos.');
      return;
    }

    const nextPattern: SmartTagPattern = { prefix, length, numericOnly: true };
    const now = new Date().toISOString();
    await db.audits.update(activeAudit.id, {
      tagPattern: nextPattern,
      updatedAt: now,
      lastActivityAt: now
    });

    if (scan) {
      const patternCheck = validateSmartTag(scan.tagNumber, nextPattern);
      const patternWarning = patternCheck.status !== 'valid_tag'
        ? { status: patternCheck.status, reason: patternCheck.reason }
        : null;
      setScan({
        ...scan,
        patternWarning,
        patternConfirmed: !patternWarning
      });
    }

    setShowPatternModal(false);
    setToast(`Padrao SmartTag atualizado: ${prefix || 'sem prefixo'} / ${length} digitos.`);
    onAuditChanged(activeAudit.id);
  }

  function focusObservedInput() {
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
  }

  function resetForNext(message = 'Pronto para a próxima leitura.') {
    readInFlight.current = false;
    setScan(null);
    setDecision(null);
    setOutcome(null);
    setLastSuccess(null);
    setShowCorrectOptions(false);
    setDismissedAttentionKey(null);
    setObservedAnimal('');
    setReaderMessage(readerActive ? 'Leitor ativo. Aproxime a próxima SmartTag.' : message);
  }

  function openCorrection(record: AuditRecord) {
    setCorrectionTarget(record);
    setCorrectionDraft('');
    setCorrectionEditing(false);
    setCorrectionConfirming(false);
    setShowCorrectOptions(false);
  }

  function beginCorrection() {
    setCorrectionEditing(true);
    setCorrectionDraft('');
    setCorrectionConfirming(false);
  }

  async function confirmCorrection(skipAnimalWatch = false) {
    if (!correctionTarget) return;
    const observed = correctionDraft.replace(/[^0-9A-Za-z_-]/g, '').trim();
    if (!observed) {
      setToast('Digite o número correto do brinco.');
      return;
    }

    if (!skipAnimalWatch && await pauseForWatchedAnimal(observed, 'correction')) return;

    const assignment = await db.tagAssignments.where('[auditId+tagNumber]').equals([activeAudit.id, correctionTarget.tagNumber]).first();
    const corrected = await correctConfirmedReading({
      auditId: activeAudit.id,
      originalRecord: correctionTarget,
      assignment: assignment ?? null,
      observedAnimal: observed
    });
    if (!corrected) {
      setToast('Somente uma conferência confirmada pode ser corrigida.');
      return;
    }

    setCorrectionTarget(null);
    setCorrectionDraft('');
    setCorrectionEditing(false);
    setCorrectionConfirming(false);
    setToast(`Correção salva: ${corrected.observedAnimal}.`);
    resetForNext('Correção salva. Aproxime a próxima SmartTag.');
    onAuditChanged(activeAudit.id);
  }

  async function manualRead() {
    primeFeedbackAudio();
    const typed = manualTag.replace(/[^0-9]/g, '').trim();
    const tag = composeKnownIssueTag(typed, activeAudit.tagPattern);
    if (!tag) return;
    const expectedLength = activeAudit.tagPattern?.length ?? MAX_SMARTTAG_DIGITS;
    if (tag.length > expectedLength) {
      feedbackWarning();
      setToast(`SmartTag com ${tag.length} digitos. O limite esperado e ${expectedLength}.`);
      return;
    }
    if (await processRead(tag, tag, 'manual')) setManualTag('');
  }

  async function pauseAudit() {
    const now = new Date().toISOString();
    deactivateReader();
    await db.audits.update(activeAudit.id, { status: 'paused', pausedAt: now, updatedAt: now, lastActivityAt: now });
    setToast('Auditoria pausada e salva.');
    onAuditChanged(activeAudit.id);
    onPaused();
  }

  const fieldPageClass = [
    'page field-page audit-workspace',
    scan || outcome ? 'audit-workspace--confirming' : '',
    scan ? 'field-page--scanned' : '',
    `audit-workspace--${readMode}`,
    decision ? 'field-page--decision' : '',
    decision && !outcome ? 'audit-workspace--decision' : '',
    outcome ? `field-page--outcome-active field-page--outcome-${outcome.kind}` : ''
  ].filter(Boolean).join(' ');
  const manualPrefix = activeAudit.tagPattern?.prefix ?? '';
  const manualRestLength = Math.max((activeAudit.tagPattern?.length ?? 0) - manualPrefix.length, 0);
  const manualDigits = manualTag.replace(/[^0-9]/g, '');
  const manualPreviewTag = composeKnownIssueTag(manualDigits, activeAudit.tagPattern);
  const manualExpectedLength = activeAudit.tagPattern?.length ?? MAX_SMARTTAG_DIGITS;
  const manualTooLong = manualPreviewTag.length > manualExpectedLength;
  const patternPreviewSuffix = Math.max((Number(patternLengthDraft.replace(/[^0-9]/g, '')) || 0) - patternPrefixDraft.replace(/[^0-9]/g, '').length, 0);
  const attentionAlert = scan && !decision && !outcome && !scan.patternWarning
    ? scan.knownIssue
      ? {
          key: `known-${scan.tagNumber}-${scan.knownIssue.id}-${scan.related.message ?? ''}`,
          icon: <IssuesIcon size={42} />,
          eyebrow: 'ERRO DE SMARTTAG',
          title: knownIssueLabel(scan.knownIssue.type),
          message: `Ação sugerida: ${knownIssueActionLabel(scan.knownIssue.type)}. ${scan.knownIssue.note ?? 'Continue a auditoria com atenção.'}${scan.related.message ? ` Ocorrência relacionada: ${scan.related.message}` : ''}`
        }
      : scan.related.message
        ? {
            key: `related-${scan.tagNumber}-${scan.related.message}`,
            icon: <SwapIcon size={42} />,
            eyebrow: 'OCORRÊNCIA RELACIONADA',
            title: 'Existe uma leitura relacionada',
            message: `${scan.related.message} Confira o brinco físico antes de confirmar.`
          }
        : scan.existingRecord
          ? {
              key: `existing-${scan.tagNumber}-${scan.existingRecord.id}`,
              icon: <IssuesIcon size={42} />,
              eyebrow: 'TAG JÁ CONFERIDA',
              title: 'Esta tag já teve leitura',
              message: `Resultado anterior: ${statusLabel(scan.existingRecord.status)}. Se continuar, a nova confirmação ficará registrada no histórico.`
            }
          : null
    : null;
  const showAttentionOverlay = Boolean(attentionAlert && dismissedAttentionKey !== attentionAlert.key);

  return (
    <section className={fieldPageClass}>
      <div className="audit-workspace__header">
        <div className="audit-workspace__heading"><span className="eyebrow">{readMode === 'choose' ? 'CONFERÊNCIA' : readMode === 'manual' ? 'CONFERÊNCIA MANUAL' : readMode === 'bluetooth' ? 'CONFERÊNCIA COM BASTÃO' : 'CONFERÊNCIA PELO TELEFONE'}</span><h1>{activeAudit.farmName}</h1></div>
        <div className="audit-workspace__tools">
          <button type="button" className="reader-indicator audit-read-mode-switch" aria-label="Trocar forma de leitura" title="Trocar forma de leitura" disabled={Boolean(scan || outcome)} onClick={() => selectReadMode('choose')}><SwapIcon size={22} /><span className="reader-indicator__label" aria-hidden="true">Leitura</span></button>
          {readMode === 'bluetooth' && <HHR5000Connector reader={hhr5000} open={showReaderSettings} onOpenChange={setShowReaderSettings} />}
          <details className="audit-workspace__options">
            <summary aria-label="Opções da conferência"><MoreIcon size={20} /><span>Opções</span></summary>
            <div>
              <button onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onBack(); }}><ArrowLeftIcon size={18} /> Voltar ao resumo</button>
              <button onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onHome(); }}><HomeIcon size={18} /> Ir para início</button>
              {readMode !== 'choose' && !scan && !outcome && <button onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); selectReadMode('choose'); }}><SwapIcon size={18} /> Trocar forma de leitura</button>}
              <button onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setShowPatternModal(true); }}><TagIcon size={18} /> Ajustar padrão</button>
              <button onClick={() => void pauseAudit()}><PauseIcon size={18} /> Pausar auditoria</button>
            </div>
          </details>
        </div>
      </div>
      <div className="audit-workspace__progress-pair" aria-label="Progresso da auditoria">
        <div className="audit-workspace__progress audit-workspace__progress--field" aria-label="Tags lidas em campo">
          <span><strong>{fieldMetrics.readCount}</strong> {fieldMetrics.readCount === 1 ? 'tag lida' : 'tags lidas'}</span>
          <span>{fieldMetrics.outsideBase} fora da planilha</span>
          <div className="audit-workspace__progress-track"><span style={{ width: `${fieldMetrics.fieldPercent}%` }} /></div>
        </div>
        <div className="audit-workspace__progress" aria-label="Progresso da planilha">
          <span>Planilha: <strong>{fieldMetrics.auditedUnique}</strong> de {activeAudit.validTags ?? activeAudit.totalTags}</span>
          <span>{fieldMetrics.pending} {fieldMetrics.pending === 1 ? 'restante' : 'restantes'}</span>
          <div className="audit-workspace__progress-track"><span style={{ width: `${fieldMetrics.percent}%` }} /></div>
        </div>
      </div>
      {lastSuccess && !scan && !outcome && <div className="audit-save-receipt">
        <CheckIcon size={24} />
        <div role="status"><strong>Tag correta e salva</strong><span>Animal {lastSuccess.observedAnimal} · <span className="audit-save-receipt__tag">{lastSuccess.tagNumber}</span></span></div>
        <button aria-label="Ver detalhes da tag correta" onClick={() => openCorrection(lastSuccess)}>Detalhes</button>
      </div>}
      {readMode === 'choose' && !scan && !outcome && <AuditReadModePicker onSelect={selectReadMode} />}

      {attentionAlert && showAttentionOverlay && (
        <div className="attention-overlay" role="dialog" aria-modal="true" aria-labelledby="attention-title">
          <div className="attention-overlay__panel">
            <div className="attention-overlay__icon">{attentionAlert.icon}</div>
            <span className="eyebrow">{attentionAlert.eyebrow}</span>
            <h1 id="attention-title">{attentionAlert.title}</h1>
            <p>{attentionAlert.message}</p>
            <div className="attention-overlay__data">
              <div><TagIcon size={20} /><span>Tag lida</span><strong>{scan?.tagNumber}</strong></div>
              <div><AnimalIcon size={20} /><span>Cadastro Nedap</span><strong>{scan?.assignment?.expectedAnimal ?? 'Sem vínculo'}</strong></div>
            </div>
            <button className="button button--primary button--full button--field" onClick={() => setDismissedAttentionKey(attentionAlert.key)}>
              Entendi, conferir brinco
            </button>
            <button className="button button--ghost button--full" onClick={cancelCurrentRead}>
              Ler outra tag
            </button>
          </div>
        </div>
      )}

      {manualMode && !scan && !outcome && (
        <div className="manual-field-screen">
          <div className="manual-field-card">
            <h2 className="audit-manual-title">Digitar SmartTag</h2>
            {manualPrefix && (
              <div className="manual-prefix-block">
                <span>Prefixo da fazenda</span>
                <strong>{manualPrefix}</strong>
              </div>
            )}

            <label className="field-label" htmlFor="manual-tag">{manualPrefix ? 'Digitos finais' : 'SmartTag'}</label>
            <input
              id="manual-tag"
              ref={manualInputRef}
              className={`text-input manual-field-input ${manualTooLong ? 'is-invalid' : ''}`}
              inputMode="numeric"
              enterKeyHint="done"
              pattern="[0-9]*"
              autoComplete="off"
              placeholder={manualRestLength ? `${manualRestLength} digitos finais` : '9840000...'}
              value={manualTag}
              onChange={(event) => setManualTag(event.target.value.replace(/[^0-9]/g, ''))}
              onKeyDown={(event) => { if (event.key === 'Enter') void manualRead(); }}
            />

            {manualPreviewTag && (
              <div className={`manual-preview-card ${manualTooLong ? 'is-invalid' : ''}`}>
                <span>Tag montada</span>
                <strong>{manualPreviewTag}</strong>
                <small>{manualPreviewTag.length}/{manualExpectedLength} digitos</small>
              </div>
            )}

            {manualRecentRecords.length > 0 && (
              <div className="manual-recent">
                <div className="manual-recent__head">
                  <span>Ultimas conferencias</span>
                  <button type="button" onClick={() => openCorrection(manualRecentRecords[0])}>Detalhes</button>
                </div>
                <div className="manual-recent__list">
                  {manualRecentRecords.map((record) => (
                    <button key={record.id} type="button" className="manual-recent__item" onClick={() => openCorrection(record)}>
                      <strong>{record.observedAnimal}</strong>
                      <span>...{record.tagNumber.slice(-4)} · {readingSourceLabel(record.source)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {manualTooLong && (
              <div className="manual-length-alert">
                <IssuesIcon />
                <span>SmartTag acima de {manualExpectedLength} digitos contando com o prefixo. Confira o numero antes de registrar.</span>
              </div>
            )}

            <button className="button button--primary button--full button--field" disabled={manualTooLong || !manualTag} onClick={() => void manualRead()}>
              Registrar leitura manual
            </button>
          </div>
        </div>
      )}

      {(readMode === 'bluetooth' || readMode === 'phone') && !scan && !outcome && (
        <AuditReaderStandby
          mode={readMode}
          bluetoothStatus={hhr5000.status}
          active={readMode === 'phone' ? readerActive : hhr5000.status === 'conectado'}
          connecting={readMode === 'phone' ? nfcStarting : hhr5000.status === 'conectando'}
          supported={readMode === 'phone' ? isWebNfcSupported() : hhr5000.isSupported}
          message={readMode === 'phone' ? readerMessage : hhr5000.message}
          error={readMode === 'phone' ? nfcError : hhr5000.readError}
          onActivate={() => { void (readMode === 'phone' ? activateReader() : hhr5000.connect()); primeFeedbackAudio(); }}
          onStop={readMode === 'phone' ? deactivateReader : hhr5000.disconnect}
        />
      )}

      {!scan && !outcome && (readMode === 'bluetooth' || readMode === 'phone') && latestConfirmedRecords.length > 0 && (
        <AuditConferenceHistory collapsible>
        <section className="latest-conferences latest-conferences--bottom" aria-labelledby="latest-conferences-title-bottom">
          <div className="section-heading section-heading--compact">
            <div><span className="eyebrow">REGISTROS CONFIRMADOS</span><h2 id="latest-conferences-title-bottom">Ultimas conferencias</h2></div>
          </div>
          <div className="latest-conferences__list">
            {latestConfirmedRecords.map((record) => (
              <button key={record.id} className="latest-conference" onClick={() => openCorrection(record)}>
                <span className="latest-conference__animal">{record.observedAnimal}</span>
                <span className="latest-conference__details">
                  <strong>Tag ...{record.tagNumber.slice(-4)}</strong>
                  <small>{formatRelativeTime(record.scannedAt)} · {readingSourceLabel(record.source)}</small>
                </span>
                <ChevronRightIcon size={18} />
              </button>
            ))}
          </div>
          <button className="link-button latest-conferences__correct" onClick={() => openCorrection(latestConfirmedRecords[0])}>
            Corrigir ultima leitura
          </button>
        </section>
        </AuditConferenceHistory>
      )}

      {scan && !outcome && !showAttentionOverlay && (
        scan.patternWarning && !scan.patternConfirmed ? (
          <div className="field-outcome field-outcome--issue">
            <IssuesIcon size={52} />
            <span className="eyebrow">TAG FORA DO PADRAO ESPERADO</span>
            <h1>Confirmar leitura?</h1>
            <div className="outcome-summary">
              <div><span>Tag lida</span><strong>{scan.tagNumber}</strong></div>
              <div><span>Padrao</span><strong>{activeAudit.tagPattern?.prefix ?? '---'} / {activeAudit.tagPattern?.length ?? '--'} digitos</strong></div>
              <div><span>Motivo</span><strong>{scan.patternWarning.reason}</strong></div>
            </div>
            <button className="button button--primary button--full button--field" onClick={() => setScan({ ...scan, patternConfirmed: true })}>Confirmar tag mesmo assim</button>
            <button className="button button--ghost button--full" onClick={() => resetForNext('Leitura cancelada. Aproxime a proxima SmartTag.')}>Cancelar leitura</button>
          </div>
        ) : (
        <div className="field-conference">
          <AuditScanSummary tagNumber={scan.tagNumber} inBase={Boolean(scan.assignment)} expectedAnimal={scan.assignment?.expectedAnimal ?? null} />

          {!decision ? (
            <div className="field-question">
              <div className="conference-question-heading"><h2 id="observed-title">Brinco do animal</h2><p id="observed-help">Digite o número que você está vendo.</p></div>
              <input
                ref={inputRef}
                id="observed"
                className="animal-input animal-input--field"
                inputMode="numeric"
                enterKeyHint="done"
                pattern="[0-9]*"
                autoComplete="off"
                disabled={savingReading}
                aria-labelledby="observed-title"
                aria-describedby="observed-help"
                placeholder="0000"
                value={observedAnimal}
                onChange={(event) => setObservedAnimal(event.target.value.replace(/[^0-9A-Za-z_-]/g, ''))}
                onKeyDown={(event) => { if (event.key === 'Enter') void runFieldSave(evaluateObserved); }}
              />
              <button className="button button--primary button--full button--field" disabled={!observedAnimal.trim() || savingReading} onClick={() => void runFieldSave(evaluateObserved)}>{savingReading ? 'Salvando…' : 'Conferir brinco'}</button>
              <div className="conference-alternatives"><span>Ou registre uma situação</span><div>
                <button className="button button--ghost" disabled={savingReading} onClick={() => void runFieldSave(markTagWithoutAnimal)}>Tag sem animal</button>
                <button className="button button--ghost" disabled={savingReading} onClick={() => void runFieldSave(couldNotConfirm)}>Não consegui confirmar</button>
              </div></div>
              <button className="conference-cancel" disabled={savingReading} onClick={cancelCurrentRead}><span aria-hidden="true">‹</span> {manualMode ? 'Digitar outra tag' : 'Ler outra tag'}</button>
            </div>
          ) : (
            <GuidedDecision scan={scan} decision={decision} busy={savingReading} onConfirm={() => void runFieldSave(confirmPhysicalFact)} onCorrect={correctObservedNumber} onUnconfirmed={() => void runFieldSave(couldNotConfirm)} onCancel={cancelCurrentRead} />
          )}
        </div>
        )
      )}

      {outcome?.kind === 'issue' && (
        <AuditResultCard tone={['audit_conflict', 'new_tag_conflict'].includes(outcome.status) ? 'danger' : ['correct', 'divergence', 'reassignment', 'linked', 'new_tag', 'tag_without_animal', 'tag_stored'].includes(outcome.status) ? 'success' : 'warning'} title={outcome.title} message={outcome.message} tagNumber={outcome.tagNumber} expectedAnimal={outcome.expectedAnimal ?? (scan?.assignment ? 'Sem vínculo' : 'Não cadastrada')} observedAnimal={outcome.observedAnimal}>
          <button className="button button--primary button--full" onClick={() => resetForNext()}>Próxima tag</button>
          {scan && (
            <button className="button button--ghost button--full" onClick={() => returnToConference(outcome.observedAnimal)}>
              Corrigir brinco
            </button>
          )}
        </AuditResultCard>
      )}

      {outcome?.kind === 'swap' && (
        <div className="field-outcome field-outcome--swap">
          <span className="field-outcome__icon"><SwapIcon size={58} /></span>
          <span className="eyebrow">OCORRÊNCIA RELACIONADA</span>
          <h1>{outcome.title}</h1>
          <p>As duas leituras foram relacionadas. Os detalhes ficam na Revisão.</p>
          <div className="swap-pair">
            <div><span>Tag {outcome.other.tagNumber}</span><strong>{outcome.other.expectedAnimal} → {outcome.other.observedAnimal}</strong></div>
            <SwapIcon size={26} />
            <div><span>Tag {outcome.current.tagNumber}</span><strong>{outcome.current.expectedAnimal} → {outcome.current.observedAnimal}</strong></div>
          </div>
          <button className="button button--primary button--full button--field" onClick={() => resetForNext()}>Continuar auditoria</button>
        </div>
      )}

      {outcome?.kind === 'action' && (
        <AuditResultCard tone={outcome.actionLabel === 'OBSERVACAO' || outcome.actionLabel === 'SEM ACAO NEDAP' ? 'success' : 'warning'} label="AÇÃO REGISTRADA" title={outcome.title} message={outcome.message} tagNumber={outcome.tagNumber} observedAnimal={outcome.animal}>
          <button className="button button--primary button--full" onClick={() => resetForNext()}>Próxima tag</button>
        </AuditResultCard>
      )}

      {showPatternModal && (
        <div className="app-modal" role="dialog" aria-modal="true" aria-labelledby="pattern-modal-title">
          <div className="app-modal__panel smarttag-pattern-modal">
            <div className="app-modal__header">
              <div>
                <span className="eyebrow">PADRAO SMARTTAG</span>
                <h2 id="pattern-modal-title">Ajustar leitura</h2>
              </div>
              <button className="app-modal__close" onClick={() => setShowPatternModal(false)} aria-label="Fechar">×</button>
            </div>
            <div className="pattern-editor-card">
              <p>Use quando a fazenda tiver outro inicio de tag ou quando precisar digitar uma sequencia diferente no meio da conferencia.</p>
              <label className="field-label" htmlFor="pattern-prefix">Prefixo automatico</label>
              <input
                id="pattern-prefix"
                className="text-input"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="Ex.: 9840000"
                value={patternPrefixDraft}
                onChange={(event) => setPatternPrefixDraft(event.target.value.replace(/[^0-9]/g, ''))}
              />
              <label className="field-label" htmlFor="pattern-length">Total de digitos da SmartTag</label>
              <input
                id="pattern-length"
                className="text-input"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="15"
                value={patternLengthDraft}
                onChange={(event) => setPatternLengthDraft(event.target.value.replace(/[^0-9]/g, ''))}
              />
              <div className="pattern-editor-preview">
                <span>No modo manual</span>
                <strong>{patternPrefixDraft || 'Sem prefixo'}</strong>
                <small>{patternPreviewSuffix ? `Digite os ${patternPreviewSuffix} digitos finais.` : 'Digite a SmartTag completa.'}</small>
              </div>
            </div>
            <button className="button button--primary button--full button--field" onClick={() => void saveSmartTagPattern()}>
              Salvar padrao
            </button>
            <button className="button button--ghost button--full" onClick={() => setShowPatternModal(false)}>
              Voltar à conferência
            </button>
          </div>
        </div>
      )}

      {animalWatchAlert && <AnimalWatchAlert watch={animalWatchAlert.watch} busy={savingReading} knownError={scan?.knownIssue ? `Erro de SmartTag: ${knownIssueLabel(scan.knownIssue.type)}${scan.knownIssue.note ? ` — ${scan.knownIssue.note}` : ''}` : undefined} onContinue={found => void runFieldSave(() => continueWatchedAnimal(found))} onCorrect={() => { const correcting = animalWatchAlert.action === 'correction'; setAnimalWatchAlert(null); if (correcting) setCorrectionConfirming(false); else focusObservedInput(); }} />}

      {correctionTarget && (
        <div className="app-modal" role="dialog" aria-modal="true" aria-labelledby="correction-modal-title">
          <div className="app-modal__panel correction-modal">
            <div className="app-modal__header">
              <div>
                <span className="eyebrow">{correctionEditing ? 'CORRIGIR CONFERÊNCIA' : 'CONFERÊNCIA CONFIRMADA'}</span>
                <h2 id="correction-modal-title">{correctionEditing ? 'Qual é o número correto?' : 'Detalhes da leitura'}</h2>
              </div>
              <button className="app-modal__close" disabled={savingReading} onClick={() => setCorrectionTarget(null)} aria-label="Fechar">×</button>
            </div>
            <dl className="reading-details"><div><dt>SmartTag</dt><dd>{correctionTarget.tagNumber}</dd></div><div><dt>Animal Nedap</dt><dd>{correctionTarget.expectedAnimal ?? 'Sem vínculo'}</dd></div><div><dt>Brinco visto</dt><dd>{correctionTarget.observedAnimal}</dd></div></dl>
            <p className="reading-details__time">Confirmado às {formatTime(correctionTarget.scannedAt)}</p>
            {!correctionEditing ? (
              correctionTarget.id === latestConfirmedRecords[0]?.id && (
                <button className="button button--ghost button--full" disabled={savingReading} onClick={beginCorrection}>
                  Corrigir última leitura
                </button>
              )
            ) : !correctionConfirming ? (
              <>
                <label className="field-label" htmlFor="correction-animal">Novo brinco</label>
                <input
                  id="correction-animal"
                  className="animal-input correction-modal__input"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoFocus
                  value={correctionDraft}
                  onChange={(event) => setCorrectionDraft(event.target.value.replace(/[^0-9A-Za-z_-]/g, ''))}
                  onKeyDown={(event) => { if (event.key === 'Enter') setCorrectionConfirming(Boolean(correctionDraft.trim())); }}
                />
                <button className="button button--primary button--full button--field" onClick={() => setCorrectionConfirming(Boolean(correctionDraft.trim()))}>
                  Continuar
                </button>
              </>
            ) : (
              <>
                <p className="correction-confirmation">Você confirma que esta tag está no animal <strong>{correctionDraft}</strong>?</p>
                <button className="button button--primary button--full button--field" disabled={savingReading} onClick={() => void runFieldSave(confirmCorrection)}>
                  Sim, estou no {correctionDraft}
                </button>
                <button className="button button--ghost button--full" disabled={savingReading} onClick={() => setCorrectionConfirming(false)}>
                  Alterar número
                </button>
              </>
            )}
            {!correctionEditing && correctionTarget.status === 'correct' && <div className="reading-extra-actions">
              <button className="reading-extra-actions__toggle" disabled={savingReading} aria-expanded={showCorrectOptions} onClick={() => setShowCorrectOptions((value) => !value)}><MoreIcon size={20} /> Ações desta tag</button>
              {showCorrectOptions && <div className="reading-extra-actions__list">
                <p>As escolhas abaixo entram no relatório para executar no Nedap.</p>
                <button disabled={savingReading} onClick={() => void runFieldSave(() => addCorrectObservation(correctionTarget))}><ActionIcon size={18} /> Adicionar observação</button>
                <button disabled={savingReading} onClick={() => void runFieldSave(() => replaceCorrectTag(correctionTarget))}><SwapIcon size={18} /> Substituir tag</button>
                <button className="is-warning" disabled={savingReading} onClick={() => void runFieldSave(() => markCorrectTagOutOfUse(correctionTarget))}><IssuesIcon size={18} /> Tag fora de uso</button>
                <button className="is-danger" disabled={savingReading} onClick={() => void runFieldSave(() => removeCorrectTag(correctionTarget))}><TagIcon size={18} /> Remover vínculo</button>
              </div>}
            </div>}
            <button className="button button--ghost button--full" disabled={savingReading} onClick={() => setCorrectionTarget(null)}>
              Fechar detalhes
            </button>
          </div>
        </div>
      )}

    </section>
  );
}

function GuidedDecision({
  scan,
  decision,
  busy,
  onConfirm,
  onCorrect,
  onUnconfirmed,
  onCancel
}: {
  scan: ScanState;
  decision: DecisionState;
  busy: boolean;
  onConfirm: () => void;
  onCorrect: () => void;
  onUnconfirmed: () => void;
  onCancel: () => void;
}) {
  const expected = scan.assignment?.expectedAnimal ?? null;
  const observed = decision.observedAnimal ?? '—';
  const previousTag = decision.animalTagContext?.effective?.tagNumber ?? decision.animalTagContext?.assignment?.tagNumber ?? null;
  const isReplacement = Boolean(previousTag && previousTag !== scan.tagNumber && ['reassignment', 'linked', 'new_tag'].includes(decision.status));
  const content = decisionCopy(decision.status, expected, observed, isReplacement);

  return (
    <div className="guided-decision">
      <div className="guided-decision__heading"><span><CowIcon size={19} />Confira no animal</span><ContextHelp title="Confirmar brinco"><p>Confirme somente o brinco que você está vendo no animal.</p><p>O BIPTAG decide a classificação e cruza possíveis trocas depois. Você só confirma o fato físico.</p><p>Use “Digitei o brinco errado” para corrigir o número, “Não consegui confirmar” para registrar a pendência ou “Ler outra tag” para cancelar esta leitura.</p></ContextHelp></div>
      <h2>{content.title}</h2>
      <p>{content.subtitle}</p>
      {decision.status === 'possible_typo' && <div className="tag-typo-comparison">
        <div><span>Tag lida no animal {observed}</span><strong>{scan.tagNumber}</strong></div>
        {decision.typoCandidates.map((candidate) => <div key={candidate.tagNumber}><span>Planilha · animal {candidate.expectedAnimal}</span><strong>{[...candidate.tagNumber].map((digit, index) => digit === scan.tagNumber[index] ? digit : <mark key={index}>{digit}</mark>)}</strong></div>)}
        <p>A diferença é de um dígito. Confira a etiqueta da tag e o brinco antes de confirmar.</p>
      </div>}
      {isReplacement && (
        <div className="replacement-summary">
          <div><span>Tag atual do animal</span><strong>{previousTag}</strong></div>
          <div><span>Tag encontrada</span><strong>{scan.tagNumber}</strong></div>
        </div>
      )}
      <div className="decision-number">{observed}</div>
      <div className="guided-decision__actions">
        <button type="button" className="button button--primary button--full button--field" disabled={busy} onClick={onConfirm}><CheckIcon size={18} />{busy ? 'Salvando…' : content.confirmLabel}</button>
        <button type="button" className="button button--secondary button--full" disabled={busy} onClick={onCorrect}>Digitei o brinco errado</button>
        <div className="guided-decision__alternatives">
          <button type="button" className="button button--ghost button--full" disabled={busy} onClick={onUnconfirmed}>Não consegui confirmar</button>
          <button type="button" className="button button--ghost button--full" disabled={busy} onClick={onCancel}>Ler outra tag</button>
        </div>
      </div>
    </div>
  );
}

function decisionCopy(status: Exclude<RecordStatus, 'correct'>, expected: string | null, observed: string, isReplacement = false) {
  if (status === 'possible_typo') return {
    title: 'Possível erro de digitação na planilha',
    subtitle: `O animal ${observed} possui uma SmartTag com número parecido na planilha.`,
    confirmLabel: `Confirmar tag lida no ${observed}`
  };
  if (isReplacement) {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: `Esta tag esta cadastrada no animal ${expected ?? 'sem vinculo'}. O animal ${observed} ja possui outra tag relacionada.`,
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'divergence' || status === 'reassignment') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: `Esta tag está cadastrada no animal ${expected}.`,
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'animal_not_in_base') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: `O animal ${observed} não aparece na base Nedap importada.`,
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'tag_without_animal') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: 'Esta tag existe na base, mas nao possui animal vinculado.',
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'linked') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: 'Esta tag existe na base, mas esta sem animal vinculado no Nedap.',
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'new_tag') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: 'Esta SmartTag nao existe na base Nedap importada.',
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'new_tag_conflict') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: 'Existe uma ocorrencia anterior para esta SmartTag. Vamos registrar para revisao.',
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  if (status === 'tag_not_found' || status === 'tag_not_registered') {
    return {
      title: `Você está vendo o brinco ${observed}?`,
      subtitle: 'A SmartTag não existe na base Nedap importada.',
      confirmLabel: `Sim, estou no ${observed}`
    };
  }
  return {
    title: 'Não foi possível confirmar?',
    subtitle: 'Salve para revisar depois sem precisar decidir agora.',
    confirmLabel: 'Salvar para revisão'
  };
}

function issueSavedTitle(status: RecordStatus) {
  if (status === 'possible_typo') return 'Possível erro de cadastro salvo';
  if (status === 'tag_not_registered' || status === 'new_tag') return 'Nova tag registrada';
  if (status === 'divergence' || status === 'reassignment') return 'Movimentação registrada';
  if (status === 'audit_conflict' || status === 'new_tag_conflict') return 'Revisão necessária';
  if (status === 'tag_stored') return 'Tag sem animal';
  if (status === 'animal_without_ear_tag') return 'Animal sem brinco';
  if (status === 'linked') return 'Vínculo registrado';
  if (status === 'animal_not_in_base') return 'Animal fora da base';
  if (status === 'tag_without_animal') return 'Vínculo registrado';
  if (status === 'tag_not_found') return 'Registrado para revisao';
  return 'Ocorrência registrada';
}

function issueSavedMessage(status: RecordStatus, observed: string | null) {
  if (status === 'possible_typo') return `A tag lida foi preservada no animal ${observed ?? ''}. Confira a diferença no cadastro antes de alterar o Nedap.`;
  if (status === 'tag_not_registered') return `Evidencia salva no brinco ${observed ?? ''}. A acao fica para revisao.`;
  if (status === 'divergence' || status === 'reassignment') return 'Brinco confirmado. O ajuste do vínculo está indicado no relatório.';
  if (status === 'audit_conflict' || status === 'new_tag_conflict') return 'Esta leitura possui informacoes conflitantes com uma ocorrencia anterior. Registramos para revisao.';
  if (status === 'tag_stored') return 'Tag registrada como guardada/sem animal.';
  if (status === 'animal_without_ear_tag') return 'Ocorrencia registrada sem criar vinculo novo.';
  if (status === 'new_tag') return `Tag confirmada no animal ${observed ?? ''}. O cadastro no Nedap está indicado no relatório.`;
  if (status === 'linked' || status === 'tag_without_animal') return `Brinco ${observed ?? ''} confirmado. O vínculo no Nedap está indicado no relatório.`;
  if (status === 'animal_not_in_base') return `O brinco ${observed ?? ''} foi confirmado em campo e ficara separado para revisao.`;
  if (status === 'tag_not_found') return `Evidencia salva no brinco ${observed ?? ''}. A acao fica para revisao.`;
  return 'Ocorrencia salva para revisao posterior.';
}

function IssuesView({
  audit,
  onNeedImport,
  onAuditChanged
}: {
  audit: Audit | null;
  onNeedImport: () => void;
  onAuditChanged: (auditId: string) => void;
}) {
  const issues = useLiveQuery(() => audit ? db.importIssues.where('auditId').equals(audit.id).toArray() : Promise.resolve<ImportIssue[]>([]), [audit?.id], [] as ImportIssue[]);
  const records = useLiveQuery(() => audit ? db.auditRecords.where('auditId').equals(audit.id).toArray() : Promise.resolve<AuditRecord[]>([]), [audit?.id], [] as AuditRecord[]);
  const assignments = useLiveQuery(() => audit ? db.tagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<TagAssignment[]>([]), [audit?.id], [] as TagAssignment[]);
  const effectiveAssignments = useLiveQuery(() => audit ? db.effectiveTagAssignments.where('auditId').equals(audit.id).toArray() : Promise.resolve<EffectiveTagAssignment[]>([]), [audit?.id], [] as EffectiveTagAssignment[]);
  const knownIssues = useLiveQuery(() => audit ? db.knownIssues.where('auditId').equals(audit.id).toArray() : Promise.resolve<KnownIssue[]>([]), [audit?.id], [] as KnownIssue[]);

  if (!audit) {
    return <section className="page page--centered"><EmptyState icon={<IssuesIcon size={42} />} title="Sem auditoria" text="Importe uma base para visualizar inconsistências e resultados." action={<button className="button button--primary" onClick={onNeedImport}>Importar planilha</button>} /></section>;
  }

  const activeAudit = audit;
  const reconciliation = deriveReconciliation(assignments, records);
  const current = records.filter((record) => record.isCurrent !== false);
  const nonCorrect = current.filter((record) => record.status !== 'correct');
  const swapRecords = records.filter((record) => record.status === 'possible_swap');
  const conflictRecords = records.filter((record) => record.status === 'audit_conflict');
  const newTagConflictRecords = nonCorrect.filter((record) => record.status === 'new_tag_conflict');
  const swapPairs = reconciliation.swapPairs;
  const swapTagNumbers = new Set(swapPairs.flatMap((pair) => [pair.left.tagNumber, pair.right.tagNumber]));
  const finalActionRecords = reconciliation.states
    .filter((state) =>
      hasPhysicalEvidence(state) &&
      state.action &&
      state.action !== 'keep_tag' &&
      !swapTagNumbers.has(state.tagNumber) &&
      state.record
    )
    .map((state) => state.record!);
  const finalActionTagNumbers = new Set(finalActionRecords.map((record) => record.tagNumber));
  const seenConflictPairs = new Set<string>();
  const conflictPairs = conflictRecords.filter((record) => {
    const key = record.pairId ?? record.id;
    if (seenConflictPairs.has(key)) return false;
    seenConflictPairs.add(key);
    return true;
  });
  const pendingSwapRecords = nonCorrect.filter((record) => ['reassignment', 'divergence'].includes(record.status) && record.operationalAction !== 'move_tag' && !finalActionTagNumbers.has(record.tagNumber));
  const movementRecords = finalActionRecords.filter((record) => record.operationalAction === 'move_tag');
  const removedRecords = finalActionRecords.filter((record) => record.operationalAction === 'remove_tag');
  const replacementRecords = finalActionRecords.filter((record) => record.operationalAction === 'replace_tag');
  const newTagRecords = finalActionRecords.filter((record) => ['new_tag', 'tag_not_registered', 'possible_typo'].includes(record.status) || record.operationalAction === 'register_new_tag');
  const unlinkedRecords = finalActionRecords.filter((record) => ['linked', 'tag_without_animal'].includes(record.status) || record.operationalAction === 'link_tag');
  const latestUnconfirmedByTag = new Map<string, AuditRecord>();
  for (const record of records
    .filter((item) => item.status === 'unconfirmed')
    .sort((a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) || a.scannedAt.localeCompare(b.scannedAt))) {
    latestUnconfirmedByTag.set(record.tagNumber, record);
  }
  const unconfirmedRecords = [...latestUnconfirmedByTag.values()].filter((record) => !reconciliation.finalRecordByTag.has(record.tagNumber));
  const notFoundRecords = nonCorrect.filter((record) => record.status === 'tag_not_found');
  const notFoundRecordTags = new Set(notFoundRecords.map((record) => record.tagNumber));
  const animalWithoutEarTagRecords = nonCorrect.filter((record) => record.status === 'animal_without_ear_tag');
  const actionRecords = finalActionRecords;
  const groupedIds = new Set([
    ...swapRecords,
    ...conflictPairs,
    ...newTagConflictRecords,
    ...pendingSwapRecords,
    ...movementRecords,
    ...removedRecords,
    ...replacementRecords,
    ...newTagRecords,
    ...unlinkedRecords,
    ...animalWithoutEarTagRecords,
    ...unconfirmedRecords,
    ...notFoundRecords
  ].map((record) => record.id));
  const otherIssues = nonCorrect.filter((record) => !groupedIds.has(record.id));
  const pendingTags = effectiveAssignments.filter((item) => item.status === 'pending');
  const animalGaps = reconciliation.animalsWithoutConfirmedTag;
  const notFoundTags = effectiveAssignments.filter((item) => item.status === 'not_found' && !notFoundRecordTags.has(item.tagNumber));
  const missingTagRows = [
    ...notFoundRecords.map((record) => ({ id: record.id, tagNumber: record.tagNumber, animal: record.expectedAnimal })),
    ...notFoundTags.map((item) => ({ id: item.id, tagNumber: item.tagNumber, animal: item.originalAnimal }))
  ].filter((item, index, rows) => rows.findIndex((other) => other.tagNumber === item.tagNumber) === index);
  const processedCount = countAuditedBaseTags(effectiveAssignments, current);
  const totalValid = activeAudit.validTags ?? activeAudit.totalTags;
  const correctCount = current.filter((record) => record.status === 'correct').length;
  const actionCount = actionRecords.length + swapPairs.length;
  const reviewSummaryStats = [
    { label: 'Trocas', value: swapPairs.length, tone: 'warning' as const },
    { label: 'Pendentes', value: pendingSwapRecords.length, tone: 'warning' as const },
    { label: 'Conflitos', value: conflictPairs.length + newTagConflictRecords.length, tone: 'danger' as const },
    { label: 'Acoes Nedap', value: actionCount, tone: 'danger' as const }
  ].filter((item) => item.value > 0);
  const reviewItemCount =
    swapPairs.length +
    pendingSwapRecords.length +
    movementRecords.length +
    replacementRecords.length +
    newTagRecords.length +
    removedRecords.length +
    unlinkedRecords.length +
    animalGaps.length +
    animalWithoutEarTagRecords.length +
    conflictPairs.length +
    newTagConflictRecords.length +
    unconfirmedRecords.length +
    notFoundRecords.length +
    notFoundTags.length +
    knownIssues.length +
    otherIssues.length +
    issues.length +
    pendingTags.length;

  async function exportReport() {
    try {
      const assignments = await db.tagAssignments.where('auditId').equals(activeAudit.id).toArray();
      await exportAuditWorkbook(activeAudit, records, issues, effectiveAssignments, knownIssues, assignments);
    } catch (error) {
      await appDialog.alert({ title: 'Não foi possível exportar', message: error instanceof Error ? error.message : 'Tente exportar a planilha novamente.', tone: 'warning' });
    }
  }

  function buildWhatsAppReviewText() {
    return buildAuditWhatsAppText(activeAudit, records, issues, effectiveAssignments, knownIssues, assignments);
  }

  function shareReviewWhatsApp() {
    const url = `https://wa.me/?text=${encodeURIComponent(buildWhatsAppReviewText())}`;
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) window.location.href = url;
  }

  async function markMissingTags() {
    const count = await markPendingTagsNotFound(activeAudit.id);
    if (count) {
      onAuditChanged(activeAudit.id);
      await appDialog.alert({
        title: 'Tags marcadas',
        message: `${count} SmartTags foram marcadas como nao localizadas e entraram nas acoes de revisao.`,
        tone: 'warning'
      });
    }
  }

  return (
    <section className="page review-page">
      <AuditReviewHeader onShare={shareReviewWhatsApp} onExport={() => void exportReport()} />

      {reviewSummaryStats.length > 0 && (
        <div className="stats-grid stats-grid--two review-summary-grid">
          {reviewSummaryStats.map((item) => (
            <StatCard key={item.label} label={item.label} value={item.value} tone={item.tone} />
          ))}
        </div>
      )}

      {pendingTags.length > 0 && (
        <div className="review-action-card">
          <div className="review-action-card__heading">
            <div><span className="eyebrow">PENDENTES</span><h2>{pendingTags.length} tags sem resultado</h2></div>
            <ContextHelp title="Tags sem resultado"><p>Estas tags ainda não têm resultado na auditoria.</p><p>Antes de marcá-las como não localizadas, confira se o lote foi revisado. Essa ação marca todas as tags pendentes desta fazenda.</p></ContextHelp>
          </div>
          <TagReadOnlyList label="Tags ainda sem resultado" rows={pendingTags.map((item) => ({ id: item.id, tagNumber: item.tagNumber, animal: item.originalAnimal }))} />
          <button className="button button--secondary button--full" aria-label={`Marcar ${pendingTags.length} tags pendentes como não localizadas`} onClick={() => void markMissingTags()}>Marcar como não localizadas</button>
        </div>
      )}

      {reviewItemCount === 0 && (
        <div className="home-empty-state review-empty-state">
          <span className="home-empty-state__icon"><CheckIcon size={36} /></span>
          <h2>Nenhum problema identificado</h2>
        </div>
      )}

      <div className="review-groups">
        <ReviewSection eyebrow="TROCAS" title="Trocas confirmadas" emptyText="Nenhuma troca identificada.">
          {swapPairs.map((pair) => {
            if (!pair.left.record) return null;
            return <ReviewSwapCard key={`${pair.left.tagNumber}-${pair.right.tagNumber}`} record={pair.left.record} other={pair.right.record ?? null} />;
          })}
        </ReviewSection>

        <ReviewSection eyebrow="TROCAS PENDENTES" title="Trocas pendentes" emptyText="Nenhuma troca pendente.">
          {pendingSwapRecords.map((record) => <ReviewRecordCard key={record.id} record={record} tone="warning" />)}
        </ReviewSection>

        <ReviewSection eyebrow="MOVIMENTACOES" title="Tags movimentadas" emptyText="Nenhuma movimentacao pendente.">
          {movementRecords.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>

        <ReviewSection eyebrow="SUBSTITUICOES" title="Substituicoes de tag" emptyText="Nenhuma substituicao registrada.">
          {replacementRecords.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>

        <ReviewSection eyebrow="TAGS NOVAS" title="Tags novas" emptyText="Nenhuma tag nova registrada.">
          {newTagRecords.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>

        <ReviewSection eyebrow="TAGS REMOVIDAS" title="Tags removidas" emptyText="Nenhuma tag removida registrada.">
          {removedRecords.map((record) => <ReviewRecordCard key={record.id} record={record} tone="warning" />)}
        </ReviewSection>

        <ReviewSection eyebrow="SEM VINCULO" title="Tags sem vinculo" emptyText="Nenhuma tag sem vinculo registrada.">
          {unlinkedRecords.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>

        <ReviewSection eyebrow="ANIMAIS" title="Animais sem tag" emptyText="Nenhum animal sem tag confirmado.">
          {animalGaps.map((gap) => <ReviewAnimalGapCard key={`${gap.animal}-${gap.originalTag}`} gap={gap} />)}
        </ReviewSection>

        <ReviewSection eyebrow="CONFLITOS AUDITORIA" title="Conflitos de auditoria" emptyText="Nenhum conflito de auditoria registrado.">
          {conflictPairs.map((record) => <ReviewRecordCard key={record.id} record={record} tone="danger" />)}
        </ReviewSection>

        <ReviewSection eyebrow="CONFLITOS TAG NOVA" title="Conflitos de tag nova" emptyText="Nenhum conflito de tag nova registrado.">
          {newTagConflictRecords.map((record) => <ReviewRecordCard key={record.id} record={record} tone="danger" />)}
        </ReviewSection>

        <ReviewSection eyebrow="NAO CONFIRMADAS" title="Nao confirmadas" emptyText="Nenhuma leitura nao confirmada.">
          {unconfirmedRecords.map((record) => <ReviewRecordCard key={record.id} record={record} tone="warning" />)}
        </ReviewSection>

        <ReviewSection eyebrow="OCORRENCIAS" title="Animais sem brinco" emptyText="Nenhum animal sem brinco registrado.">
          {animalWithoutEarTagRecords.map((record) => <ReviewRecordCard key={record.id} record={record} tone="warning" />)}
        </ReviewSection>

        <ReviewSection eyebrow="NÃO LOCALIZADAS" title={`Tags não localizadas (${missingTagRows.length})`} emptyText="Nenhuma tag marcada como não localizada.">
          {missingTagRows.length > 0 && <TagReadOnlyList label="Tags não localizadas" rows={missingTagRows} />}
        </ReviewSection>

        <ReviewSection eyebrow="CONHECIDOS" title="Erros de SmartTags" emptyText="Nenhum erro de SmartTag cadastrado.">
          {knownIssues.map((issue) => <KnownIssueCard key={issue.id} issue={issue} animal={Array.from(new Set(assignments.filter(item => item.tagNumber === issue.tagNumber).map(item => item.expectedAnimal).filter(Boolean))).join(', ') || null} />)}
        </ReviewSection>

        <ReviewSection eyebrow="OUTRAS" title="Outras investigacoes" emptyText="Nenhuma outra investigacao registrada.">
          {otherIssues.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>

        <ReviewSection eyebrow="PRE-VALIDACAO" title="Pre-validacao da planilha" emptyText="Nenhum problema encontrado na importacao.">
          {issues.length > 0 && <ImportValidationIssues issues={issues} />}
        </ReviewSection>

        <ReviewSection eyebrow="ACOES NEDAP" title="Acoes para executar no Nedap" emptyText="Nenhuma acao operacional pendente.">
          {actionRecords.map((record) => <ReviewRecordCard key={record.id} record={record} />)}
        </ReviewSection>
      </div>

      <div className="review-export-actions">
        <button className="button button--primary button--full" onClick={shareReviewWhatsApp}><ShareIcon /> Compartilhar resumo no WhatsApp</button>
        <button className="button button--secondary button--full" onClick={exportReport}><ReportIcon /> Exportar relatório Excel</button>
      </div>
    </section>
  );
}

function ReviewSection({
  eyebrow,
  title,
  emptyText,
  children
}: {
  eyebrow: string;
  title: string;
  emptyText: string;
  children?: ReactNode;
}) {
  const content = Children.toArray(children);
  const hasContent = content.length > 0;

  if (!hasContent) {
    void emptyText;
    return null;
  }

  return (
    <section className="review-section">
      <div className="section-heading section-heading--compact">
        <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
      </div>
      <div className="issue-list">
        {content}
      </div>
    </section>
  );
}

function ReviewSwapCard({ record, other }: { record: AuditRecord; other: AuditRecord | null }) {
  const summary = `${record.expectedAnimal ?? '-'} <-> ${record.observedAnimal ?? '-'}`;
  return (
    <div className="review-card review-card--warning">
      <span className="issue-row__icon"><SwapIcon /></span>
      <div className="review-card__body">
        <strong>Troca identificada</strong>
        <span>{summary}</span>
        <div className="review-card__meta">
          <small>Animal: {record.expectedAnimal ?? '-'} / {record.observedAnimal ?? '-'}</small>
          <small>Tag: {record.tagNumber}{other ? ` / ${other.tagNumber}` : ''}</small>
          <small>Acao sugerida: TROCAR TAGS</small>
          <small>Origem: {readingSourceLabel(record.source)}</small>
        </div>
        <button className="button button--ghost button--full" onClick={() => showSwapDetails(record, other)}>Ver detalhes</button>
      </div>
    </div>
  );
}

function ReviewRecordCard({ record, tone = 'default' }: { record: AuditRecord; tone?: 'default' | 'warning' | 'danger' }) {
  const action = operationalActionLabel(record.operationalAction) || statusLabel(record.status);
  return (
    <div className={`review-card review-card--${tone}`}>
      <span className="issue-row__icon"><IssuesIcon /></span>
      <div className="review-card__body">
        <strong>{statusLabel(record.status)}</strong>
        <span>{`${record.expectedAnimal ?? 'Sem cadastro'} -> ${record.observedAnimal ?? 'Nao informado'}`}</span>
        <div className="review-card__meta">
          <small>Animal: {record.observedAnimal ?? record.expectedAnimal ?? '-'}</small>
          <small>Tag: {record.tagNumber}</small>
          <small>Acao sugerida: {action || 'INVESTIGAR'}</small>
          <small>Origem: {readingSourceLabel(record.source)}</small>
        </div>
        <button className="button button--ghost button--full" onClick={() => showRecordDetails(record)}>Ver detalhes</button>
      </div>
    </div>
  );
}

function ReviewEffectiveCard({ item }: { item: EffectiveTagAssignment }) {
  const label = item.status === 'not_found' ? 'Tag nao localizada' : 'Animal sem tag';
  const action = item.status === 'not_found' ? 'TAG NAO LOCALIZADA' : 'INFORMACAO OPERACIONAL';
  return (
    <div className="review-card review-card--danger">
      <span className="issue-row__icon"><IssuesIcon /></span>
      <div className="review-card__body">
        <strong>{label}</strong>
        <span>{`${item.originalAnimal ?? '-'} -> sem tag confirmada`}</span>
        <div className="review-card__meta">
          <small>Animal: {item.originalAnimal ?? '-'}</small>
          <small>Tag anterior: {item.tagNumber}</small>
          <small>{action}</small>
          <small>Origem: Auditoria</small>
        </div>
        <button className="button button--ghost button--full" onClick={() => showEffectiveDetails(item)}>Ver detalhes</button>
      </div>
    </div>
  );
}

function ReviewAnimalGapCard({ gap }: { gap: ReconciledAnimalGap }) {
  return (
    <div className="review-card review-card--warning">
      <span className="issue-row__icon"><IssuesIcon /></span>
      <div className="review-card__body">
        <strong>Animal sem tag confirmada</strong>
        <span>{`${gap.animal} -> sem tag confirmada`}</span>
        <div className="review-card__meta">
          <small>Animal: {gap.animal}</small>
          <small>Tag original: {gap.originalTag}</small>
          <small>Informacao operacional para a fazenda</small>
          <small>Origem: Estado efetivo final</small>
        </div>
        <button className="button button--ghost button--full" onClick={() => showAnimalGapDetails(gap)}>Ver detalhes</button>
      </div>
    </div>
  );
}

function ReviewMovedAnimalCard({ record }: { record: AuditRecord }) {
  return (
    <div className="review-card review-card--warning">
      <span className="issue-row__icon"><IssuesIcon /></span>
      <div className="review-card__body">
        <strong>Animal sem tag confirmada</strong>
        <span>{`${record.expectedAnimal ?? '-'} -> sem tag confirmada`}</span>
        <div className="review-card__meta">
          <small>Animal antigo: {record.expectedAnimal ?? '-'}</small>
          <small>Tag movida: {record.tagNumber}</small>
          <small>Novo animal: {record.observedAnimal ?? '-'}</small>
          <small>Origem: Auditoria</small>
        </div>
        <button className="button button--ghost button--full" onClick={() => showMovedAnimalDetails(record)}>Ver detalhes</button>
      </div>
    </div>
  );
}

function showRecordDetails(record: AuditRecord) {
  void appDialog.alert({
    title: 'Detalhe da ocorrencia',
    message: [
      `Evidencia Nedap: ${record.expectedAnimal ?? 'Sem cadastro'}`,
      `Evidencia de campo: ${record.observedAnimal ?? 'Nao informada'}`,
      `Tag: ${record.tagNumber}`,
      `Acao sugerida: ${operationalActionLabel(record.operationalAction) || statusLabel(record.status)}`,
      record.actionNote ?? record.note ?? ''
    ].filter((line) => line !== '').join('\n'),
    tone: record.status === 'audit_conflict' || record.status === 'new_tag_conflict' ? 'danger' : 'warning'
  });
}

function showMovedAnimalDetails(record: AuditRecord) {
  void appDialog.alert({
    title: 'Animal sem tag confirmada',
    message: [
      `Animal antigo: ${record.expectedAnimal ?? '-'}`,
      `Tag ${record.tagNumber} foi confirmada no animal ${record.observedAnimal ?? '-'}.`,
      'Acao sugerida: revisar o animal antigo antes de executar no Nedap.'
    ].join('\n'),
    tone: 'warning'
  });
}

function showAnimalGapDetails(gap: ReconciledAnimalGap) {
  void appDialog.alert({
    title: 'Animal sem tag confirmada',
    message: [
      `Animal: ${gap.animal}`,
      `Tag original: ${gap.originalTag}`,
      gap.record ? `Ultima evidencia da tag: ${gap.record.tagNumber} -> ${gap.record.observedAnimal ?? '-'}` : '',
      'Esse item foi calculado pelo estado efetivo final, nao por uma pendencia historica.'
    ].filter(Boolean).join('\n'),
    tone: 'warning'
  });
}

function showSwapDetails(record: AuditRecord, other: AuditRecord | null) {
  void appDialog.alert({
    title: 'Troca identificada',
    message: [
      `${record.expectedAnimal ?? '-'} <-> ${record.observedAnimal ?? '-'}`,
      `Tags: ${other ? `${record.tagNumber} / ${other.tagNumber}` : record.tagNumber}`,
      'Acao sugerida: TROCAR TAGS'
    ].join('\n'),
    tone: 'warning'
  });
}

function showEffectiveDetails(item: EffectiveTagAssignment) {
  void appDialog.alert({
    title: 'Animal sem tag',
    message: [
      `Animal: ${item.originalAnimal ?? '-'}`,
      `Tag anterior: ${item.tagNumber}`,
      'Acao sugerida: INVESTIGAR'
    ].join('\n'),
    tone: 'warning'
  });
}

function CloudSettingsView({ activeAudit, setToast, reader, onHome, onBack, backHint }: {
  activeAudit: Audit | null; setToast: (value: string) => void; reader: HHR5000Reader;
  onHome: () => void; onBack?: () => void; backHint: string;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setSession(data.session);
    }).catch((err) => setMessage(err instanceof Error ? err.message : 'Nao foi possivel carregar a sessao.'));

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function signInWithPassword() {
    if (!supabase || !email.trim() || password.length < 6) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (error) throw error;
      setMessage('Conta conectada. Agora as auditorias podem sincronizar entre dispositivos.');
      void pullNow();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nao foi possivel entrar.');
    } finally {
      setBusy(false);
    }
  }

  async function createAccountWithPassword() {
    if (!supabase || !email.trim() || password.length < 6) return;
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { app: 'biptag' } }
      });
      if (error) throw error;
      if (!data.session) {
        setMessage('Conta criada. Confira sua caixa de entrada e confirme o e-mail antes de entrar.');
        return;
      }
      setMessage('Conta criada e conectada. Use o mesmo e-mail e senha no celular.');
      void syncNow();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nao foi possivel criar a conta.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setMessage('Sessao encerrada.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nao foi possivel sair.');
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await syncAllAuditsToSupabase();
      const summary = `Auditorias enviadas: ${result.audits} auditoria(s), com ${result.records} leituras. Agora você pode abri-las em outro aparelho usando esta conta.`;
      setMessage(summary);
      setToast(summary);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nao foi possivel sincronizar.');
    } finally {
      setBusy(false);
    }
  }

  async function pullNow() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await pullAuditsFromSupabase();
      const summary = `Auditorias recebidas: ${result.audits} auditoria(s), com ${result.records} leituras. Elas estão disponíveis no início.`;
      setMessage(summary);
      setToast(summary);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nao foi possivel baixar as auditorias.');
    } finally {
      setBusy(false);
    }
  }

  return <SettingsWorkspace readerConnected={reader.status === 'conectado'} accountConnected={Boolean(session)} accountEmail={session?.user.email}
    onHome={onHome} onBack={onBack} backHint={backHint}
    readers={<ReaderPermissionsPanel reader={reader} />}
    app={<AppInstallPanel />}
    account={<section className="account-settings" aria-label="Sua conta e suas auditorias">
      <div className="experience-card account-settings__intro">
        <span className="experience-icon"><UserIcon size={25} /></span>
        <div><h2>{session ? 'Conta conectada' : 'Suas auditorias em outros aparelhos'}</h2><p>{session ? session.user.email : 'Use o mesmo e-mail e senha no celular e no computador para compartilhar as auditorias.'}</p></div>
      </div>
      {isSupabaseConfigured ? <div className="form-card sync-card">
        {!session ? <>
          <h3>Entrar na conta</h3>
          <label className="field-label" htmlFor="sync-email">E-mail</label>
          <input id="sync-email" className="text-input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="seuemail@exemplo.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <label className="field-label" htmlFor="sync-password">Senha</label>
          <input id="sync-password" className="text-input" type="password" inputMode="text" autoComplete="current-password" placeholder="Mínimo de 6 caracteres" value={password} onChange={(event) => setPassword(event.target.value)} />
          <button className="button button--primary button--full" disabled={busy || !email.trim() || password.length < 6} onClick={() => void signInWithPassword()}><UserIcon /> Entrar na conta</button>
          <button className="button button--ghost button--full" disabled={busy || !email.trim() || password.length < 6} onClick={() => void createAccountWithPassword()}>Criar conta com este e-mail</button>
          <small>Ainda não tem conta? Preencha o e-mail e escolha uma senha. Depois toque em criar conta.</small>
        </> : <>
          <div className="account-settings__step"><CloudIcon size={25} /><div><h3>Enviar deste aparelho</h3><p>Disponibilize todas as auditorias salvas aqui para os outros aparelhos da sua conta.</p></div></div>
          <button className="button button--primary button--full" disabled={busy} onClick={() => void syncNow()}><CloudIcon /> Enviar auditorias</button>
          <div className="account-settings__step"><CloudDownloadIcon size={25} /><div><h3>Receber neste aparelho</h3><p>Abra aqui as auditorias enviadas de outro celular ou computador.</p></div></div>
          <button className="button button--secondary button--full" disabled={busy} onClick={() => void pullNow()}><CloudDownloadIcon /> Receber auditorias</button>
          <button className="button button--ghost button--full" disabled={busy} onClick={() => void signOut()}><LogOutIcon size={19} /> Sair da conta</button>
        </>}
        {message && <div className="inline-status" role="status">{message}</div>}
      </div> : <div className="experience-card"><h3>Conta indisponível neste acesso</h3><p>Você pode continuar trabalhando com os dados salvos neste aparelho.</p></div>}
      <div className="experience-tip"><CloudIcon size={21} /><div><strong>O que é compartilhado?</strong><p>A conta compartilha auditorias. Os cadastros de novas tags ficam neste aparelho e podem ser exportados em planilha.</p>{activeAudit && <small>Auditoria selecionada: {activeAudit.farmName}.</small>}</div></div>
    </section>}
  />;
}

export default App;
