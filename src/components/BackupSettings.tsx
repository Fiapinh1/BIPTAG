import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { CloudIcon, CloudDownloadIcon, DownloadIcon, RefreshIcon, ShieldCheckIcon, TrashIcon } from '../icons/Icons';
import { ContextHelp } from './ContextHelp';
import { getBackupStatus, requestDeviceBackup, subscribeBackupStatus } from '../services/backup-controller';
import { listCloudBackups, readCloudBackup, requireBackupUser, syncAllAuditsToSupabase } from '../services/cloud-sync';
import { restoreDocument } from '../services/backup-data';
import {withCloudActivity} from '../services/connection-state';
import { exportDeviceBackup, importDeviceBackup } from '../services/backup-file';
import type { CloudBackup } from '../types/backup';

const date = (value: string) => new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'short'}).format(new Date(value));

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
    <div className="backup-settings__heading"><h2 id="backup-settings-title">Backup e recuperação</h2>
      <ContextHelp title="Como seus dados são protegidos"><p>As conferências são gravadas primeiro no aparelho. Com conta e internet, o app cria versões de backup em segundo plano enquanto está aberto. O recebimento em outro aparelho acontece somente quando você escolhe um backup.</p><p>Restaurar cria uma cópia independente. Os backups antigos permanecem disponíveis e remover uma auditoria da lista não apaga os backups da conta.</p><p>Sem internet, o envio fica pendente. Um arquivo de backup completo também permite recuperar auditorias, cadastros, estrelas e a lixeira. Guarde esse arquivo em um local seguro.</p>
        {!userId && <p>Entre na conta para ativar o backup na nuvem. O arquivo de backup e a lixeira continuam disponíveis neste aparelho.</p>}
        {userId && status.phase === 'error' && <p>{status.message || 'O envio não foi confirmado. Seus dados continuam no aparelho.'}</p>}
        {Boolean(otherOwners) && <p>Há dados vinculados a outra conta. Eles não serão enviados para esta conta. Entre na conta de origem para retomar a proteção desses dados.</p>}
        <p>A proteção do armazenamento depende da autorização do navegador e não substitui o backup.</p>
      </ContextHelp></div>
    {userId && <div className={`backup-settings__summary${status.phase === 'error' ? ' has-error' : ''}`} role="status">
      <CloudIcon size={19} /><div><strong>{status.phase === 'confirmed' ? 'Backup confirmado' : status.phase === 'sending' ? 'Enviando backup' : status.phase === 'error' ? 'Envio não confirmado' : status.phase === 'pending' ? 'Envio pendente' : 'Dados neste aparelho'}</strong>
        {status.confirmedAt && <small>{date(status.confirmedAt)}</small>}
      </div>{Boolean(jobs) && <span className="backup-settings__pending">{jobs} pendente(s)</span>}
    </div>}
    {Boolean(otherOwners) && <span className="backup-settings__owner-notice">Há dados de outra conta. Consulte a ajuda.</span>}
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
    <details className="backup-settings__details"><summary><DownloadIcon size={19} />Backup em arquivo</summary>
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
    <details className="backup-settings__details"><summary><TrashIcon size={19} />Lixeira <span className="backup-settings__count">{trash.length}</span></summary>
      {!trash.length && <p>A lixeira está vazia.</p>}
      {trash.map(item => <article className="backup-copy" key={item.id}><div><strong>{item.farmName}</strong><small>Removida em {date(item.deletedAt)}</small></div>
        <button className="button button--secondary" disabled={busy} onClick={() => void action(async () => {if (!await confirm(`Recuperar uma cópia de ${item.farmName}?`)) return; await restoreDocument(item.document); requestDeviceBackup(); onMessage('Auditoria recuperada da lixeira.');})}>Recuperar cópia</button></article>)}
    </details>
    {persistent === false && <details className="backup-settings__details"><summary><ShieldCheckIcon size={19} />Armazenamento</summary>
      <p>Peça ao navegador proteção adicional para os dados locais.</p>
      <button className="button button--ghost button--full" disabled={busy} onClick={() => void action(async () => {const granted = await navigator.storage?.persist?.(); setPersistent(Boolean(granted)); setMessage(granted ? 'Armazenamento persistente autorizado pelo navegador.' : 'O navegador não autorizou a proteção adicional. Mantenha o backup na nuvem ou em arquivo.');})}>Proteger armazenamento</button>
    </details>}
    {message && <p className="inline-status" role="status">{message}</p>}
  </section>;
}
