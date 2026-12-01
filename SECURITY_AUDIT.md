# SECURITY_AUDIT.md — ATLAS 0.5.0.1 Security Patch

**Aplicativo:** ATLAS — Personal Learning System  
**Versão desta auditoria:** 0.5.0.1 — Security Patch  
**Data:** 2026-12-01  
**Escopo:** segurança local, credenciais, privacidade e integridade — **não** é a auditoria definitiva pré-lançamento.

> Este documento **não** declara o ATLAS “completamente seguro”.

---

## 1. Resumo

Patch intermediário focado em:

1. Remover chaves de API em texto puro do SQLite / exposição via IPC.
2. Armazenar credenciais no cofre do SO (Credential Manager / Keychain / Secret Service) com fallback AES-GCM por instalação.
3. Executar chamadas OpenAI/Anthropic no host Rust (chave fora do webview no desktop).
4. Endurecer leitura de biblioteca, restauração de backup, logs, CSP e `.gitignore`.
5. Documentar Gitleaks para auditoria independente do usuário.

**Nenhuma alteração foi enviada ao GitHub nesta atualização.**

---

## 2. Arquitetura de segurança analisada

| Camada | Tecnologia | Observação |
|--------|------------|------------|
| Desktop | Tauri 2 | IPC + plugins fs/dialog/updater |
| UI | React webview | Não deve receber chaves em claro |
| DB | SQLite local | Dados acadêmicos; sem secrets após migração |
| Credenciais | keyring + fallback `app_data/secure/` | Por instalação |
| IA externa | HTTPS fixo `api.openai.com` / `api.anthropic.com` | Sem base URL configurável |
| IATLAS | Recuperação local + motor local default | Sem web search |

---

## 3. Vulnerabilidades / riscos identificados

### Críticas
| ID | Achado | Estado |
|----|--------|--------|
| C1 | Chaves OpenAI/Anthropic gravadas em texto puro na tabela `settings` e retornadas por `get_setting` | **Corrigido** (cofre + bloqueio IPC) |
| C2 | `read_library_file` lia qualquer caminho local (leitura arbitrária) | **Corrigido** (somente `app_data/library`) |

### Altas
| ID | Achado | Estado |
|----|--------|--------|
| A1 | Chave transitava pelo webview via `fetch` + `Authorization` | **Mitigado** (proxy Rust no desktop; browser preview ainda inseguro) |
| A2 | Erros de API podiam ecoar corpos com tokens | **Mitigado** (redação + mensagens genéricas 401/429) |
| A3 | `mathjs` com CVEs de object attribute (GHSA-29qv / GHSA-jvff) | **Corrigido** (bump para 15.3.0) |
| A4 | `restore_backup` sem validação de cabeçalho SQLite | **Corrigido** |

### Médias
| ID | Achado | Estado |
|----|--------|--------|
| M1 | CSP `connect-src https:` amplo | **Mitigado** (allowlist de hosts) |
| M2 | Plugin `fs:default` amplo na capability | **Documentado** — endurecimento fino residual |
| M3 | Zod &lt; 4.6.6 (DoS em coleções enormes) | **Residual** — upgrade major quebraria schemas |
| M4 | Cancelamento AbortSignal não cancela request Rust | **Residual** |
| M5 | Backups `.db` físicos podem ainda conter settings antigas pré-migração se feitos antes do patch | **Informar usuário** |

### Baixas / informativas
| ID | Achado | Estado |
|----|--------|--------|
| B1 | KaTeX prototype pollution (via remark/rehype) | Residual (breaking upgrade) |
| B2 | Placeholders `sk-…` na UI | Cosmético |
| B3 | Modo browser `localStorage` para chaves | Inseguro por design (só preview) |
| I1 | Histórico Git não reescrito | Intencional; sem secrets reais encontrados em scans locais de strings `sk-` |

---

## 4. Arquivos criados / modificados (principais)

**Criados:** `src-tauri/src/security/*`, `src-tauri/src/commands/secrets_cmd.rs`, `src/lib/appVersion.ts`, `SECURITY_AUDIT.md`

**Modificados:** settings/backup/ai/phase40/lib/Cargo.toml, credentials/orchestrator/providers, DiagnosticsPanel, WhatsNew, Sidebar, `.gitignore`, `package.json` (mathjs), CHANGELOG/README/ROADMAP

---

## 5. Correções implementadas

- `set_ai_api_key` / `clear_ai_api_key` / `ai_api_key_status`
- Migração automática plaintext `settings` → cofre na abertura
- `get_setting`/`set_setting` recusam chaves secretas
- `openai_chat_stream` / `anthropic_chat_stream` no Rust (URLs fixas)
- Redação em `log_ai_error` e erros HTTP
- Biblioteca: path confinement + limite 100 MiB
- Backup restore: magic SQLite + extensão + tamanho + rename
- Export JSON já excluía api_key/secret/token (mantido)
- Import atlas-ai-v1: limite de tamanho + bloqueio de campos settings/secrets
- CSP connect-src restringido
- `.gitignore` ampliado (`.env*`, `secure/`, backups locais)

---

## 6. Dependências alteradas

| Pacote | Mudança |
|--------|---------|
| `mathjs` | ^14 → **15.3.0** (segurança) |
| `keyring`, `aes-gcm`, `rand`, `reqwest`, `futures-util` | Novas (Rust) |
| `katex` / `zod` | **Não** forçados (breaking) |

---

## 7. Testes / verificações locais

| Verificação | Resultado |
|-------------|-----------|
| `cargo check` | OK |
| `npm run lint` (`tsc`) | OK |
| `npm test` | OK (53) |
| Chamadas pagas API | **Não realizadas** |
| Push GitHub | **Não realizado** |

---

## 8. Limitações da auditoria

- Sem pentest, sem análise binária do instalador, sem fuzzing.
- Gitleaks deve ser executado pelo usuário (comandos abaixo).
- Ambiente cloud Linux ≠ Windows Credential Manager real do usuário.
- Capabilities FS/Dialog ainda permissivas em relação ao ideal de menor privilégio.
- Não houve reescrita de histórico Git.

---

## 9. Pendências IATLAS (fora do escopo de segurança)

Documentadas para versões futuras (UX/qualidade Alpha), **não** tratadas em 0.5.0.1:

- Cumprimentos simples / naturalidade
- Tom robotizado; IDs internos visíveis
- Identificação incompleta de disciplinas/unidades/conteúdos em estudo
- Resumos de anotações limitados

---

## 10. Gitleaks — auditoria independente (usuário)

### Instalar (Windows PowerShell)

```powershell
winget install --id Gitleaks.Gitleaks --exact
gitleaks version
```

### Onde executar

Terminal na pasta do clone local do ATLAS (ex.: `C:\Users\...\Desktop\atlas-os`).

### Diretório de trabalho atual

```powershell
gitleaks dir . --redact=100 --report-format json --report-path "$env:TEMP\atlas-secrets.json"
```

### Histórico Git local

```powershell
gitleaks git . --redact=100 --report-format json --report-path "$env:TEMP\atlas-git-secrets.json"
```

### Como interpretar

- `Findings: 0` → nenhuma credencial óbvia detectada pelos padrões.
- Achados → abra o JSON em `$env:TEMP`, localize `RuleID`/`File` **sem** copiar valores para chats.
- Se uma chave real aparecer: **revoque** no painel OpenAI/Anthropic, gere outra, remova do disco, **não** commit.
- Gitleaks **não** substitui auditoria completa (limitado em binários, DBs, zips).

Não envie os relatórios a serviços externos. Não apague arquivos automaticamente só com base no Gitleaks.

---

## 11. Recomendações futuras

1. Restringir scopes do plugin `fs` a `app_data`.
2. Cancelamento cooperativo das streams Rust.
3. Avaliar Stronghold/hardware-backed keys.
4. Auditoria pré-lançamento (SAST/DAST + revisão de capabilities).
5. Plano de rotação se backups antigos `.db` tiverem sido compartilhados.

---

## 12. Confirmação de publicação

**Confirmado:** esta atualização 0.5.0.1 permanece **apenas local**. Sem `git push`, sem release GitHub, sem instaladores publicados neste ciclo.
