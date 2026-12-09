import {useEffect, useState, useSyncExternalStore} from 'react';
import type {Session} from '@supabase/supabase-js';
import {supabase} from '../services/supabase';
import {activateConnection, connectionPresentation, getConnectionSnapshot, subscribeConnection, withCloudActivity} from '../services/connection-state';
import {getBackupStatus, subscribeBackupStatus} from '../services/backup-controller';
import {cacheServerAvatar, getAvatarRevision, readAvatar, sendPendingAvatar, subscribeAvatar} from '../services/profile-avatar';
import {findAvatar} from '../config/avatars';

export function useProfile(session: Session | null, online: boolean) {
  const cloud = useSyncExternalStore(subscribeConnection, getConnectionSnapshot);
  const backup = useSyncExternalStore(subscribeBackupStatus, getBackupStatus);
  useSyncExternalStore(subscribeAvatar, getAvatarRevision);
  const [clock, setClock] = useState(Date.now());
  const ownerId = session?.user.id;
  useEffect(() => {
    setClock(Date.now());
    const remaining = (session?.expires_at ?? 0) * 1000 - Date.now();
    if (remaining > 0) {const timer = setTimeout(() => setClock(Date.now()), Math.min(remaining + 10, 2147483647)); return () => clearTimeout(timer);}
  }, [session?.expires_at]);
  useEffect(() => {
    if (ownerId) {try {cacheServerAvatar(ownerId, session?.user.user_metadata.avatar_id);} catch {/* Account remains usable if preference storage is unavailable. */}}
  }, [ownerId, session?.user.user_metadata.avatar_id]);
  useEffect(() => {
    activateConnection(ownerId);
    if (!ownerId || !supabase) return;
    let stopped = false; let probing = false;
    const check = async () => {
      setClock(Date.now());
      if (stopped || probing || !navigator.onLine) return;
      probing = true;
      try {
        await withCloudActivity(ownerId, 'probe', async () => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const deadline = new Promise<never>((_resolve, reject) => {timer = setTimeout(() => reject(new DOMException('Verificação de conexão demorou.', 'TimeoutError')), 10000);});
          const response = await Promise.race([supabase!.auth.getUser(), deadline]).finally(() => clearTimeout(timer));
          const {data, error} = response;
          if (error) throw error;
          if (stopped || data.user?.id !== ownerId) throw new Error('A conta mudou.');
          // A minimal owned-row probe confirms RLS access without receiving audit payloads or a catalog.
          const probe = await supabase!.from('biptag_backups').select('id').eq('user_id', ownerId).limit(1).abortSignal(AbortSignal.timeout(10000));
          if (probe.error) throw probe.error;
          if (!stopped) cacheServerAvatar(ownerId, data.user.user_metadata?.avatar_id);
        }, () => !stopped);
        if (!stopped) await sendPendingAvatar(ownerId);
      } catch {/* Connection details are published by withCloudActivity. */}
      finally {probing = false;}
    };
    const visible = () => {if (document.visibilityState === 'visible') void check();};
    void check();
    const timer = setInterval(() => {void check();}, 60000);
    window.addEventListener('online', check); document.addEventListener('visibilitychange', visible);
    window.addEventListener('biptag:connection-check', check);
    return () => {stopped = true; clearInterval(timer); window.removeEventListener('online', check); document.removeEventListener('visibilitychange', visible); window.removeEventListener('biptag:connection-check', check);};
  }, [ownerId]);
  const selection = ownerId ? readAvatar(ownerId) : undefined;
  const connection = connectionPresentation(session, online, cloud, backup, selection?.pending, clock);
  return {connection, avatar: connection.kind === 'disconnected' ? undefined : findAvatar(selection?.avatarId ?? session?.user.user_metadata.avatar_id), avatarPending: Boolean(selection?.pending), refreshConnection: () => window.dispatchEvent(new Event('biptag:connection-check'))};
}
