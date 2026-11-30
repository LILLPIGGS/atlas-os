# Formato Atlas AI v1

Contrato versionado entre Claude/ChatGPT e o Atlas.

## Identificação

```json
{
  "format": "atlas-ai-v1",
  "version": 1,
  "source": "claude",
  "generatedAt": "2026-11-30T12:00:00Z"
}
```

## Campos opcionais de carga

- `subjects[]` — disciplinas com `contents[]` aninhados
- `contents[]` — conteúdos avulsos
- `exercises[]` — questões (`kind`: `multiple_choice` | `discursive` | `calculation` | `true_false`)
- `flashcards[]` — aceitos e contados; persistência completa na Fase 2
- `tasks[]` — tarefas de planejamento
- `studyPlan` — plano sugerido

## Exemplo mínimo

```json
{
  "format": "atlas-ai-v1",
  "version": 1,
  "exercises": [
    {
      "title": "Derivada de x²",
      "stemMd": "Calcule $\\frac{d}{dx}(x^2)$.",
      "kind": "calculation",
      "answerMd": "$2x$",
      "solutionMd": "Regra da potência: $nx^{n-1}$.",
      "difficulty": 2
    }
  ]
}
```

## Fluxo no app

1. Central de IA → copiar prompt (+ instruções do formato)
2. Colar resposta JSON
3. Validar (Zod + prévia)
4. Confirmar importação

## Evolução

Mudanças incompatíveis exigem `atlas-ai-v2` e validador dedicado. Não reutilize `version: 1` com schema diferente.
