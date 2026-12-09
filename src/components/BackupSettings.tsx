import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { CheckIcon, CloudIcon, CloudDownloadIcon, DownloadIcon, RefreshIcon, TrashIcon } from '../icons/Icons';
import { ContextHelp } from './ContextHelp';
import { getBackupStatus, requestDeviceBackup, subscribeBackupStatus } from '../services/backup-controller';
import { listCloudBackups, readCloudBackup, requireBackupUser, syncAllAuditsToSupabase } from '../services/cloud-sync';
import { restoreDocument } from '../services/backup-data';
import {withCloudActivity} from '../services/connection-state';
import { exportDeviceBackup, importDeviceBackup } from '../services/backup-file';
import type { CloudBackup } from '../types/backup';

const date = (value: string) => new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'short'}).format(new Date(value));

export function BackupStatusBar({connected}: {connected: boolean}) {
  const state = useSyncExternalStore(subscribeBackupStatus, getBackupStatus);
  const label = !connected ? 'Dados no aparelho · conecte a conta para backup'
    : state.phase === 'confirmed' ? `Backup confirmado às ${state.confirmedAt ? new Date(state.confirmedAt).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}) : '—'}`
    : state.phase === 'sending' ? 'Enviando backup · pode continuar conferindo'
    : state.phase === 'error' ? 'Backup pendente · dados mantidos no aparelho'
    : state.phase === 'pending' ? 'Salvo no aparelho · backup pendente' : 'Dados mantidos neste aparelho';
  return <div className={`backup-status backup-status--${connected ? state.phase : 'local'}`} role="status">
    {state.phase === 'confirmed' && connected ? <CheckIcon size={14} /> : <CloudIcon size={14} />}<span>{label}</span>
  </div>;
}

export function BackupSettings({userId, onMessage, confirm}: {
  userId?: string; onMessage: (message: string) => void; confirm: (message: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cloud, setCloud] = useState<CloudBackup[] | null>(null);
  const [history, setHistory] = useState<{sourceId: string; deviceId: string} | undefined>();
  const [more, setMore] = useState(false);
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const trash = useLiveQuery(() => db.auditTrash.orderBy('deletedAt').reverse().toArray(), [], []);
  const jobs = useLiveQuery(() => userId ? db.backupJobs.where('ownerId').equals(userId).count() : Promise.resolve(0), [userId], 0);
  const otherOwners = useLiveQuery(() => userId ? db.backupStates.filter(s => s.ownerId !== userId).count() : Promise.resolve(0), [userId], 0);
  const status = useSyncExternalStore(subscribeBackupStatus, getBackupStatus);
  useEffect(() => {setCloud(null); setHistory(undefined); setMessage(null);}, [userId]);
  useEffect(() => {void navigator.storage?.persisted?.().then(setPersistent).catch(() => {});}, []);

  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage(null);
    try {await work();} catch (error) {setMessage(error instanceof Error ? error.message : 'Não foi possível concluir. Os dados locais foram mantidos.');}
    finally {setBusy(false);}
  }
  async function load(nextHistory?: {sourceId: string; deviceId: string}, append = false) {
    const rows = await listCloudBackups(append ? cloud?.length ?? 0 : 0, nextHistory);
    setCloud(current => append ? [...(current ?? []), ...rows] : rows);
    setHistory(nextHistory); setMore(rows.length === 50);
  }
  async function restore(row: CloudBackup) {
    if (!await confirm(`${row.farm_name} · ${date(row.received_at)} · ${row.device_name}. Uma cópia independente será adicionada ao aparelho. O trabalho atual será mantido.`)) return;
    const owner = userId;
    if (!owner) return;
    const document = await readCloudBackup(row.id);
    await requireBackupUser(owner);
    await withCloudActivity(owner, 'restore', () => restoreDocument(document));
    requestDeviceBackup();
    setMessage('Cópia recuperada. Abra a lista de auditorias ou cadastros para continuar.');
    onMessage('Backup recuperado como uma cópia.');
  }

  return <section className="backup-settings" aria-labelledby="backup-settings-title">
    <div className="backup-settings__heading"><div><span className="eyebrow">SEU TRABALHO PROTEGIDO</span><h2 id="backup-settings-title">Backup e recuperação</h2></div>
      <ContextHelp title="Como seus dados são protegidos"><p>As conferências são gravadas primeiro no aparelho. Com conta e internet, o app cria versões de backup em segundo plano enquanto está aberto. O recebimento em outro aparelho acontece somente quando você escolhe um backup.</p><p>Restaurar cria uma cópia independente. Os backups antigos permanecem disponíveis e remover uma auditoria da lista não apaga os backups da conta.</p><p>Sem internet, o envio fica pendente. Um arquivo de backup completo também permite recuperar auditorias, cadastros, estrelas e a lixeira. Guarde esse arquivo em um local seguro.</p></ContextHelp></div>
    <div className="experience-card backup-settings__summary">
      <CloudIcon size={26} /><div><strong>{userId ? status.phase === 'confirmed' ? 'Backup confirmado' : 'Backup automático ativo' : 'Backup local disponível'}</strong>
        <p>{userId ? status.phase === 'error' ? status.message : status.confirmedAt ? `Última confirmação: ${date(status.confirmedAt)}.` : 'O envio será confirmado após o recebimento no servidor.' : 'Conecte a conta acima para ativar a proteção na nuvem.'}</p>
        {Boolean(jobs) && <small>{jobs} conjunto(s) aguardando confirmação.</small>}
        {Boolean(otherOwners) && <small>Há dados vinculados a outra conta. Eles não serão enviados para esta conta.</small>}
      </div>
    </div>
    {userId && <div className="backup-settings__actions">
      <button className="button button--primary" disabled={busy} onClick={() => void action(async () => {const result = await syncAllAuditsToSupabase(userId); requestDeviceBackup(); setMessage(result.sent ? `${result.sent} versão(ões) confirmada(s) pelo servidor.` : 'Nenhuma alteração nova para enviar nesta conta.');})}><CloudIcon size={20} />Fazer backup agora</button>
      <button className="button button--secondary" disabled={busy} onClick={() => void action(() => load(undefined))}><CloudDownloadIcon size={20} />Escolher backup para receber</button>
    </div>}
    {cloud && <section className="backup-settings__catalog" aria-label="Backups disponíveis">
      <h3>{history ? 'Versões deste aparelho' : 'Backups da sua conta'}</h3>
      {history && <button className="button button--ghost" disabled={busy} onClick={() => void action(async () => {setHistory(undefined); const rows = await listCloudBackups(); setCloud(rows); setMore(rows.length === 50);})}>Voltar para os backups</button>}
      {!cloud.length && <p>Nenhum backup encontrado nesta seleção.</p>}
      {cloud.map(row => <article className="backup-copy" key={row.id}><div><strong>{row.farm_name}</strong><small>{row.device_name} · {date(row.received_at)}</small><small>{row.record_count} {row.scope === 'workspace' ? 'cadastros e marcações' : 'registros no histórico'}</small></div>
        <button className="button button--secondary" disabled={busy} onClick={() => void action(() => restore(row))}>Restaurar como cópia</button>
        {!history && <button className="backup-copy__versions" disabled={busy} onClick={() => void action(() => load({sourceId: row.source_id, deviceId: row.device_id}))}><RefreshIcon size={15} />Ver versões anteriores</button>}
      </article>)}
      {more && <button className="button button--ghost button--full" disabled={busy} onClick={() => void action(() => load(history, true))}>Carregar mais backups</button>}
    </section>}
    <details className="backup-settings__details"><summary><DownloadIcon size={19} />Arquivo de backup completo</summary>
      <p>Guarde uma cópia restaurável fora do aparelho. Inclui auditorias, cadastros, animais procurados e lixeira.</p>
      <button className="button button--secondary button--full" disabled={busy} onClick={() => void action(async () => {
        const content = await exportDeviceBackup();
        const url = URL.createObjectURL(new Blob([content], {type: 'application/json'}));
        const link = document.createElement('a'); link.href = url; link.download = `BIPTAG-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage('Arquivo gerado. Guarde-o fora deste aparelho para poder recuperar os dados.');
      })}>Baixar backup completo</button>
      <button className="button button--ghost button--full" disabled={busy} onClick={() => input.current?.click()}>Restaurar arquivo de backup</button>
      <input ref={input} className="backup-file-input" type="file" accept=".json,application/json" tabIndex={-1} aria-label="Arquivo de backup BIPTAG" onChange={event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
        if (file) void action(async () => {if (!await confirm('O arquivo será restaurado em cópias independentes. Nenhum trabalho existente será substituído.')) return; await importDeviceBackup(await file.text()); requestDeviceBackup(); setMessage('Arquivo restaurado em cópias independentes.');});
      }} />
    </details>
    <details className="backup-settings__details"><summary><TrashIcon size={19} />Lixeira deste aparelho <span>{trash.length}</span></summary>
      {!trash.length && <p>A lixeira está vazia.</p>}
      {trash.map(item => <article className="backup-copy" key={item.id}><div><strong>{item.farmName}</strong><small>Removida em {date(item.deletedAt)}</small></div>
        <button className="button button--secondary" disabled={busy} onClick={() => void action(async () => {if (!await confirm(`Recuperar uma cópia de ${item.farmName}?`)) return; await restoreDocument(item.document); requestDeviceBackup(); onMessage('Auditoria recuperada da lixeira.');})}>Recuperar cópia</button></article>)}
    </details>
    {persistent === false && <button className="button button--ghost button--full" onClick={() => void action(async () => {const granted = await navigator.storage?.persist?.(); setPersistent(Boolean(granted)); setMessage(granted ? 'Armazenamento persistente autorizado pelo navegador.' : 'O navegador não autorizou a proteção adicional. Mantenha o backup na nuvem ou em arquivo.');})}>Solicitar proteção do armazenamento</button>}
    {message && <p className="inline-status" role="status">{message}</p>}
  </section>;
}
