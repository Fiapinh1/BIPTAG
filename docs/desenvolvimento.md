# Desenvolvimento e manutenção

## Requisitos e instalação

O Vite registrado no lockfile exige Node.js `^20.19.0 || >=22.12.0`. A organização foi verificada com Node.js 22.13.1. Use uma versão compatível no computador e no ambiente de publicação.

```sh
npm ci
npm run dev
```

`npm ci` instala as versões do [package-lock.json](../package-lock.json). Ele não serve para atualizar dependências. Os intervalos `latest` existentes em [package.json](../package.json) foram preservados nesta organização; mudar versões exige uma revisão própria.

No Windows também é possível executar, na raiz:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap.ps1
```

O [script](../scripts/bootstrap.ps1) resolve a raiz por sua própria localização e retorna ao diretório original ao terminar.

## Ambiente

Copie [.env.example](../.env.example) para `.env` quando precisar configurar outro projeto. Não copie valores privados para a documentação. O código atual possui configuração pública de fallback, descrita em [dados e sincronização](dados.md).

O servidor local anuncia o endereço no terminal. HTTP local permite conferir a interface e a persistência. Leitores físicos no celular exigem ambiente seguro, APIs disponíveis e autorização do usuário; uma simulação no computador não comprova leitura no equipamento.

## Comandos

| Comando | Uso |
| --- | --- |
| `npm run dev` | Desenvolvimento com recarga |
| `npm run typecheck` | Verificar TypeScript sem gerar JavaScript de produção |
| `npm test` | Executar os testes automatizados |
| `npm run docs:check` | Verificar os destinos dos links Markdown locais |
| `npm run build` | Verificar tipagem, compilar e gerar o PWA |
| `npm run preview` | Servir `dist/` para conferir o build |
| `npm run check` | Executar documentação, tipagem, testes e build em sequência |

Não existe configuração de lint nesta revisão. `docs:check` verifica arquivos e pastas apontados por links locais; não valida sites externos nem âncoras de títulos.

## Onde colocar novos arquivos

- Componentes de interface: [src/components/](../src/components/).
- Regras e persistência: [src/services/](../src/services/).
- Tipos: [src/types/](../src/types/).
- Estilos: [src/styles/](../src/styles/), importados na ordem de [index.css](../src/styles/index.css).
- Testes: [tests/](../tests/), com nomes `*.test.ts`.
- Imagens utilizadas pelo app: [public/](../public/).
- Originais, referências e prompts: [assets/](../assets/README.md).
- Documentação atual: [docs/](README.md); documentos superados: [arquivo/](arquivo/README.md).

## Arquivos gerados

`dist/` é recriado pelo build. `node_modules/` contém as dependências. O cache incremental do TypeScript fica em `node_modules/.cache/biptag/`, conforme os dois arquivos `tsconfig`. Esses diretórios são ignorados pelo Git. Guarde resultados temporários de testes fora dos fontes ou nos diretórios ignorados, como `test-results/`.

Não coloque originais em `dist/`, pois serão perdidos no próximo build. Não coloque rascunhos em `public/`, pois o Vite os copia para a publicação.

## Antes de concluir uma alteração

Execute `npm run check`, revise `git diff` e faça os testes de navegador correspondentes ao que mudou. Preserve as migrações existentes, a sequência dos estilos e os arquivos de atualização PWA. Para remover um arquivo, procure referências no código, no HTML, no build e na documentação antes da exclusão.

As instruções específicas de publicação estão em [publicação](publicacao.md); o roteiro de campo está em [testes](testes.md).
