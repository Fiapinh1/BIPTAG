# Publicação e atualização PWA

## Build e revisão

Na raiz:

```sh
npm ci
npm run check
npm run preview
```

O build produz `dist/`, os arquivos de aplicação, `manifest.webmanifest`, `sw.js` e `version.json`. `dist/` é gerado e não deve ser enviado ao Git como fonte.

Revise os arquivos alterados antes do commit. Não inclua `.env`, dados de usuários, relatórios de fazendas, `node_modules/` ou caches.

## GitHub e Vercel

O repositório é [Fiapinh1/BIPTAG](https://github.com/Fiapinh1/BIPTAG) e a versão publicada é [biptag.vercel.app](https://biptag.vercel.app). A integração existente publica alterações enviadas à branch `main`. Confirme o resultado do deployment antes de declarar a versão disponível.

Configuração esperada: raiz do repositório, build `npm run build` e saída `dist`. As regras existentes estão em [vercel.json](../vercel.json). As variáveis de ambiente seguem o [guia de dados](dados.md).

Depois da publicação, abra um navegador/perfil de teste e confirme a versão carregada, a tela inicial, as imagens e um fluxo com dados fictícios. Faça um teste offline após o service worker assumir o controle. Não use auditorias reais para um teste destrutivo.

## Atualizações do aplicativo

[vite.config.ts](../vite.config.ts) gera o identificador de build, o manifesto e o cache PWA. [app-updates.ts](../src/services/app-updates.ts) coordena a atualização para preservar as telas em uso. Esse identificador de build é diferente da versão `0.3.0` do pacote e da versão 9 do IndexedDB.

Os arquivos abaixo trabalham juntos e precisam manter seus endereços:

| Arquivo | Responsabilidade |
| --- | --- |
| [public/atualizar.html](../public/atualizar.html) | Página independente de recuperação |
| [public/update-app.js](../public/update-app.js) | Buscar e abrir a versão publicada |
| [public/update-recovery-worker.js](../public/update-recovery-worker.js) | Recuperar a navegação interceptada por worker anterior |
| [vercel.json](../vercel.json) | Regras de cache dos documentos e arquivos de atualização |

`/atualizar.html` precisa de internet para buscar uma versão nova. A recuperação não é uma função de limpar dados. Não oriente o usuário a apagar o armazenamento do site para atualizar o app.

Os endereços dos ícones em `public/novas logos/` foram preservados para evitar mudança desnecessária nas referências do aplicativo e da instalação PWA.

O manifesto agora aponta para as variantes transparentes `logo-launch-192.png` e `logo-launch-512.png`, também incluídas no cache offline. O Android pode manter o ícone de abertura de uma instalação anterior por algum tempo: a atualização desse ícone depende do navegador/WebAPK. Confira primeiro a versão carregada e feche/reabra o aplicativo; não apague os dados do site para trocar a imagem. A animação da página e a abertura nativa são etapas distintas, descritas no [guia visual](identidade-visual.md).

## Banco remoto

Publicar o frontend não executa as migrações SQL. A organização das pastas também não aplica schema ou reparo. Consulte [supabase/README.md](../supabase/README.md) antes de uma tarefa específica de banco.

## Se uma verificação falhar

Não publique com import quebrado, imagem ausente, falha de migração local ou regressão de leitor. Para investigar, use os diagnósticos do app e o roteiro de [testes](testes.md). Reverter um commit de frontend não desfaz automaticamente uma migração de dados; analise a compatibilidade antes de orientar uma reversão.
