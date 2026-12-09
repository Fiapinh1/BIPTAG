# Organização realizada em 30/11/2026

Este documento registra a organização de arquivos realizada em 30/11/2026, que preservou o funcionamento existente naquela etapa. As mudanças funcionais posteriores, incluindo os backups protegidos de 09/12/2026, estão no [histórico](../CHANGELOG.md) e no [guia de dados e recuperação](dados.md).

## Movimentações

| Antes | Local atual | Motivo |
| --- | --- | --- |
| Guias `.md` espalhados na raiz | [docs/](README.md) e [arquivo histórico](arquivo/README.md) | Separar instruções atuais de versões anteriores |
| `bootstrap.ps1` na raiz | [scripts/bootstrap.ps1](../scripts/bootstrap.ps1) | Reunir automações e resolver a raiz corretamente |
| `src/styles.css` | [src/styles/base.css](../src/styles/base.css) | Reunir estilos no mesmo diretório |
| 27 imports CSS em `main.tsx` | [src/styles/index.css](../src/styles/index.css) | Explicitar a ordem existente em um único ponto |
| Originais de logos em `public/` e `transparent-logo/` | [assets/brand/](../assets/brand/) | Preservar fontes fora da publicação |
| Prompts ao lado das imagens públicas | [assets/prompts/](../assets/prompts/) | Manter referências de criação fora do app |
| Cache TypeScript na raiz | `node_modules/.cache/biptag/` | Manter artefatos gerados em área ignorada |

## Remoções

Foram removidos **22 PNGs de exportação sem referências no aplicativo**: 18 tamanhos da logo com fundo branco e quatro tamanhos da alternativa transparente. Os dois originais foram preservados; os cinco arquivos de ícone usados pelo app permanecem publicados. As ilustrações em uso e os SVGs personalizados foram mantidos.

O arquivo `src/utils/generateId.ts` não tinha imports. Foi removido, mantendo [src/utils/id.ts](../src/utils/id.ts), que é o gerador utilizado pelo banco.

O conteúdo de `public/` passou de 40 arquivos e 2.376.028 bytes para 15 arquivos e 532.070 bytes, uma redução de aproximadamente 78% nesse diretório. Os originais e prompts preservados agora ficam fora da publicação.

O diretório vazio `transparent-logo/` e os caches antigos `*.tsbuildinfo` da raiz também foram retirados. Dependências e a pasta de build não foram tratadas como lixo: continuam geradas pelos comandos documentados e ignoradas pelo Git.

## Compatibilidade preservada

As URLs públicas das logos, imagens, SVGs e atualização PWA foram conservadas. O caminho `/design-preview` continua existindo porque é utilizado pelo ponto de entrada do projeto. Os nomes e a ordem das migrações SQL não foram alterados.

O arquivo base de CSS foi movido sem mudar suas regras, e os 27 imports mantêm a mesma sequência. A reorganização não introduz uma nova identidade visual nem uma nova estrutura de dados.

## Manutenção daqui para frente

Consulte [arquitetura](arquitetura.md) para decidir onde colocar um arquivo e [desenvolvimento](desenvolvimento.md) para os comandos. Antes de remover um recurso, procure referências no HTML, CSS, componentes, configuração PWA e documentação. Mantenha originais únicos em `assets/` e publique apenas os recursos necessários.

Use `npm run check` antes de concluir uma alteração. O verificador de documentação sinaliza links locais quebrados; os testes e o build cobrem outras classes de regressão. Para comportamento no aparelho, siga [testes](testes.md).
