# AGENTS.md — guia para agentes e contribuidores

Fonte **canônica e compartilhada** de instruções para os três agentes de desenvolvimento do Atlas
(**Cursor**, **Claude** e **Codex**) e para contribuidores humanos. Instruções específicas de um agente
(ex.: [`CLAUDE.md`](CLAUDE.md)) complementam este arquivo e nunca o contradizem.

## Equipe e responsabilidades

Os três agentes têm acesso ao mesmo projeto e trabalham de forma complementar, respeitando as alterações
e decisões técnicas uns dos outros. A divisão abaixo indica a responsabilidade principal de cada um,
mas não limita o que cada agente pode fazer: um agente pode colaborar em outra área quando necessário e autorizado.

| Papel | Responsabilidades principais |
|---|---|
| **Usuário** — fundador e responsável pelo projeto | Define prioridades; aprova planos de implementação; decide sobre funcionalidades; autoriza alterações relevantes; faz os testes manuais no app; aprova commits, merges, pushes e publicações; dá a aprovação final das versões |
| **Cursor** — desenvolvedor principal | Novas funcionalidades; implementação e manutenção do roadmap; interface, design e UX; integração de novos componentes; evolução geral do app; revisão da integração das alterações dos demais agentes; preparação de novas versões |
| **Claude** — arquiteto e engenheiro de qualidade | Auditorias técnicas; segurança e vulnerabilidades; arquitetura; investigação e correção de bugs complexos; refatorações estruturais; integridade e estabilidade; planejamento técnico de grandes atualizações; revisão de decisões arquiteturais; dívida técnica |
| **Codex** — engenheiro de testes e manutenção | Investigação e correção de bugs; testes automatizados e de regressão; revisão independente de código; validação das implementações do Cursor e do Claude; efeitos colaterais; desempenho; automação de testes e build; infraestrutura de testes |

## Documentação compartilhada

Consulte estes arquivos **antes de iniciar qualquer tarefa** e atualize-os ao entregar trabalho:

| Arquivo | Conteúdo |
|---|---|
| `AGENTS.md` | Regras gerais, equipe, protocolo de colaboração (este arquivo) |
| `CLAUDE.md` | Instruções específicas do Claude |
| `HANDOFF.md` | Passagem de trabalho entre agentes (entrada mais recente no topo) |
| `BUGS.md` | Catálogo de bugs `ATL-NNN`: prioridade P0–P3, evidência, confirmação, estado |
| `TESTING.md` | Comandos, política de fixtures, inventário de regressão, roteiros manuais e resultados |
| `ARCHITECTURE.md` | Arquitetura e decisões técnicas |
| `ROADMAP.md` | Planejamento das próximas versões e fases |
| `CHANGELOG.md` | Histórico de alterações publicadas (e trabalho integrado ainda não publicado) |
| `docs/` | Banco, build, formatos, atualizador |

Não crie documentos redundantes: amplie os existentes.

## Protocolo de colaboração

1. **Antes de modificar código:** rode `git status`, confira a branch atual, as alterações não commitadas e os
   commits recentes (`git log --oneline -15`), e leia `HANDOFF.md` e `BUGS.md`. Não presuma que o código continua
   igual ao de uma conversa anterior.
2. **Nunca sobrescreva, descarte ou reverta alterações de outro agente** sem autorização do usuário. Se encontrar
   mudanças desconhecidas, investigue a finalidade e pergunte.
3. **Pasta única (decisão do usuário, 2026-12-02):** todo o desenvolvimento acontece na **pasta principal física** do
   Atlas (`%USERPROFILE%\Desktop\atlas-os`), na branch **`main`**. Não use branches intermediárias de transferência,
   worktrees, bundles, patches nem cópias paralelas do projeto (inclusive cópias em nuvem do agente).
   - Um agente de cada vez edita a pasta. Antes de começar, rode `git status`: alterações não commitadas de outro agente
     são preservadas. Não edite os mesmos arquivos; pergunte ao usuário.
   - Claude e Codex fazem commits locais na `main` (com autorização). O **Cursor** revisa as alterações nessa mesma pasta
     e faz o push para o GitHub.
   - Push sempre explícito: `git push github main`. Nunca use `git push` sem argumentos: o upstream configurado da
     `main` local aponta para outra branch, em outro remoto.
   - As pastas `.claude/`, `.cursor/`, `.codex/` e `.worktrees/` continuam excluídas do Vitest (ATL-033) e nunca entram em commits.
4. **Commits separados e descritivos**, um por contribuição lógica, identificando o agente (mensagem e linha
   `Co-Authored-By` quando aplicável). Commits só com autorização do usuário.
5. **Sem push, release ou mudança de versão** sem autorização explícita do usuário. O push é feito pelo Cursor.
6. **Evidência antes de declarar resolvido:** todo bug corrigido tem teste de regressão que falha antes e passa depois.
   Diferencie sempre **testes automatizados** de **validação no aplicativo real**; só o usuário (ou um roteiro manual
   executado e registrado) eleva um bug para *Validado*. Compilar não significa estar estável.
7. **Revisão cruzada:** sempre que possível, a correção feita por um agente é revisada de forma independente por outro
   (padrão: Claude/Cursor implementam → Codex revisa e testa → Cursor revisa a integração → usuário valida e aprova).
8. **Dados do usuário:** preserve o banco e os arquivos do usuário. Testes nunca usam o banco real
   (`%APPDATA%/com.atlas.pls`) nem documentos pessoais: gere fixtures em código e rode o app com identificador isolado
   (ver `TESTING.md`). Não recupere estado de falha (ex.: mutex do banco) sem verificar transação e integridade.
9. **Privacidade:** não exponha credenciais, documentos privados ou informações pessoais em código, testes, logs,
   commits, documentação ou serviços externos. Credenciais encontradas são reportadas sem reproduzir o valor.
10. **Escopo:** não avance de fase nem implemente funcionalidades fora do que foi autorizado. Riscos de perda de dados ou
    mudanças estruturais de alto impacto exigem proposta e aprovação antes da execução.
11. **Ao terminar:** registre a entrega em `HANDOFF.md` (arquivos, decisões, testes, riscos, pontos para revisão) e
    atualize os estados em `BUGS.md`.

## Princípios

1. **Offline-first**: funcionalidades essenciais não dependem de rede/APIs pagas.
2. **Não apagar dados do usuário**: migrações devem ser aditivas; nunca resetar o DB em produção.
3. **Sem botões mortos**: o que não está pronto fica em “Em breve” ou oculto.
4. **pt-BR** na interface.
5. **Regras de negócio testáveis** em `src/domain/` com Vitest.
6. **Arquivos focados**: evite monólitos; separe feature / domain / commands.

## Como alterar o banco

1. Crie `src-tauri/src/migrations/00N_descricao.sql`.
2. Registre a aplicação em `db/migrate.rs`.
3. Atualize modelos Rust e TypeScript.
4. Documente em `docs/DATABASE.md`.

## Como adicionar um comando Tauri

1. Implemente em `src-tauri/src/commands/`.
2. Registre em `lib.rs` (`generate_handler!`).
3. Exponha em `src/services/api.ts` (Tauri + fallback browser quando fizer sentido).
4. Use `camelCase` no JSON (`serde(rename_all = "camelCase")`).

## Como adicionar uma tela

1. `src/features/<modulo>/...`
2. Rota em `src/App.tsx`
3. Item na `Sidebar` (ou “Em breve”)
4. Estados vazios / loading / erro

## Estilo de UI

- Tema escuro padrão; variáveis CSS em `src/styles/index.css`
- Tipografia: IBM Plex Sans + Source Serif 4
- Evitar poluição visual, cards desnecessários e gradientes genéricos
- Feedback via toast; confirmar exclusões destrutivas

## Testes obrigatórios ao mudar domínio

```bash
npm test
npm run lint
```

Ao mudar o host Rust: `cd src-tauri && cargo test --locked && cargo clippy --all-targets --locked`.
Detalhes, pré-requisitos (Node 22) e roteiros manuais em [`TESTING.md`](TESTING.md).

Antes de release desktop:

```bash
npm run build
npm run tauri build
```

## O que não fazer

- Commitar segredos / API keys
- Misturar lógica SQL na UI React
- Introduzir dependências pesadas sem necessidade
- Quebrar o formato `atlas-ai-v1` sem versionar (`atlas-ai-v2`)
- Tratar tempo de estudo como domínio real da matéria

## Widgets e i18n

- Catálogo: `src/features/dashboard/widgetCatalog.ts`
- Textos de UI: `src/i18n/pt-BR.ts` (padrão pt-BR)
- Layout persistido em `dashboard_items` (não apague dados acadêmicos ao remover widget)

## Flashcards

- Algoritmo SM-2 em `src/domain/sm2.ts` (espelhado no Rust)
- Nunca execute código arbitrário em widgets personalizados — só configuração JSON

## Atualizador

- Ver `docs/UPDATES.md`. Nunca commit keys em `.secrets/` ou `*.key`.

## Fases

- v0.4.0 Active Learning: dúvidas, navegação contínua, biblioteca, mapas, ferramentas, semestres/notas, branding oficial (`branding/atlas-mark/`).
- Não anuncie módulos futuros como prontos; use “Em breve”.
- Ícones do executável: regenerar a partir de `branding/atlas-mark/atlas-mark-source.png` (não redesenhar).

Respeite o `ROADMAP.md`. v0.3 entregou grade de widgets fluida, cores de domínio, caderno de erros e simulados básicos; próximos focos: caderno avançado, relatórios de simulado, biblioteca.
