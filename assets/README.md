# Materiais de criação

Esta pasta guarda arquivos originais e referências. Ela não é copiada para o build público do Vite.

| Pasta | Conteúdo |
| --- | --- |
| [brand/](brand/) | Logo oficial original, alternativa anterior e matriz transparente da abertura |
| [prompts/](prompts/) | Textos de criação das ilustrações e do recorte da logo de abertura |
| [avatars/](avatars/) | Instruções originais do pacote de oito avatares fornecido pelo usuário |

Os originais são [logo-original.png](brand/logo-original.png) e [biptag-logo-transparent-original.png](brand/biptag-logo-transparent-original.png). A organização moveu esses arquivos sem editar seus pixels.

As imagens utilizadas pelo aplicativo ficam em [public/images/](../public/images/) e os ícones publicados em [public/novas logos/](<../public/novas logos/>). Os SVGs dos leitores ficam em [public/icons/](../public/icons/).

Os oito avatares WebP originais ficam em [public/biptag_avatares/avatars/](../public/biptag_avatares/avatars/), referenciados pelo [catálogo central](../src/config/avatars.ts). O arquivo de instruções do pacote foi movido para [avatars/LEIA-ME-original.txt](avatars/LEIA-ME-original.txt), sem publicar material de trabalho no app.

Os tamanhos PNG sem uso no aplicativo foram removidos. Uma futura exportação para outra plataforma deve ser preparada a partir do original adequado e mantida fora de `public/` até existir uma referência de uso real. A alternativa transparente preservada não muda a logo exibida atualmente no BIPTAG.

Veja o [guia da identidade visual](../docs/identidade-visual.md).
