# Verificação e testes

## Testes automatizados

```sh
npm run check
```

O comando executa links locais da documentação, TypeScript, Vitest e build/PWA. Os testes estão em [tests/](../tests/). Nesta revisão funcional havia **221 testes em 16 arquivos**; novos testes podem alterar essa quantidade.

| Grupo | O que verificar |
| --- | --- |
| Auditoria e importação | Classificação, histórico, reconciliação, extras e relatórios |
| NFC e Bluetooth | Identificadores, fragmentos, zeros, permissões e erros reais |
| Apresentação dos leitores | Estados, avisos e recuperação |
| Cadastro inicial | Padrões, duplicidade, correções, exclusão e exportação |
| Animais procurados | Brinco/fazenda, estado encontrado, confirmação vigente e atualização do banco |
| PWA | Instalação, atualização e proteção de formulários em uso |

Os testes de persistência usam IndexedDB em memória por meio de `fake-indexeddb`. Eles não devem consultar dados reais de uma conta. Para verificações de navegador, use um perfil temporário e bloqueie as chamadas remotas quando o objetivo for apenas interface ou dados locais.

## Interface mobile

Confira pelo menos larguras de 320, 360 e 390 px, uma tela baixa e uma tela maior. No aparelho, teste também teclado, safe area, instalação PWA e rolagem.

- O menu inferior precisa permanecer visível sem cobrir campos e botões.
- A confirmação do brinco e os botões de decisão não podem ser cortados; telas pequenas ou ajuda expandida podem rolar.
- A tela de adição de novas tags deve ser dedicada ao lançamento.
- No campo manual, excesso de dígitos permanece visível em vermelho; o salvamento inválido continua bloqueado.
- O cabeçalho, a logo oficial e as ilustrações devem abrir no primeiro acesso e após recarregar offline.
- Confirme as telas de configurações, nova auditoria, consulta, revisão e auditoria finalizada.
- A abertura deve aparecer antes do JavaScript, sem quadrado na logo, e desaparecer após o primeiro commit do React, sem atraso obrigatório. Confira 320 px, tela baixa, orientação horizontal e redução de movimento.
- Após o cache assumir o controle, recarregue offline e confira a logo transparente. Navegar entre telas ou voltar ao app não deve repetir a abertura. A tela nativa do Android também requer conferência em um PWA instalado, pois não é reproduzida pelo navegador desktop.

## Auditoria de referência

1. Importe uma planilha de teste, confira os avisos e confirme o padrão.
2. Leia e confirme uma tag correta; confira o retorno à próxima leitura.
3. Teste brinco diferente, tag desconhecida, tag sem animal e leitura não confirmada.
4. Faça uma releitura e uma correção; confirme o histórico e a ausência de contagem duplicada.
5. Inclua tags fora da planilha. O total lido deve incluí-las e o progresso da base deve continuar separado.
6. Pause, recarregue, retome e finalize. Depois de finalizar, confirme o bloqueio de novas leituras.
7. Exporte o Excel e confira identificação, contagens e decisões. Não envie mensagens de teste a terceiros.

## Erros de SmartTags e animais procurados

- Busque um erro por animal e por tag completa/dígitos finais. Mostre ambos antes de selecionar.
- Com vários colares no mesmo animal, exija selecionar a tag. Alterar a busca deve invalidar a escolha anterior.
- Marque um brinco na consulta, inclusive um sem tag na planilha. Recarregue e confira a estrela.
- Leia uma tag vinculada ao animal marcado, mas informe outro brinco: não deve avisar pelo animal da base.
- Informe o brinco marcado com outro colar: deve avisar antes de salvar.
- Teste corrigir o número, continuar mantendo o aviso, indicar encontrado e remover/recriar a marcação.
- Com erro de tag e estrela juntos, confira as duas informações e a ausência de ocorrências adicionais causadas pela estrela.
- Use o mesmo brinco em outra fazenda: não deve herdar a marcação.
- Confira a data/hora da confirmação vigente e a preservação das auditorias anteriores ao migrar o banco.

## Leitores físicos

Teste no ambiente HTTPS e em aparelhos compatíveis. NFC do telefone e bastão são canais diferentes; a leitura correta em um deles não comprova o outro.

No bastão, teste conexão, cancelamento, desconexão, reconexão, fragmentos, comando `+KEY=2` e uma transmissão só de zeros. Nenhum deles deve criar uma tag presumida. Uma nova leitura válida deve permitir continuar conforme o fluxo existente.

No NFC, teste autorização, ativação pelo toque, conteúdo NDEF válido, erro de leitura, reinício e saída da tela. Uma segunda leitura não pode substituir a tag ainda em conferência. O diagnóstico precisa preservar o conteúdo recebido, sem escrever na tag.

## Offline e atualização

Execute o build e abra-o com `npm run preview`. Aguarde a instalação do service worker, recarregue sob seu controle e só então simule a falta de rede. O modo `dev` não reproduz sozinho o cache de produção.

Salve, recarregue e consulte os dados offline. Verifique as imagens, os SVGs, as estrelas e os relatórios utilizados. Para atualização, mantenha um formulário em preenchimento: a versão nova não deve recarregar a tela durante a operação. Confira também `/atualizar.html`, preservando os dados locais.

Registre aparelho, navegador, versão carregada e se o leitor foi físico ou simulado. O build e os testes automatizados não comprovam a compatibilidade física com todo modelo de tag.
