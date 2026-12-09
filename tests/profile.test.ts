import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Session} from '@supabase/supabase-js';
import {activateConnection, classifyConnectionFailure, connectionPresentation, getConnectionSnapshot, withCloudActivity} from '../src/services/connection-state';
import {cacheServerAvatar, chooseAvatar, readAvatar, sendPendingAvatar} from '../src/services/profile-avatar';
import {submitAccount, validateAccountForm, authErrorMessage} from '../src/services/profile-auth';
import {avatars, findAvatar} from '../src/config/avatars';

const remote = vi.hoisted(() => ({owner: 'a', update: vi.fn(), signUp: vi.fn(), signIn: vi.fn()}));
vi.mock('../src/services/supabase', () => ({supabase: {auth: {
  getSession: async () => ({data: {session: {user: {id: remote.owner}}}}),
  updateUser: remote.update, signUp: remote.signUp, signInWithPassword: remote.signIn
}}}));
const session = {user: {id: 'a'}, expires_at: 2000} as Session;
const confirmed = {ownerId: 'a', confirmed: true, checking: false, active: 0, failures: {}};
beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key)});
  vi.stubGlobal('navigator', {onLine: true});
  remote.owner = 'a'; remote.update.mockReset().mockResolvedValue({error: null}); remote.signUp.mockReset(); remote.signIn.mockReset();
  activateConnection(undefined); activateConnection('a');
});
afterEach(() => {activateConnection(undefined); vi.unstubAllGlobals();});

describe('truthful profile connection indicator', () => {
  const present = (cloud = confirmed, backup = {phase: 'local'} as const) => connectionPresentation(session, true, cloud, backup, false, 1000000);
  it('requires a current session and a backend confirmation before green', () => {
    expect(present().kind).toBe('connected');
    expect(present({...confirmed, confirmed: false}).kind).toBe('syncing');
    expect(present({...confirmed, ownerId: 'b'}).kind).toBe('syncing');
    expect(connectionPresentation(null, true, confirmed, {phase: 'confirmed'}, false, 1000000).kind).toBe('disconnected');
    expect(connectionPresentation({...session, expires_at: 900}, false, confirmed, {phase: 'confirmed'}, false, 1000000).kind).toBe('disconnected');
  });
  it('does not claim green while a backup or avatar is pending', () => {
    expect(connectionPresentation(session, true, confirmed, {phase: 'pending'}, false, 1000000)).toMatchObject({kind: 'syncing', label: 'Sincronização pendente', animated: false});
    expect(connectionPresentation(session, true, confirmed, {phase: 'confirmed'}, true, 1000000).kind).toBe('syncing');
    expect(connectionPresentation(session, true, confirmed, {phase: 'sending'}, false, 1000000).animated).toBe(true);
  });
  it('distinguishes unavailable networking, HTTP failure and expired authentication', () => {
    expect(classifyConnectionFailure(new Error('Backup failed', {cause: {message: 'Failed to fetch'}})).connectivity).toBe(true);
    expect(classifyConnectionFailure({message: 'Server error', status: 503}).connectivity).toBe(false);
    expect(connectionPresentation(session, false, confirmed, {phase: 'error'}, false, 1000000).kind).toBe('offline');
    expect(connectionPresentation(session, true, confirmed, {phase: 'error', message: 'Rejected'}, false, 1000000)).toMatchObject({kind: 'error', detail: 'Rejected'});
    const expired = {...confirmed, failures: {probe: classifyConnectionFailure({status: 401})}};
    expect(connectionPresentation(session, true, expired, {phase: 'confirmed'}, false, 1000000).kind).toBe('disconnected');
  });
  it('does not erase an upload error after an unrelated successful connectivity check', async () => {
    await expect(withCloudActivity('a', 'upload', async () => {throw new Error('Rejected snapshot');})).rejects.toThrow();
    await withCloudActivity('a', 'probe', async () => true);
    expect(getConnectionSnapshot().failures.upload.message).toBe('Rejected snapshot');
    await withCloudActivity('a', 'upload', async () => true);
    expect(getConnectionSnapshot().failures).toEqual({});
  });
  it('ignores a previous account reply after switching account', async () => {
    let finish!: () => void;
    const running = withCloudActivity('a', 'download', () => new Promise<void>(resolve => {finish = resolve;}));
    expect(getConnectionSnapshot().active).toBe(1);
    activateConnection('b'); finish(); await running;
    expect(getConnectionSnapshot()).toMatchObject({ownerId: 'b', active: 0, confirmed: false});
  });
  it('ignores cancelled monitor results while releasing their activity counter', async () => {
    let valid = true; let finish!: () => void;
    const running = withCloudActivity('a', 'probe', () => new Promise<void>(resolve => {finish = resolve;}), () => valid);
    valid = false; finish(); await running;
    expect(getConnectionSnapshot()).toMatchObject({confirmed: false, active: 0, checking: false});
  });
});

describe('owned avatar preferences and offline retry', () => {
  it('provides exactly the supplied breeds and rejects unknown image identifiers', () => {
    expect(avatars).toHaveLength(8); expect(new Set(avatars.map(a => a.id)).size).toBe(8);
    expect(findAvatar('jersey')?.src).toBe('/biptag_avatares/avatars/jersey.webp');
    expect(findAvatar('https://external/avatar')).toBeUndefined();
    expect(() => chooseAvatar('a', '../other')).toThrow();
  });
  it('retains an offline choice and sends it once connectivity returns', async () => {
    vi.stubGlobal('navigator', {onLine: false}); chooseAvatar('a', 'jersey');
    await sendPendingAvatar('a'); expect(remote.update).not.toHaveBeenCalled(); expect(readAvatar('a')?.pending).toBe(true);
    vi.stubGlobal('navigator', {onLine: true}); await sendPendingAvatar('a');
    expect(remote.update).toHaveBeenCalledWith({data: {avatar_id: 'jersey'}}); expect(readAvatar('a')).toEqual({avatarId: 'jersey', pending: false});
  });
  it('does not overwrite a pending choice with stale account metadata', () => {
    chooseAvatar('a', 'gir'); cacheServerAvatar('a', 'holandesa');
    expect(readAvatar('a')?.avatarId).toBe('gir'); expect(readAvatar('b')).toBeUndefined();
  });
  it('does not send an old account preference while another account is logged in', async () => {
    chooseAvatar('a', 'gir'); remote.owner = 'b'; await sendPendingAvatar('a');
    expect(remote.update).not.toHaveBeenCalled(); expect(readAvatar('a')?.pending).toBe(true);
  });
  it('retains failed updates for retry and clears the error only when confirmed', async () => {
    chooseAvatar('a', 'gir'); remote.update.mockResolvedValueOnce({error: {message: 'Server rejected', status: 500}});
    await expect(sendPendingAvatar('a')).rejects.toBeDefined(); expect(readAvatar('a')?.pending).toBe(true);
    expect(getConnectionSnapshot().failures.avatar.message).toBe('Server rejected');
    await sendPendingAvatar('a'); expect(readAvatar('a')?.pending).toBe(false); expect(getConnectionSnapshot().failures).toEqual({});
  });
  it('sends the latest selection if it changes during an in-flight request', async () => {
    let finish!: (value: {error: null}) => void;
    remote.update.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
    chooseAvatar('a', 'gir'); const running = sendPendingAvatar('a');
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    chooseAvatar('a', 'simental'); finish({error: null}); await running;
    expect(remote.update).toHaveBeenLastCalledWith({data: {avatar_id: 'simental'}});
    expect(readAvatar('a')).toEqual({avatarId: 'simental', pending: false});
  });
});

describe('account access', () => {
  it('validates registration, while allowing existing accounts to enter with their current password', () => {
    expect(validateAccountForm('signup', 'bad', 'abcdef', 'abcdef')).toMatch(/e-mail/);
    expect(validateAccountForm('signup', 'a@example.com', 'abcdef', 'other')).toMatch(/conferem/);
    expect(validateAccountForm('login', 'a@example.com', '12345', '')).toBeNull();
  });
  it('handles autoconfirmed sign-up without resetting the local database', async () => {
    remote.signUp.mockResolvedValue({data: {session, user: session.user}, error: null});
    expect(await submitAccount('signup', ' a@example.com ', 'abcdef', 'abcdef', 'https://biptag.vercel.app')).toMatch(/criada e conectada/);
    expect(remote.signUp).toHaveBeenCalledWith({email: 'a@example.com', password: 'abcdef', options: {data: {app: 'biptag'}, emailRedirectTo: 'https://biptag.vercel.app'}});
  });
  it('does not claim an authenticated account when confirmation is required', async () => {
    remote.signUp.mockResolvedValue({data: {session: null, user: {id: 'a'}}, error: null});
    expect(await submitAccount('signup', 'a@example.com', 'abcdef', 'abcdef', 'https://biptag.vercel.app')).toMatch(/Confira seu e-mail/);
  });
  it('does not report success without a server-confirmed login session', async () => {
    remote.signIn.mockResolvedValue({data: {session: null}, error: null});
    await expect(submitAccount('login', 'a@example.com', 'abcdef', '', '')).rejects.toThrow(/não confirmou/);
    expect(authErrorMessage({code: 'invalid_credentials'})).toBe('E-mail ou senha incorretos.');
  });
});
