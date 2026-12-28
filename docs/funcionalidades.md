# Funcionalidades e uso em campo

Este guia descreve as telas atuais. Os documentos de versões anteriores estão no [arquivo histórico](arquivo/README.md).

## Início e navegação

O início oferece **Cadastrar novas tags** e **Auditorias**. Cada opção contém os respectivos cadastros salvos. A ajuda **Primeira vez?** e a engrenagem ficam no cabeçalho.

Dentro de uma auditoria, o menu inferior apresenta **Resumo**, **Auditar**, **Consultar** e **Revisão**. Consulta e revisão usam esse menu para retornar ao resumo. Configurações reúne leitores, conta, instalação/atualização e instruções de uso.

## Cadastro de novas tags, sem auditoria

1. Abra **Cadastrar novas tags**, informe ou escolha a fazenda e selecione **Sem planilha** ou **Com planilha**.
2. Escolha digitação manual, NFC do telefone ou bastão Bluetooth.
3. Confira a tag, informe o brinco e salve o vínculo.
4. Continue adicionando e, se precisar corrigir, toque em um dos **Últimos cadastros**. A lista completa continua disponível para consultar, excluir e exportar.

A tela de adição é dedicada ao lançamento; as abas e a lista completa ficam fora dela. Os três últimos vínculos adicionados aparecem abaixo do formulário, com acesso direto à correção de tag ou brinco. A ordem considera a data de criação; corrigir um vínculo antigo não o transforma em um novo cadastro. O rascunho da próxima tag é preservado ao corrigir outro vínculo. Uma tag nova recebida pelo leitor não deve substituir um vínculo em preenchimento.

A estrela no cabeçalho abre **Marcações de animais**, sem ocupar uma seção permanente na tela. É possível marcar um brinco com observação antes de cadastrar qualquer tag naquela fazenda, editar/remover a marcação e marcar novamente um animal já encontrado. Escolha a finalidade **Localizar animal** ou **Não colocar colar**. As marcações são as mesmas da auditoria: brinco e fazenda identificam a marcação, sem depender da SmartTag. Marcações antigas sem finalidade continuam como **Localizar animal**.

O aviso aparece junto ao campo assim que o número informado corresponde exatamente ao brinco marcado, **antes de salvar**, sem abrir um diálogo que interrompa a digitação de números maiores. Em **Localizar animal**, confirme **Animal encontrado** para concluir a procura ou **Manter aviso** para conservar a marcação; depois salve o vínculo normalmente. Essas ações não salvam a tag. A confirmação vale somente para a marcação/versão e a leitura atuais. O mesmo cuidado se aplica às correções de vínculos.

Em **Não colocar colar**, o aviso impede salvar qualquer novo vínculo com esse brinco, por digitação, NFC ou bastão, com ou sem planilha. **Informar outro brinco** limpa somente o animal, mantém a tag lida e volta ao campo para seguir com o próximo animal. **Limpar leitura atual** continua disponível para descartar o preenchimento sem cadastrar. A restrição permanece até alterar a finalidade ou remover a marcação na estrela; confirmar um encontro ou editar a observação não libera o colar. O serviço confere a restrição na mesma transação da gravação, inclusive nas correções e confirmações de animais fora da lista.

A lista de animais mostra **Não colocar colar** nos brincos restritos. Eles continuam sem tag e não são contados como cadastrados; marcar não exclui vínculos já salvos. Um vínculo anterior continua disponível para correção para outro brinco ou exclusão, pelas ações existentes. Uma correção rápida mantém o NFC preparado para a próxima tag, e a lista completa conserva seu comportamento de encerrar o leitor ao sair da adição. A leitura recebida não substitui uma tag em preenchimento.

O padrão manual permite definir prefixo e total de dígitos. O campo não corta o que foi digitado: se ultrapassar o padrão, mostra o excesso em vermelho e impede salvar um identificador inválido. Colar a tag completa também passa pela validação. O padrão manual não altera os formatos recebidos por NFC ou Bluetooth.

Cada fazenda permite um vínculo por tag e por animal. Esses cadastros ficam no aparelho e não criam uma auditoria nem ocorrências de conferência. A exportação apresenta os vínculos registrados; não faz o cadastro automaticamente no Nedap.

Na lista **Cadastros de tags**, o lápis ao lado da fazenda abre **Renomear fazenda**. O novo nome tem até 100 caracteres e não pode coincidir com outro cadastro, desconsiderando acentos, maiúsculas e espaços repetidos. **Salvar nome** mantém o identificador da fazenda, vínculos/histórico, lista/lotes, padrão manual e rascunho; **Cancelar** não grava alterações. Mudanças feitas em outra tela durante a edição exigem reabrir o formulário, evitando sobrescrita.

Os avisos de brincos são copiados para o novo nome com seus estados e observações. Os originais são preservados, pois também podem ser usados por auditorias com o nome anterior; as auditorias não são renomeadas. Avisos equivalentes já existentes no destino são reaproveitados; um aviso diferente para o mesmo brinco impede a alteração e pede outro nome, sem sobrescrever informações. Nome e cópias dos avisos são gravados na mesma transação. A mudança funciona offline, entra nos backups existentes e aparece nos nomes dos arquivos exportados.

### Cadastro com lista de animais

**Com planilha** aceita CSV ou Excel (`.xlsx`/`.xls`), usando como referência o [modelo de brincos fornecido](arquivo/Modelo%20Brinco%20Cadastro.csv). O brinco pode estar em `Animal number`, `Animal`, `Brinco`, `Número do brinco` ou `Número do animal`; o lote opcional em `Pen`, `Lote` ou `Grupo`. Brincos são identificadores numéricos de até 30 dígitos e preservam zeros iniciais. O lote mostrado pertence ao animal informado, sem inferir o lote dos próximos animais.

O formato é reconhecido pelo conteúdo, sem depender da extensão ou do tipo MIME fornecido pelo seletor do celular. Isso permite ler Excel com nome alterado e texto CSV com nome `.xlsx`, preservando acentos e identificadores. Textos UTF-8, Windows-1252 e UTF-16 com BOM são aceitos, incluindo colunas separadas por tabulação. O seletor mantém o arquivo até terminar a leitura e oferece alternativa com FileReader quando necessário. Arquivo inacessível recebe orientação para salvar uma cópia em Downloads/Arquivos; conteúdo ilegível e ausência/ambiguidade de colunas continuam sendo erros distintos. No WhatsApp/Excel do celular, salve uma cópia local completa e selecione-a; trocar somente o nome/extensão não converte o documento nem resolve um arquivo sem conteúdo acessível.

A prévia informa o total de animais e lotes. Linhas repetidas com o mesmo brinco/lote são unificadas com aviso. Brincos vazios, com letras/símbolos ou acima de 30 dígitos aparecem em **Ver linhas com erro**, com o número original da linha e o motivo. Se o mesmo brinco aparecer em lotes diferentes, todas as suas ocorrências são consideradas inválidas, sem escolher um lote automaticamente. Havendo animais válidos, a pessoa pode escolher **Ignorar erros e continuar** ou **Escolher outra planilha**. Nada é liberado para importação até a confirmação explícita; escolher outro arquivo exige uma nova revisão dos erros daquele arquivo. A confirmação mantém somente os brincos numéricos válidos e mostra a quantidade de linhas ignoradas. Se nenhum brinco for válido, não é possível continuar.

Arquivo ilegível ou cabeçalhos ausentes/ambíguos continuam impedindo a importação, pois não permitem identificar os animais com segurança. Tags preenchidas no arquivo são avisadas e **não criam vínculos**. A confirmação dos erros apenas aprova a prévia: a lista somente é salva quando o usuário inicia o cadastro ou confirma **Usar esta lista**. Linhas rejeitadas não são gravadas na fazenda nem incluídas nos backups.

**Baixar modelo**, junto à seleção do arquivo, gera `Modelo_Brincos_BIPTAG.xlsx`, inclusive offline. A aba **Animais** mantém os 11 cabeçalhos do modelo e três exemplos fictícios de brinco/lote, que devem ser substituídos pelos animais da fazenda; os demais campos ficam vazios. A aba **Como preencher** e o ícone de ajuda explicam o preenchimento. O atalho aparece tanto em **Com planilha** quanto ao importar uma lista em fazenda existente e não altera o arquivo selecionado ou os cadastros.

Fazendas existentes sem lista oferecem **Usar lista de animais**, preservando todos os vínculos já cadastrados. Uma lista já importada não é substituída por outra importação. O fluxo **Sem planilha** mantém suas regras atuais.

Ao salvar um brinco presente na lista, o cadastro segue normalmente. Um brinco fora da lista abre **Brinco não está na listagem**, mostrando brinco e SmartTag: **Cadastrar novo animal** confirma a inclusão; **Corrigir brinco** volta ao preenchimento sem perder a tag. A mesma confirmação vale ao corrigir um vínculo para um brinco novo. Nenhum vínculo é gravado antes da confirmação, e leituras recebidas durante o diálogo não substituem a leitura atual. Duplicidades e conflitos continuam bloqueados pelas regras existentes.

O progresso mostra os animais da listagem com tag sobre o total original, com os novos animais em contagem separada. Na aba **Cadastros**, **Todos** reúne a lista original e os novos vínculos; **Sem tag** mostra os animais esperados ainda não vinculados. É possível buscar por brinco, tag ou lote e selecionar um animal pendente para cadastrar sua tag. Ao corrigir ou excluir um vínculo, os totais são recalculados; um animal original sem vínculo volta a aparecer como pendente. Novos animais fora da listagem acompanham os vínculos atuais, evitando manter brincos digitados incorretamente após uma correção.

A lista original e seus lotes ficam em `RegistrationFarm.animalRoster`, no IndexedDB existente, e entram nos backups completos e protegidos do conjunto de cadastros. A restauração conserva a lista em uma cópia independente da fazenda. Nenhuma tabela remota ou migração do banco local é necessária; as auditorias permanecem separadas.

### Exportação dos vínculos

Na lista completa, **Exportar** permite baixar **Excel (.xlsx)** no formato atual ou **CSV (.csv)** no [modelo de importação fornecido](import-csv-template.csv). Antes de baixar o CSV, escolha **TAG1**, **TAG2** ou **TAG3**. O brinco ocupa `Animal number` e a SmartTag ocupa somente a coluna escolhida. As 11 colunas permanecem na ordem e com os nomes exatos do modelo, inclusive os espaços antes de `Tag 2` e `Tag 3`; todos os campos não utilizados ficam vazios. O CSV usa vírgulas, UTF-8 sem BOM e identificadores literais, sem conversão para números ou fórmulas. Ao abri-lo no Excel, importe as colunas de identificadores como texto para preservar zeros iniciais e tags longas.

Ambos os formatos incluem **todos os vínculos atuais da fazenda**, mesmo com uma busca ativa, em ordem de criação. Correções usam os valores atuais; o histórico de correções e os animais de exemplo do modelo não são exportados. O download funciona offline e não altera os cadastros, as auditorias ou os backups.

No cadastro com lista, os animais ainda sem tag não são incluídos na exportação de vínculos. Os formatos Excel/CSV existentes são preservados; lotes e demais metadados da lista não são acrescentados a esses arquivos nesta implementação.

## Criar auditoria com planilha

Informe a fazenda e selecione o `Tags.xlsx` exportado do Nedap. O preparo apresenta o resumo reconhecido, os avisos da planilha, o padrão das tags e o cadastro opcional de erros de SmartTags.

Confira o padrão e as linhas suspeitas antes de criar. Números suspeitos não são corrigidos por suposição. Uma busca ou observação de erro ainda não adicionada precisa ser concluída ou limpa antes de finalizar o preparo.

## Conferência

O técnico lê a SmartTag e informa o brinco que vê no animal. O sistema consulta a base e os avisos, classifica a situação e pede confirmação quando necessário. A classificação preserva a evidência física e não altera o Nedap.

Uma conferência correta retorna à próxima leitura após salvar, exceto quando há um aviso de animal procurado a reconhecer antes. Situações como tag desconhecida, vínculo diferente, conflito, tag guardada ou animal sem confirmação seguem os fluxos próprios de decisão e revisão.

Releituras e correções mantêm o histórico. Corrigir o brinco não deve apagar o registro anterior nem inventar uma nova leitura física de outra tag.

### Manual

Com um prefixo definido, informe os dígitos finais e confira a tag montada. Use **Leitura** para escolher outra forma quando não houver uma conferência pendente.

### Bastão Bluetooth

A conexão exige uma ação do usuário e um navegador compatível. No estado normal, a tela mostra o bastão conectado, a espera da próxima tag e o acesso às últimas conferências. Reconexão, desconexão, ajuda e diagnóstico continuam disponíveis nos controles do bastão.

Mensagens de comando, fragmentos incompletos e números compostos apenas de zeros não são tags válidas. Se o equipamento envia zeros também em seu aplicativo oficial, não há um identificador válido para o BIPTAG recuperar a partir desses bytes.

### NFC do telefone

O telefone lê conteúdo NDEF compatível entregue pelo navegador. O UID físico não é transformado em um número de SmartTag. Registros ambíguos, erros de leitura e indisponibilidade do navegador têm tratamento próprio.

Uma nova ativação exige toque do usuário. Sair da tela encerra a sessão correspondente. Os diagnósticos ficam recolhidos e podem ser copiados para investigação; não gravam conteúdo na tag.

## Erros de SmartTags

O nome anterior era “Problemas conhecidos”. É possível registrar os erros no preparo ou na auditoria já aberta.

Busque pelo **Animal** ou pela **Tag**, confira os dois identificadores e selecione o cadastro. Se o animal tiver vários colares, escolha a SmartTag correta. Tags sem animal vinculado mostram essa condição. O erro pertence à tag escolhida e gera um aviso quando ela é lida.

Esses registros podem ser editados e removidos. O relatório usa a identificação **ERRO DE SMARTTAG**, sem mudar os tipos internos dos dados já salvos.

## Consulta e animais procurados

Em **Consultar → Animal**, informe o brinco e toque na estrela. A observação é opcional, por exemplo “Avisar equipe para medicação”. É possível marcar um brinco mesmo sem tag na planilha.

A marcação pertence ao brinco e à fazenda, não ao colar. Ao conferir o brinco informado, o sistema avisa antes de concluir o lançamento. As opções são indicar **Animal encontrado e continuar**, continuar mantendo o aviso ou corrigir o brinco. A correção de uma leitura anterior também verifica essa marcação.

Uma tag vinculada ao animal na base não basta para afirmar que o animal procurado passou: o aviso usa o brinco informado. Erros da tag e marcação do animal podem coexistir. A estrela não cria ocorrências nem muda contagens ou vínculos.

A consulta mostra a última conferência confirmada vigente desse brinco na auditoria aberta, com data e horário. Leituras sem confirmação, conflitantes, não localizadas ou corrigidas para outro brinco não representam uma confirmação atual desse animal.

As marcações são usadas localmente e entram no backup do conjunto de cadastros e estrelas quando a conta está conectada. Recebê-las em outro aparelho exige escolher e restaurar um backup. A lista de animais procurados permite retomar a busca; é possível editar a observação, remover a marcação ou marcar como encontrado.

## Resumo, revisão e relatórios

**Tags lidas** conta identificadores distintos registrados fisicamente, incluindo tags fora da planilha. Releituras e correções da mesma tag não aumentam essa contagem. Marcar uma tag como não localizada não equivale a lê-la.

**Planilha** mede a cobertura dos identificadores importados. Assim, podem existir 600 tags lidas, uma base de 590 tags e 10 tags extras. Se ainda faltarem identificadores da base, as extras não encerram essas pendências.

É possível pausar, retomar e finalizar a auditoria. A finalização bloqueia novas leituras daquela auditoria, mantendo consulta, revisão e relatórios disponíveis. A revisão apresenta os resultados e as ações para avaliação humana. Excel e compartilhamento por WhatsApp não executam essas ações no Nedap.

## Offline, conta e atualização

**Meu Perfil** reúne entrar/criar conta, os oito avatares e o estado real conhecido da comunicação. O terceiro item da navegação principal usa o avatar escolhido. O anel diferencia conectado, sincronizando, offline, erro e desconectado; pendências não aparecem como conexão confirmada sem problemas. Veja [perfil e avatares](perfil.md).

Para consultar o backup e solicitar um envio, puxe para baixo no topo do conteúdo. Durante a conferência, use também **Opções → Fazer backup agora**, com ícone de nuvem. O aviso de estado/horário desaparece após aproximadamente 3,5 segundos, sem ocupar uma faixa ou recarregar a página. O backup automático continua funcionando em segundo plano.

Cada conferência confirmada é salva primeiro no aparelho. O backup roda em segundo plano com conta e conexão, com indicação de pendência e da última confirmação. **Configurações → Conta e backups** oferece backup imediato, escolha manual de versões para receber, arquivo completo restaurável e lixeira local. Restaurar adiciona uma cópia independente; entrar na mesma conta em outro aparelho não substitui o trabalho local.

Remover uma auditoria da lista usa **Mover para a lixeira**. A cópia local e os backups da conta são conservados. O arquivo JSON de backup inclui auditorias, cadastro inicial, estrelas e lixeira; o Excel continua sendo um relatório.

Após carregar os arquivos necessários do PWA, os fluxos locais podem funcionar sem internet. Os dados ficam no armazenamento daquela origem e navegador. Veja os limites por tipo de dado em [dados e sincronização](dados.md).

Instalação e atualização ficam em Configurações. A página `/atualizar.html` é uma recuperação separada que busca a versão publicada sem apagar o banco local. Veja [publicação e atualização](publicacao.md).
