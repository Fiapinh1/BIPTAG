import type {Session} from '@supabase/supabase-js';
import type {BackupStatus} from './backup-controller';

export type ConnectionKind = 'connected' | 'syncing' | 'offline' | 'error' | 'disconnected';
type Failure = {message: string; connectivity: boolean; expired: boolean};
export type ConnectionSnapshot = {ownerId?: string; confirmed: boolean; checking: boolean; active: number; failures: Record<string, Failure>};
let state: ConnectionSnapshot = {confirmed: false, checking: false, active: 0, failures: {}};
let generation = 0;
const listeners = new Set<() => void>();
const publish = (next: ConnectionSnapshot) => {state = next; listeners.forEach(fn => fn());};
export const getConnectionSnapshot = () => state;
export const subscribeConnection = (fn: () => void) => {listeners.add(fn); return () => {listeners.delete(fn);};};

export function classifyConnectionFailure(error: unknown): Failure {
  const value = error as {message?: string; status?: number; code?: string; name?: string; cause?: unknown} | null;
  if (value?.cause) return classifyConnectionFailure(value.cause);
  const message = value?.message || 'Não foi possível comunicar com o servidor.';
  return {message, expired: value?.status === 401 || ['session_not_found', 'refresh_token_not_found', 'bad_jwt', 'user_not_found'].includes(value?.code ?? ''),
    connectivity: value?.name === 'AbortError' || value?.name === 'TimeoutError' || /failed to fetch|fetch failed|network|load failed|conexão interrompida|envio demorou/i.test(message)};
}

export function activateConnection(ownerId?: string) {
  if (state.ownerId === ownerId) return;
  generation++;
  publish({ownerId, confirmed: false, checking: false, active: 0, failures: {}});
}

/** Scope every completion to its account, including replies received after logout. */
export async function withCloudActivity<T>(ownerId: string, channel: string, work: () => Promise<T>, valid = () => true): Promise<T> {
  const revision = generation;
  const current = () => revision === generation && state.ownerId === ownerId;
  if (current()) publish({...state, checking: channel === 'probe' || state.checking, active: state.active + 1});
  try {
    const result = await work();
    if (current() && valid()) {
      const failures = {...state.failures}; delete failures[channel];
      publish({...state, confirmed: true, failures});
    }
    return result;
  } catch (error) {
    if (current() && valid()) publish({...state, failures: {...state.failures, [channel]: classifyConnectionFailure(error)}});
    throw error;
  } finally {
    if (current()) publish({...state, checking: channel === 'probe' ? false : state.checking, active: Math.max(0, state.active - 1)});
  }
}

export function connectionPresentation(session: Session | null, online: boolean, cloud: ConnectionSnapshot, backup: BackupStatus, avatarPending = false, now = Date.now()) {
  const valid = Boolean(session && session.expires_at && session.expires_at * 1000 > now);
  const failures = cloud.ownerId === session?.user.id ? Object.values(cloud.failures) : [];
  const result = (kind: ConnectionKind, label: string, detail: string, animated = false) => ({kind, label, detail, animated});
  if (!valid || failures.some(f => f.expired)) return result('disconnected', session ? 'Sessão encerrada' : 'Conta desconectada', 'Entre na conta para ativar o backup. Os dados deste aparelho estão preservados.');
  if (!online || failures.some(f => f.connectivity)) return result('offline', 'Offline', 'Dados salvos neste aparelho. O envio pendente será retomado quando a conexão voltar.');
  const error = failures.find(f => !f.connectivity) || (backup.phase === 'error' ? {message: backup.message} : undefined);
  if (error) return result('error', 'Erro de sincronização', error.message || 'O envio não foi confirmado. Seus dados permanecem neste aparelho.');
  if (cloud.active || backup.phase === 'sending') return result('syncing', 'Sincronizando', 'Comunicando com o servidor. Você pode continuar usando o aplicativo.', true);
  if (backup.phase === 'pending' || avatarPending) return result('syncing', 'Sincronização pendente', 'As alterações estão no aparelho e aguardam confirmação do servidor.');
  if (cloud.ownerId !== session?.user.id || !cloud.confirmed) return result('syncing', 'Verificando conexão', 'Aguardando confirmação da conta e do banco de dados.', true);
  return result('connected', 'Conectado', 'Sessão e acesso ao banco confirmados. Nenhuma pendência conhecida.');
}
