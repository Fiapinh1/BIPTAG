# Arquitetura e estrutura

O BIPTAG é um aplicativo React + TypeScript compilado pelo Vite. A persistência usada no campo é o IndexedDB, acessado pelo Dexie. A camada opcional de conta e sincronização usa Supabase. Não há um servidor próprio neste repositório.

```text
BIPTAG-Web/
├── assets/                   originais e referências, fora do build público
│   ├── brand/                logos originais preservadas
│   └── prompts/              textos de criação das ilustrações
├── docs/                     documentação atual
│   └── arquivo/              documentos anteriores identificados como históricos
├── public/                   arquivos servidos diretamente
│   ├── icons/                SVGs personalizados dos leitores
│   ├── images/               ilustrações WebP em uso
│   └── novas logos/          ícones publicados; URLs preservadas por compatibilidade
├── scripts/                  instalação e verificação da documentação
├── src/
│   ├── App.tsx               composição das telas e navegação por estado
│   ├── components/           componentes React
│   ├── db/                   schema e migrações locais do Dexie
│   ├── design-preview/       demonstração visual acessível em /design-preview
│   ├── hooks/                ciclo de conexão dos leitores
│   ├── icons/                ícones React compartilhados
│   ├── presentation/         apresentação dos estados e erros dos leitores
│   ├── services/             leitura, validação, auditoria, relatórios e persistência
│   ├── styles/               estilos gerais e por tela
│   ├── types/                domínio e declarações das APIs do navegador
│   └── utils/                utilitários compartilhados
├── supabase/                 schema, reparo e migrações remotas existentes
│   └── migrations/           ordem cronológica preservada
└── tests/                    testes Vitest
```

## Pontos de entrada

[index.html](../index.html) carrega [main.tsx](../src/main.tsx), que inicia a instalação PWA, o mecanismo de atualização e os estilos. A página normal usa [App.tsx](../src/App.tsx). O caminho `/design-preview` usa [DesignPreview.tsx](../src/design-preview/DesignPreview.tsx), com exemplos próprios; ele não é uma auditoria real.

A navegação principal é controlada por estado em `App.tsx`, não por uma biblioteca de rotas. Consultar, revisar e cadastrar não devem iniciar leitores automaticamente. A conferência mantém guardas para não substituir uma leitura ainda em preenchimento.

## Responsabilidades

| Área | Arquivos principais |
| --- | --- |
| Transporte Bluetooth | [hhr5000.ts](../src/services/hhr5000.ts), [useHHR5000.ts](../src/hooks/useHHR5000.ts) |
| Leitura NFC e diagnóstico | [nfc.ts](../src/services/nfc.ts), [nfc-diagnostics.ts](../src/services/nfc-diagnostics.ts) |
| Mensagens dos leitores | [presentation/](../src/presentation/), [reader-access.ts](../src/services/reader-access.ts) |
| Conferência e histórico | [audit-engine.ts](../src/services/audit-engine.ts), [reconciliation.ts](../src/services/reconciliation.ts) |
| Progresso | [audit-progress.ts](../src/services/audit-progress.ts) |
| Importação e relatórios | [excel.ts](../src/services/excel.ts) |
| Cadastro sem auditoria | [tag-registration.ts](../src/services/tag-registration.ts), [registration-pattern.ts](../src/services/registration-pattern.ts) |
| Erros de SmartTags | [known-issues.ts](../src/services/known-issues.ts), [KnownIssueTagPicker.tsx](../src/components/KnownIssueTagPicker.tsx) |
| Animais procurados | [animal-watches.ts](../src/services/animal-watches.ts), [AnimalWatchLookup.tsx](../src/components/AnimalWatchLookup.tsx) |
| Procura e últimos vínculos no cadastro inicial | [RegistrationAnimalWatches.tsx](../src/components/RegistrationAnimalWatches.tsx), [TagRegistration.tsx](../src/components/TagRegistration.tsx) |
| Armazenamento local | [db.ts](../src/db/db.ts), [tipos de domínio](../src/types/domain.ts) |
| Conta e backup | [supabase.ts](../src/services/supabase.ts), [cloud-sync.ts](../src/services/cloud-sync.ts), [backup-controller.ts](../src/services/backup-controller.ts), [backup-queue.ts](../src/services/backup-queue.ts) |
| Perfil, autenticação e conexão | [ProfilePage.tsx](../src/components/ProfilePage.tsx), [useProfile.ts](../src/hooks/useProfile.ts), [profile-auth.ts](../src/services/profile-auth.ts), [connection-state.ts](../src/services/connection-state.ts) |
| Avatares por conta | [avatars.ts](../src/config/avatars.ts), [profile-avatar.ts](../src/services/profile-avatar.ts), [ProfileAvatar.tsx](../src/components/ProfileAvatar.tsx) |
| Recuperação e arquivo completo | [backup-data.ts](../src/services/backup-data.ts), [backup-file.ts](../src/services/backup-file.ts), [BackupSettings.tsx](../src/components/BackupSettings.tsx) |
| Instalação e atualização | [app-install.ts](../src/services/app-install.ts), [app-updates.ts](../src/services/app-updates.ts) |

## Caminho de uma conferência

```mermaid
flowchart TD
  A[Manual, NFC ou Bluetooth] --> B[Interpretar e validar identificador]
  B --> C[Consultar base e alertas da tag]
  C --> D[Informar brinco físico]
  D --> E{Animal procurado?}
  E -->|Sim| F[Avisar e aguardar escolha]
  E -->|Não| G[Classificar conferência]
  F --> G
  G --> H[Confirmar quando necessário]
  H --> I[Salvar evidência no IndexedDB]
  I --> J[Atualizar interpretação e progresso]
  J --> K[Preparar próxima leitura]
  I --> L[Fila persistente e backup versionado em segundo plano]
  L --> M[Confirmar a versão recebida no servidor]
```

Os dados originais importados, as evidências de campo e o estado efetivo têm responsabilidades diferentes. Mudanças na apresentação não devem alterar a classificação, o histórico ou os formatos recebidos pelos leitores. Veja [dados](dados.md) e [testes](testes.md).
