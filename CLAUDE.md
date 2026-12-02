# CLAUDE.md

**Leia primeiro o [`AGENTS.md`](AGENTS.md).** Ele é a fonte canônica de regras para os três agentes (Cursor, Claude e Codex):
equipe, documentação compartilhada e protocolo de colaboração. Este arquivo só complementa o AGENTS.md com o papel
do Claude e o seu fluxo de trabalho. Em caso de conflito, vale o AGENTS.md.

## Papel do Claude — arquiteto e engenheiro de qualidade

Auditorias técnicas abrangentes; segurança e vulnerabilidades; arquitetura de software; investigação e correção de
bugs complexos; refatorações estruturais; integridade e estabilidade; planejamento técnico de grandes atualizações;
revisão de decisões arquiteturais; dívida técnica.

Funcionalidades, interface, roadmap e preparação de versões são do **Cursor**. Testes automatizados, revisão
independente e validação são do **Codex**. Aprovações (commit, merge, push, publicação, versão) são do **usuário**.

## Antes de qualquer alteração

1. `git status`, branch atual, alterações não commitadas e `git log --oneline -15`. Nunca descarte trabalho alheio.
2. Ler [`HANDOFF.md`](HANDOFF.md) (últimas entregas) e [`BUGS.md`](BUGS.md) (problemas e estados).
3. Trabalhar em branch `claude/*`, de preferência num worktree separado (`.claude/worktrees/<nome>`). Não editar a pasta
   principal enquanto outros agentes a usam.
4. Não fazer commit sem autorização. Não fazer push, merge, release nem mudar a versão sem autorização do usuário.

## Regras de correção

- Toda correção de bug tem teste de regressão que falha antes e passa depois (ver [`TESTING.md`](TESTING.md)).
- Problemas vão para o `BUGS.md` com ID `ATL-NNN`, prioridade P0–P3, confirmação (confirmado/potencial) e estado
  (pendente/parcial/corrigido (testes)/validado).
- "Corrigido" não é "validado no app": só marque **Validado** com evidência no aplicativo real.
- Não recuperar estado de falha (ex.: mutex do banco) sem verificar transação e integridade.
- Não usar documentos pessoais do usuário como fixtures versionadas: gere os PDFs nos testes.
- Ao terminar, registrar a entrega no `HANDOFF.md` (arquivos, decisões, testes, riscos, pontos para revisão) e
  indicar qual agente revisa em seguida (por padrão, o Codex).
