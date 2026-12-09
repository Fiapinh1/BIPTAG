import {createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {db} from '../db/db';
import {CheckIcon, CloudUploadIcon, RefreshIcon} from '../icons/Icons';
import {requestDeviceBackup} from '../services/backup-controller';
import {syncAllAuditsToSupabase} from '../services/cloud-sync';

type Notice = {title: string; detail?: string; kind: 'progress' | 'success' | 'pending'};
const BackupFeedbackContext = createContext({busy: false, request: () => {}});
const time = (value: string) => new Date(value).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});

export function BackupFeedbackProvider({userId, content, children}: {userId?: string; content: RefObject<HTMLElement | null>; children: ReactNode}) {
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = (next: Notice) => {
    clearTimeout(timer.current); setNotice(next);
    timer.current = setTimeout(() => setNotice(undefined), 3500);
  };
  useEffect(() => {
    generation.current++; locked.current = false; setBusy(false); setNotice(undefined); clearTimeout(timer.current);
    return () => {generation.current++; clearTimeout(timer.current);};
  }, [userId]);

  async function request() {
    if (locked.current) return;
    if (!userId) {show({kind: 'pending', title: 'Dados mantidos no aparelho', detail: 'Entre em Perfil para ativar o backup na conta.'}); return;}
    if (!navigator.onLine) {requestDeviceBackup(); show({kind: 'pending', title: 'Sem internet · dados no aparelho', detail: 'O envio pendente será retomado ao reconectar.'}); return;}
    locked.current = true; setBusy(true);
    const revision = generation.current;
    show({kind: 'progress', title: 'Preparando backup', detail: 'Você pode continuar conferindo.'});
    try {
      // Reuse the same owned, immutable and coalesced manual send as the profile.
      await syncAllAuditsToSupabase(userId);
      if (revision !== generation.current) return;
      const [states, pending] = await Promise.all([
        db.backupStates.where('ownerId').equals(userId).toArray(),
        db.backupJobs.where('ownerId').equals(userId).count()
      ]);
      if (revision !== generation.current) return;
      const confirmedAt = states.map(state => state.confirmedAt).filter((value): value is string => Boolean(value)).sort().at(-1);
      // Background reconciliation checks for edits made while this request was in flight.
      requestDeviceBackup();
      show({kind: pending ? 'pending' : confirmedAt ? 'success' : 'pending',
        title: confirmedAt ? `Último backup confirmado às ${time(confirmedAt)}` : 'Nenhuma alteração nova para enviar',
        detail: pending ? 'Há alterações aguardando confirmação.' : confirmedAt ? 'O envio automático continua ativo.' : 'Os dados deste aparelho foram mantidos.'});
    } catch {
      if (revision === generation.current) {requestDeviceBackup(); show({kind: 'pending', title: 'Backup pendente · dados no aparelho', detail: 'Tentaremos novamente. Veja os detalhes em Perfil.'});}
    } finally {if (revision === generation.current) {locked.current = false; setBusy(false);}}
  }
  const action = useRef(request); action.current = request;
  useEffect(() => {
    const element = content.current; if (!element) return;
    let start: {x: number; y: number; distance: number} | undefined;
    let preview = false;
    const reset = () => {start = undefined;};
    const hidePreview = () => {if (preview) {setNotice(undefined); preview = false;}};
    const touchStart = (event: TouchEvent) => {
      reset(); hidePreview();
      if (locked.current || event.touches.length !== 1 || element.scrollTop > 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, button, a, summary, dialog, [contenteditable="true"], [role="dialog"]')) return;
      // A nested list/table keeps its own scrolling gesture.
      for (let parent = target; parent && parent !== element; parent = parent.parentElement!) {
        if (parent.scrollHeight > parent.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return;
      }
      start = {x: event.touches[0].clientX, y: event.touches[0].clientY, distance: 0};
    };
    const touchMove = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1 || element.scrollTop > 0) {reset(); hidePreview(); return;}
      const dy = event.touches[0].clientY - start.y;
      const dx = Math.abs(event.touches[0].clientX - start.x);
      if (dy < 0 || dx > Math.max(20, dy)) {reset(); hidePreview(); return;}
      start.distance = dy;
      if (dy > 12 && event.cancelable) event.preventDefault();
      if (dy > 24) {preview = true; clearTimeout(timer.current); setNotice({kind: 'progress', title: dy >= 64 ? 'Solte para fazer backup' : 'Puxe para fazer backup'});}
    };
    const touchEnd = () => {if (!start) return; const trigger = start.distance >= 64; reset(); hidePreview(); if (trigger) void action.current();};
    const cancel = () => {reset(); hidePreview();};
    element.addEventListener('touchstart', touchStart, {passive: true});
    element.addEventListener('touchmove', touchMove, {passive: false});
    element.addEventListener('touchend', touchEnd);
    element.addEventListener('touchcancel', cancel);
    return () => {element.removeEventListener('touchstart', touchStart); element.removeEventListener('touchmove', touchMove); element.removeEventListener('touchend', touchEnd); element.removeEventListener('touchcancel', cancel);};
  }, [content]);

  return <BackupFeedbackContext.Provider value={{busy, request: () => void request()}}>{children}
    {notice && createPortal(<div className={`backup-feedback backup-feedback--${notice.kind}`} role="status" aria-live="polite" aria-atomic="true">
      {notice.kind === 'success' ? <CheckIcon size={21} /> : notice.kind === 'progress' ? <RefreshIcon size={21} /> : <CloudUploadIcon size={21} />}
      <div><strong>{notice.title}</strong>{notice.detail && <span>{notice.detail}</span>}</div>
    </div>, document.body)}
  </BackupFeedbackContext.Provider>;
}

export function BackupMenuAction() {
  const {busy, request} = useContext(BackupFeedbackContext);
  return <button disabled={busy} onClick={event => {event.currentTarget.closest('details')?.removeAttribute('open'); request();}}>
    <CloudUploadIcon size={18} />{busy ? 'Enviando backup...' : 'Fazer backup agora'}
  </button>;
}
