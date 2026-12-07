import { parseJsonWithLatex } from "@/lib/mathMarkdown";

const FENCE = "```";

/**
 * Lê o texto colado no importador atlas-ai-v1 (ATL-062).
 *
 * 1. Tenta o texto inteiro: um JSON válido é sempre aceito como está, mesmo que as strings
 *    contenham blocos de código Markdown (```python ... ```).
 * 2. Só se isso falhar, trata o texto como resposta de IA cercada (```json ... ```, com ou sem
 *    texto antes/depois): o JSON vai da primeira cerca até a ÚLTIMA, para que cercas dentro das
 *    strings não cortem o pacote no meio.
 *
 * Lança o erro da primeira tentativa quando nenhuma forma é JSON.
 */
export function parsePastedAtlasJson(text: string): { value: unknown; repaired: boolean } {
  const trimmed = text.trim();
  try {
    return parseJsonWithLatex(trimmed);
  } catch (error) {
    const open = trimmed.indexOf(FENCE);
    const close = trimmed.lastIndexOf(FENCE);
    if (open === -1 || close <= open) throw error;
    const inner = trimmed
      .slice(open + FENCE.length, close)
      .replace(/^[A-Za-z]*/, "")
      .trim();
    try {
      return parseJsonWithLatex(inner);
    } catch {
      throw error;
    }
  }
}
