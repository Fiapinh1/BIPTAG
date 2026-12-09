# Identidade visual e recursos

## Paleta e estilos

| Cor | Uso de referência |
| --- | --- |
| `#122022` | Grafite do cabeçalho, navegação e texto |
| `#149900` | Verde principal |
| `#25CC00` | Destaques pequenos e indicação ativa |
| `#E8F5E5` | Verde suave de apoio |
| `#F5F7F6` | Fundo claro |
| `#FFFFFF` | Superfícies e contraste |

Os botões principais usam variações mais escuras do verde para contraste com texto branco. Âmbar e vermelho têm significado de atenção e erro e não devem ser substituídos pelo verde da marca.

Os tokens centrais estão em [brand.css](../src/styles/brand.css). A entrada dos estilos é [index.css](../src/styles/index.css): ela mantém a ordem que existia em `main.tsx`. A base compartilhada fica em [base.css](../src/styles/base.css), seguida pelos estilos de telas e estados.

Os módulos de tema e de telas ainda complementam regras da base. Não os remova apenas por terem seletores parecidos: a cascata determina qual regra está em vigor. Uma consolidação de CSS exige inspeção visual própria e fica separada da organização de arquivos.

## Logo oficial

Os originais foram preservados em [assets/brand/](../assets/brand/). A alternativa transparente também permanece como arquivo original de criação. Não redesenhe o símbolo nem substitua os arquivos aprovados por um ícone genérico.

Os recursos utilizados pelo app permanecem em `public/novas logos/` para conservar as URLs da instalação e do cache PWA:

| Arquivo | Referência no projeto |
| --- | --- |
| [favicon.ico](<../public/novas logos/favicon.ico>) | Favicon |
| [logo-32x32.png](<../public/novas logos/logo-32x32.png>) | Favicon PNG |
| [logo-180x180.png](<../public/novas logos/logo-180x180.png>) | Apple Touch Icon |
| [logo-192x192.png](<../public/novas logos/logo-192x192.png>) | Cabeçalho e recuperação |
| [logo-512x512.png](<../public/novas logos/logo-512x512.png>) | Compatibilidade das URLs anteriores e referências de estilo |
| [logo-launch-192.png](<../public/novas logos/logo-launch-192.png>) | Ícone PWA transparente 192 × 192 |
| [logo-launch-512.png](<../public/novas logos/logo-launch-512.png>) | Abertura e ícone PWA transparente 512 × 512 |

As referências são definidas em [index.html](../index.html), [vite.config.ts](../vite.config.ts), [WaveHeader.tsx](../src/components/WaveHeader.tsx) e na página de atualização. Não adicione arquivos de trabalho nesse diretório.

## Avatares do perfil

O menu principal tem três itens com a mesma largura: Início, Configurações e Perfil. O último usa o avatar escolhido, recortado por CSS, mantendo fundo grafite, indicador ativo e safe area. Os oito arquivos fornecidos estão em [public/biptag_avatares/avatars/](../public/biptag_avatares/avatars/), sem alteração de pixels. O catálogo fica em [avatars.ts](../src/config/avatars.ts); as cores do anel e seus significados estão em [Meu Perfil](perfil.md).

## Abertura do aplicativo

A abertura usa o recorte transparente da logo oficial em [logo-launch-512.png](<../public/novas logos/logo-launch-512.png>). O original aprovado permanece intacto. A alternativa transparente antiga em `assets/brand/` representa outra identidade e não deve substituir esta marca.

O recorte foi preparado com a ferramenta integrada `image_gen`, com [matriz preservada em assets/brand/](../assets/brand/logo-launch-transparent-original.png). As versões públicas foram exportadas em 192/512 px, preservando o canal alfa. A origem, os destinos e o prompt escolhido estão em [app-launch-logo.prompt.txt](../assets/prompts/app-launch-logo.prompt.txt).

O manifesto usa os PNGs 192/512 px com `purpose: any` e o fundo claro `#F5F7F6`. Não declare esses arquivos como `maskable`: eles não foram preparados com a área segura de um ícone adaptativo. Os ícones anteriores continuam disponíveis nas mesmas URLs para o cabeçalho, favicon, Apple e recuperação.

[index.html](../index.html) e [app-launch.css](../src/styles/app-launch.css) mostram a identidade antes do JavaScript: logo sem moldura, nome, sinal discreto e ondas em grafite/verde. [AppLaunch.tsx](../src/components/AppLaunch.tsx) libera a tela após o primeiro commit do React. Não existe duração mínima, espera por rede/sincronização ou bloqueio de interação. A saída dura 200 ms, e `prefers-reduced-motion` desliga o movimento.

A primeira tela do Android é gerada pelo navegador a partir do manifesto; ela não executa as animações HTML/CSS. Consulte a [documentação do Chrome sobre a abertura PWA](https://developer.chrome.com/docs/lighthouse/pwa/splash-screen). A transição animada pertence à página, depois dessa etapa nativa.

## Ilustrações

As cinco ilustrações WebP em [public/images/](../public/images/) são utilizadas por telas reais: início, resumo da fazenda, auditorias, revisão e cadastro inicial. Os textos de criação foram movidos para [assets/prompts/](../assets/prompts/) e não entram no build.

Para substituir uma ilustração, mantenha proporção e transparência esperadas pelo componente, confira o resultado mobile e atualize o cache em `vite.config.ts` se houver um caminho novo.

## Ícones e ondas

[Icons.tsx](../src/icons/Icons.tsx) contém os ícones compartilhados. Os SVGs aprovados dos leitores ficam em [public/icons/](../public/icons/); a apresentação React usa [HHR5000Icon.tsx](../src/components/HHR5000Icon.tsx) e [NfcReaderIcon.tsx](../src/components/NfcReaderIcon.tsx).

As ondas do cabeçalho são SVG inline em `WaveHeader.tsx`. Preserve `preserveAspectRatio="none"`, a largura responsiva, os estados acessíveis e a redução de movimento quando aplicável. Alterações visuais não devem modificar eventos, permissões ou transporte dos leitores.

O [design-preview](../src/design-preview/) continua disponível como demonstração visual, com seus próprios estilos e exemplos. As telas de produção e os testes funcionais são a referência para o comportamento real.
