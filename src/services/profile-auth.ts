import {supabase} from './supabase';

export function authErrorMessage(error: unknown) {
  const value = error as {code?: string; message?: string};
  const messages: Record<string, string> = {
    invalid_credentials: 'E-mail ou senha incorretos.', email_not_confirmed: 'Confirme o e-mail recebido antes de entrar.',
    user_already_exists: 'Este e-mail já tem uma conta. Use Entrar.', email_exists: 'Este e-mail já tem uma conta. Use Entrar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 6 caracteres.', signup_disabled: 'A criação de contas está indisponível no momento.',
    over_email_send_rate_limit: 'Aguarde alguns minutos antes de tentar novamente.', over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
    email_address_invalid: 'Confira o endereço de e-mail.', email_address_not_authorized: 'Não foi possível enviar a confirmação para este e-mail.'
  };
  return messages[value?.code ?? ''] || (/fetch|network/i.test(value?.message ?? '') ? 'Sem comunicação com o servidor. Confira sua conexão e tente novamente.' : value?.message || 'Não foi possível concluir. Tente novamente.');
}

export function validateAccountForm(mode: 'login' | 'signup', email: string, password: string, confirmation: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Informe um e-mail válido.';
  if (!password || (mode === 'signup' && password.length < 6)) return 'Use uma senha com pelo menos 6 caracteres.';
  if (mode === 'signup' && password !== confirmation) return 'As senhas não conferem.';
  return null;
}

export async function submitAccount(mode: 'login' | 'signup', email: string, password: string, confirmation: string, redirectTo: string) {
  const invalid = validateAccountForm(mode, email, password, confirmation);
  if (invalid) throw new Error(invalid);
  if (!supabase) throw new Error('Conta indisponível neste acesso. Seus dados continuam no aparelho.');
  if (mode === 'login') {
    const {data, error} = await supabase.auth.signInWithPassword({email: email.trim(), password});
    if (error) throw error;
    if (!data.session) throw new Error('O servidor não confirmou a entrada. Tente novamente.');
    return 'Conta conectada. O backup será enviado em segundo plano.';
  }
  const {data, error} = await supabase.auth.signUp({email: email.trim(), password,
    options: {data: {app: 'biptag'}, emailRedirectTo: redirectTo}});
  if (error) throw error;
  if (data.session) return 'Conta criada e conectada. Seu trabalho neste aparelho foi preservado.';
  // Confirm-email configurations may intentionally hide whether the account already exists.
  if (data.user) return 'Confira seu e-mail para continuar. Se você já tem uma conta, use Entrar.';
  throw new Error('O servidor não confirmou o cadastro. Tente novamente.');
}
