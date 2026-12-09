# BIPTAG Web

Aplicativo PWA para cadastrar SmartTags e conferir os vínculos dos animais em campo. Funciona com digitação manual, NFC do telefone e bastão Bluetooth HHR5000SN, conforme os recursos do aparelho.

Aplicativo publicado: [biptag.vercel.app](https://biptag.vercel.app). Código: [Fiapinh1/BIPTAG](https://github.com/Fiapinh1/BIPTAG).

## Começar a desenvolver

Use Node.js compatível com o Vite instalado: `^20.19.0 || >=22.12.0`. Esta revisão foi verificada com Node.js 22.13.1.

Na raiz do projeto:

```sh
npm ci
npm run dev
```

No Windows, [scripts/bootstrap.ps1](scripts/bootstrap.ps1) instala as dependências a partir de qualquer diretório. A instalação respeita [package-lock.json](package-lock.json); não atualize dependências durante uma simples organização de arquivos.

Para configurar outro ambiente, copie [.env.example](.env.example) para `.env` e ajuste as variáveis públicas. O cliente atual também possui configuração pública de fallback; não considere a ausência de `.env` como garantia de isolamento. Veja [configuração e dados](docs/dados.md).

## Verificações

```sh
npm run check
```

Esse comando valida os links da documentação, a tipagem, os testes e o build. Também estão disponíveis:

| Comando | Finalidade |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run docs:check` | Links locais da documentação |
| `npm run typecheck` | Tipagem TypeScript |
| `npm test` | Testes Vitest |
| `npm run build` | Build e service worker em `dist/` |
| `npm run preview` | Conferir o build local |

Não há um comando de lint configurado nesta revisão. O build não substitui o teste com leitores físicos.

## Onde encontrar cada coisa

| Pasta | Conteúdo |
| --- | --- |
| [src/](src/) | Aplicativo React, serviços, tipos e banco local |
| [src/styles/](src/styles/) | Estilos; a ordem é definida em `index.css` |
| [public/](public/) | Recursos publicados no app e recuperação de atualização |
| [assets/](assets/README.md) | Originais das logos e referências de criação |
| [tests/](tests/) | Testes automatizados |
| [scripts/](scripts/) | Instalação e manutenção do projeto |
| [supabase/](supabase/README.md) | SQL e histórico das migrações remotas |
| [docs/](docs/README.md) | Documentação atual e arquivo histórico |

`node_modules/`, `dist/`, caches e configurações privadas são locais e não devem ser versionados. Não use essas pastas para guardar materiais originais.

## Funcionalidades atuais

- Cadastro de novas tags sem planilha, com padrão manual por fazenda e exportação Excel.
- Auditorias com importação do `Tags.xlsx`, conferência, pausa, retomada e finalização.
- Consulta por brinco ou tag, revisão e relatórios.
- Erros de SmartTags cadastrados por busca de animal ou tag, com confirmação de ambos.
- Animais procurados marcados pelo brinco e pela fazenda, com aviso durante a conferência.
- Armazenamento offline, backups versionados por aparelho e recuperação manual em cópias independentes.
- Lixeira local e arquivo completo restaurável com auditorias, cadastro inicial e estrelas.

Cadastros iniciais e marcações são usados localmente e também entram nos backups quando a conta está conectada. Entrar na mesma conta em outro aparelho não aplica dados automaticamente. O app não altera cadastros no Nedap. Veja [proteção e recuperação](docs/dados.md).

Consulte o [guia de funcionalidades](docs/funcionalidades.md), a [arquitetura](docs/arquitetura.md), o [roteiro de testes](docs/testes.md) e o [guia de publicação](docs/publicacao.md). As alterações estão no [CHANGELOG](CHANGELOG.md).
