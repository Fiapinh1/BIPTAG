# Documentação do BIPTAG

Revisada em 09/12/2026 a partir do código do repositório. A versão do pacote continua `0.3.0`; o banco local está na versão 9. Esses números representam coisas diferentes.

## Guias atuais

| Guia | Conteúdo |
| --- | --- |
| [Funcionalidades](funcionalidades.md) | Fluxos usados no campo e limites atuais |
| [Meu Perfil e avatares](perfil.md) | Conta, escolha de avatar, estados de conexão e comportamento offline |
| [Arquitetura](arquitetura.md) | Pastas, responsabilidades e fluxo dos dados |
| [Desenvolvimento](desenvolvimento.md) | Instalação, comandos e manutenção |
| [Dados, backups e recuperação](dados.md) | IndexedDB, fila, versões protegidas, conta, lixeira e configuração |
| [Testes](testes.md) | Verificações automáticas e roteiro mobile |
| [Publicação e atualização](publicacao.md) | GitHub, Vercel e PWA |
| [Identidade visual](identidade-visual.md) | Cores, logos, SVGs e estilos |
| [Organização realizada](organizacao.md) | Movimentações, remoções e critérios de manutenção |

## Referências do projeto

- [README principal](../README.md).
- [Histórico de alterações](../CHANGELOG.md).
- [Recursos de criação](../assets/README.md).
- [Arquivos SQL](../supabase/README.md).
- [Documentos históricos](arquivo/README.md): material preservado para consulta, com nomes de telas e instruções de versões anteriores.

Ao mudar uma funcionalidade, atualize o guia correspondente e execute `npm run docs:check`. Prefira apontar para o arquivo responsável em vez de duplicar trechos de código nos documentos.
