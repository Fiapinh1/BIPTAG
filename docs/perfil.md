# Meu Perfil, conta e avatares

A navegação principal tem **Início → Configurações → Perfil**. O menu de uma auditoria conserva as quatro opções de campo. As configurações também oferecem acesso a Meu Perfil em **Conta e backups**, sem remover os controles de recuperação existentes.

## Acesso à conta

A tela sem sessão destaca o formulário, com ajuda ao lado de **Meu Perfil**. Explicações de proteção e de conexão ficam nessa ajuda, sem cartões de apresentação ou parágrafos repetidos. Com sessão válida, o cartão mostra somente avatar, e-mail e estado. Erro/offline mantém a ação acessível **Verificar conexão**, apresentada como ícone de atualização; o motivo completo permanece na ajuda. Mensagens de sucesso de acesso desaparecem após cerca de 3,5 segundos. Erros e orientações de confirmação de e-mail permanecem visíveis quando necessários.

[ProfilePage.tsx](../src/components/ProfilePage.tsx) separa **Entrar** e **Criar conta**, com confirmação de senha no cadastro, mensagens de erro e envio por formulário. [profile-auth.ts](../src/services/profile-auth.ts) verifica os campos e distingue uma sessão confirmada de um cadastro que ainda exige confirmação de e-mail. A configuração atual do servidor permite cadastro por e-mail com confirmação automática; o aplicativo também trata a configuração com confirmação por e-mail.

Entrar ou criar uma conta não limpa o IndexedDB e não recebe auditorias automaticamente. Sair usa `scope: local`: encerra o acesso neste aparelho, mantendo as sessões dos outros aparelhos e os dados/fila locais. Voltar à mesma conta permite retomar os envios. Veja [dados e recuperação](dados.md).

Em **Backup e recuperação**, o resumo de envio é compacto e aparece somente com conta conectada. Horário confirmado, pendências e o aviso de dados de outra conta continuam disponíveis; explicações e detalhes de falha ficam no ícone de ajuda da seção. **Backup em arquivo**, **Lixeira** e **Armazenamento** ficam recolhidos inicialmente. Expandir Armazenamento não pede permissão: somente **Proteger armazenamento** executa a solicitação existente ao navegador.

## Avatares

O catálogo [avatars.ts](../src/config/avatars.ts) é a referência única de identificadores, raças e caminhos. Os oito WebP fornecidos ficam em [public/biptag_avatares/avatars/](../public/biptag_avatares/avatars/) e entram no precache da PWA. Não são carregadas imagens externas informadas pelo usuário.

[profile-avatar.ts](../src/services/profile-avatar.ts) guarda a escolha no aparelho com uma chave por ID de conta. O envio usa `auth.updateUser` no campo de apresentação `avatar_id`, que não participa de autorização ou políticas RLS. A preferência fica pendente até o servidor confirmar; a tentativa é retomada ao reconectar, voltar ao app e na verificação periódica. Um retorno antigo não confirma uma escolha mais recente, e a escolha pendente não é sobrescrita por metadados antigos. A escolha de outra conta não é enviada na sessão atual.

Sem sessão válida ou avatar definido, o menu mostra o ícone genérico. Falhas de carregamento da imagem também têm essa alternativa. O recorte circular é feito por CSS, sem editar os arquivos originais.

O avatar escolhido também substitui as ilustrações de **Novas tags** e do **resumo da auditoria**, com composição circular responsiva em [ProfileIllustration.tsx](../src/components/ProfileIllustration.tsx). Sem escolha disponível ou se a imagem falhar, cada tela conserva sua ilustração original. A personalização não altera a ilustração de fazenda da página inicial nem a logo oficial. O recorte do avatar no menu é protegido dos estilos de texto da navegação, evitando cantos quadrados fora do anel.

## Anel de conexão

[connection-state.ts](../src/services/connection-state.ts) combina sessão, comunicação efetiva, operações e fila. [useProfile.ts](../src/hooks/useProfile.ts) verifica o usuário no Auth e consulta somente um ID pertencente à conta para confirmar acesso ao banco. Essa consulta não baixa conteúdo nem catálogo de auditorias, não aplica registros locais e não altera o recebimento manual. Há nova verificação ao abrir, reconectar, voltar ao aplicativo, a cada minuto e pela ação **Verificar conexão**.

| Cor | Significado |
| --- | --- |
| Verde `#49BC25` | Sessão válida, acesso confirmado e nenhuma pendência/erro conhecido |
| Azul `#3498F5` | Verificação, envio, recebimento ou atualização em andamento; pulsação suave somente durante atividade |
| Azul sem animação | Alterações aguardando envio ou confirmação, identificadas como **Sincronização pendente** |
| Amarelo `#F2AE30` | Sessão local válida sem internet ou com falha de conectividade |
| Vermelho `#EF4444` | Erro de comunicação/sincronização que não corresponde simplesmente à falta de internet; detalhes no perfil |
| Cinza `#9CA3AF` | Sem sessão válida, sessão encerrada/expirada ou rejeitada pelo servidor |

`navigator.onLine` sozinho nunca confirma conexão. Uma checagem bem-sucedida não apaga um erro de envio/recebimento: a operação correspondente precisa ser concluída. Respostas tardias de outra conta são ignoradas. O anel representa o estado conhecido pelo aplicativo; não garante disponibilidade contínua da rede entre verificações.

Os envios e recebimentos existentes são observados sem alterar validação das tags, lógica dos leitores, restauração como cópia ou isolamento dos backups por conta/aparelho. Não há alteração de schema nesta implementação.
