import {findAvatar} from '../config/avatars';
import {supabase} from './supabase';
import {withCloudActivity} from './connection-state';

type Selection = {avatarId: string; pending: boolean};
const key = (ownerId: string) => `biptag-profile-avatar:${ownerId}`;
const listeners = new Set<() => void>();
let revision = 0;
const changed = () => {revision++; listeners.forEach(fn => fn());};
export const getAvatarRevision = () => revision;
export const subscribeAvatar = (fn: () => void) => {listeners.add(fn); return () => {listeners.delete(fn);};};
export function readAvatar(ownerId: string): Selection | undefined {
  try {const value = JSON.parse(localStorage.getItem(key(ownerId)) || 'null'); return findAvatar(value?.avatarId) ? value : undefined;} catch {return undefined;}
}
export function cacheServerAvatar(ownerId: string, avatarId: unknown) {
  const cached = readAvatar(ownerId);
  if (cached?.pending) return;
  if (!findAvatar(avatarId)) {if (cached) {localStorage.removeItem(key(ownerId)); changed();} return;}
  if (cached?.avatarId === avatarId) return;
  localStorage.setItem(key(ownerId), JSON.stringify({avatarId, pending: false})); changed();
}
export function chooseAvatar(ownerId: string, avatarId: string) {
  if (!findAvatar(avatarId)) throw new Error('Escolha um dos avatares do BIPTAG.');
  localStorage.setItem(key(ownerId), JSON.stringify({avatarId, pending: true})); changed();
}
const running = new Map<string, Promise<void>>();
export async function sendPendingAvatar(ownerId: string) {
  if (!supabase || !navigator.onLine || !readAvatar(ownerId)?.pending) return;
  if (running.has(ownerId)) return running.get(ownerId);
  const operation = (async () => {
    while (navigator.onLine) {
      const choice = readAvatar(ownerId); if (!choice?.pending) break;
      const {data} = await supabase!.auth.getSession();
      if (data.session?.user.id !== ownerId) break;
      await withCloudActivity(ownerId, 'avatar', async () => {
        const {error} = await supabase!.auth.updateUser({data: {avatar_id: choice.avatarId}});
        if (error) throw error;
      });
      const latestSession = await supabase!.auth.getSession();
      if (latestSession.data.session?.user.id !== ownerId) break;
      if (readAvatar(ownerId)?.avatarId === choice.avatarId) {
        localStorage.setItem(key(ownerId), JSON.stringify({...choice, pending: false})); changed();
      }
    }
  })().finally(() => running.delete(ownerId));
  running.set(ownerId, operation); return operation;
}
