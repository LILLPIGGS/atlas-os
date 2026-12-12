# Atalhos de teclado do Atlas

| Atalho | Onde | O que faz |
|---|---|---|
| **Ctrl+Shift+M** (⌘⇧M no macOS) | Qualquer tela, inclusive com o cursor num campo ou no editor | Abre o Mini Atlas; com ele visível, oculta; oculto, mostra de novo. Nada do que estava aberto se perde (0.5.5) |
| **Ctrl+K** (⌘K) | Qualquer tela | Foca a busca global do topo |
| **Ctrl+Z** / **Ctrl+Shift+Z** | Editor de anotações; Mapas mentais | Desfazer / refazer |
| Atalhos do editor (Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+7/8, Ctrl+Shift+B…) | Editor de anotações | Formatação, listas e citação (padrões do TipTap) |
| Duplo clique na barra de título | Mini Atlas | Maximiza / restaura |

**Conflitos verificados (2026-12-12):** nenhum outro atalho do Atlas ou do editor (TipTap, extensões e
`VisualEditor`) usa Ctrl+Shift+M. O Atlas registra o atalho na fase de captura, para que funcione mesmo com o foco
no editor. Ele não é repassado ao WebView2 (que não usa Ctrl+Shift+M).
