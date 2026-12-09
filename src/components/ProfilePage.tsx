import {useEffect, useRef, useState, type FormEvent} from 'react';
import type {Session} from '@supabase/supabase-js';
import {avatars} from '../config/avatars';
import {ProfileAvatar} from './ProfileAvatar';
import {BackupSettings} from './BackupSettings';
import {CheckIcon, LogOutIcon, RefreshIcon, UserIcon} from '../icons/Icons';
import {ContextHelp} from './ContextHelp';
import {supabase, isSupabaseConfigured} from '../services/supabase';
import {authErrorMessage, submitAccount} from '../services/profile-auth';
import {chooseAvatar, sendPendingAvatar} from '../services/profile-avatar';
import type {useProfile} from '../hooks/useProfile';

export function ProfilePage({session, profile, onMessage, confirm}: {
  session: Session | null; profile: ReturnType<typeof useProfile>; onMessage: (message: string) => void;
  confirm: (title: string, message: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState<string>(); const [failed, setFailed] = useState(false);
  const locked = useRef(false);
  const connected = Boolean(session && profile.connection.kind !== 'disconnected');
  useEffect(() => {
    if (!message || failed || !connected) return;
    const timer = setTimeout(() => setMessage(undefined), 3500);
    return () => clearTimeout(timer);
  }, [message, failed, connected]);
  async function authenticate(event: FormEvent) {
    event.preventDefault(); if (locked.current) return;
    locked.current = true; setBusy(true); setMessage(undefined); setFailed(false);
    try {
      const result = await submitAccount(mode, email, password, confirmation, window.location.origin);
      setMessage(result); setPassword(''); setConfirmation('');
    } catch (error) {setMessage(authErrorMessage(error)); setFailed(true);}
    finally {locked.current = false; setBusy(false);}
  }
  async function signOut() {
    if (locked.current || !supabase) return;
    if (!await confirm('Sair neste aparelho?', 'As auditorias e os envios pendentes ficam neste aparelho. Para retomar o backup, entre novamente na mesma conta. Os outros aparelhos continuam conectados.')) return;
    locked.current = true; setBusy(true);
    try {const {error} = await supabase.auth.signOut({scope: 'local'}); if (error) throw error; setMessage(undefined); setFailed(false);}
    catch (error) {setMessage(authErrorMessage(error)); setFailed(true);}
    finally {locked.current = false; setBusy(false);}
  }
  function selectAvatar(id: string) {
    if (!session) return;
    try {
      chooseAvatar(session.user.id, id); setMessage(undefined);
      void sendPendingAvatar(session.user.id).catch(() => {});
    } catch {setMessage('Não foi possível guardar a escolha neste aparelho. Tente novamente.'); setFailed(true);}
  }
  return <section className="profile-page" aria-labelledby="profile-title">
    <header className="profile-page__heading"><h1 id="profile-title">Meu Perfil</h1><ContextHelp title="Sua conta no BIPTAG">
      <p>Entre na sua conta ou escolha Criar conta. As auditorias já salvas neste aparelho são preservadas.</p>
      <p>{profile.connection.detail}</p>
      <p>Com conta e internet, os backups são enviados automaticamente. Receber o trabalho de outro aparelho exige escolher um backup e restaurar uma cópia.</p>
      <p>O avatar escolhido fica disponível offline. Sair neste aparelho mantém os dados locais e as sessões dos outros aparelhos.</p>
    </ContextHelp></header>
    {connected && <div className="profile-identity">
      <ProfileAvatar avatar={profile.avatar} kind={profile.connection.kind} animated={profile.connection.animated} large />
      <div><p className="profile-email">{session?.user.email}</p><div className="profile-identity__status">
        <span className={`profile-connection profile-connection--${profile.connection.kind}`} role="status"><span />{profile.connection.label}</span>
        {(profile.connection.kind === 'error' || profile.connection.kind === 'offline') && <button className="profile-connection-retry" aria-label="Verificar conexão" title="Verificar conexão" onClick={profile.refreshConnection}><RefreshIcon size={18} /></button>}
      </div></div>
    </div>}
    {!connected && session && <p className="profile-session-notice" role="status">Sessão encerrada. Entre novamente.</p>}
    {message && <div className={`profile-message${failed ? ' is-error' : ''}`} role={failed ? 'alert' : 'status'}>{message}</div>}
    {!connected && isSupabaseConfigured && <form className="profile-auth" onSubmit={event => void authenticate(event)}>
      <div className="profile-auth__tabs" role="group" aria-label="Acesso à conta">
        <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => {setMode('login'); setMessage(undefined);}}>Entrar</button>
        <button type="button" aria-pressed={mode === 'signup'} disabled={busy} onClick={() => {setMode('signup'); setMessage(undefined);}}>Criar conta</button>
      </div>
      <label htmlFor="profile-email">E-mail</label><input id="profile-email" className="text-input" required type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} placeholder="seuemail@exemplo.com" disabled={busy} />
      <div className="profile-auth__password-label"><label htmlFor="profile-password">Senha</label><button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button></div>
      <input id="profile-password" className="text-input" required minLength={mode === 'signup' ? 6 : undefined} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'signup' ? 'Pelo menos 6 caracteres' : 'Sua senha'} disabled={busy} />
      {mode === 'signup' && <><label htmlFor="profile-confirmation">Confirmar senha</label><input id="profile-confirmation" className="text-input" type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} placeholder="Repita sua senha" /></>}
      <button className="button button--primary button--full" disabled={busy} type="submit"><UserIcon size={19} />{busy ? 'Aguarde...' : mode === 'signup' ? 'Criar minha conta' : 'Entrar na conta'}</button>
    </form>}
    {connected && <section className="profile-picker" aria-labelledby="avatar-title">
      <div className="profile-picker__heading"><h2 id="avatar-title">Escolha seu avatar</h2><span role="status">{profile.avatarPending ? 'Envio pendente' : profile.avatar?.name}</span></div>
      <div className="profile-picker__grid" role="group" aria-label="Avatares de raças leiteiras">{avatars.map(avatar => <button key={avatar.id} type="button" aria-pressed={profile.avatar?.id === avatar.id} onClick={() => selectAvatar(avatar.id)}>
        <span><img src={avatar.src} alt="" width={64} height={64} />{profile.avatar?.id === avatar.id && <span className="profile-picker__check"><CheckIcon size={13} /></span>}</span><small>{avatar.name}</small>
      </button>)}</div>
    </section>}
    <BackupSettings userId={connected ? session?.user.id : undefined} onMessage={onMessage} confirm={message => confirm('Recuperar uma cópia?', message)} />
    {session && <button className="button button--ghost button--full profile-signout" disabled={busy} onClick={() => void signOut()}><LogOutIcon size={18} />Sair neste aparelho</button>}
  </section>;
}
