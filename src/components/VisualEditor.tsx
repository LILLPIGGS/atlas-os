import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import Mathematics from "@tiptap/extension-mathematics";
import Highlight from "@tiptap/extension-highlight";
import {
  Bold,
  Heading2,
  Heading3,
  HelpCircle,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Sigma,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { mdToEditorHtml } from "@/lib/mdBridge";
import { FormulaModal } from "@/components/FormulaModal";
import { DoubtMark } from "@/components/editor/DoubtMark";

export function VisualEditor({
  value,
  onChange,
  placeholder = "Clique para escrever…",
  className,
  onAddDoubt,
  hideDoubtMarks = false,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
  /** Quando o usuário pede "Adicionar dúvida" sobre a seleção. */
  onAddDoubt?: (selectedText: string, applyMark: (doubtId: string) => void) => void;
  hideDoubtMarks?: boolean;
}) {
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [bubble, setBubble] = useState<{ top: number; left: number; text: string } | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder }),
      Image,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Mathematics,
      Highlight.configure({ multicolor: false }),
      DoubtMark,
    ],
    content: mdToEditorHtml(value),
    editorProps: {
      attributes: {
        class: cn(
          "prose-atlas min-h-[220px] max-w-none px-3 py-2 focus:outline-none",
          hideDoubtMarks && "atlas-hide-doubts",
        ),
      },
      handleDOMEvents: {
        contextmenu: (view, event) => {
          const sel = view.state.selection;
          const text = view.state.doc.textBetween(sel.from, sel.to, " ").trim();
          if (!text || !onAddDoubt) return false;
          event.preventDefault();
          const choice = window.confirm(
            `Trecho selecionado:\n\n"${text.slice(0, 160)}${text.length > 160 ? "…" : ""}"\n\nOK = Adicionar dúvida\nCancelar = Copiar`,
          );
          if (choice) {
            onAddDoubt(text, (doubtId) => {
              editor?.chain().focus().setDoubtMark({ doubtId }).run();
            });
          } else {
            void navigator.clipboard.writeText(text);
          }
          return true;
        },
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty || !onAddDoubt) {
        setBubble(null);
        return;
      }
      const text = ed.state.doc.textBetween(from, to, " ").trim();
      if (!text) {
        setBubble(null);
        return;
      }
      const start = ed.view.coordsAtPos(from);
      const end = ed.view.coordsAtPos(to);
      const parent = ed.view.dom.getBoundingClientRect();
      setBubble({
        top: Math.min(start.top, end.top) - parent.top - 40,
        left: (start.left + end.left) / 2 - parent.left,
        text,
      });
    },
  });

  useEffect(() => {
    if (!editor) return;
    const next = mdToEditorHtml(value);
    const current = editor.getHTML();
    if (normalize(current) !== normalize(next) && value !== current) {
      if (mdToEditorHtml(value) !== current && htmlToPlain(value) !== htmlToPlain(current)) {
        editor.commands.setContent(next, { emitUpdate: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  useEffect(() => {
    if (!editor) return;
    editor.view.dom.classList.toggle("atlas-hide-doubts", !!hideDoubtMarks);
  }, [hideDoubtMarks, editor]);

  if (!editor) return null;

  const setLink = () => {
    const url = window.prompt("URL do link");
    if (!url) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]",
        className,
      )}
    >
      <div className="flex flex-wrap gap-0.5 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] px-2 py-1.5">
        <Tool
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
          label="Negrito"
        >
          <Bold size={14} />
        </Tool>
        <Tool
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          label="Itálico"
        >
          <Italic size={14} />
        </Tool>
        <Tool
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          label="Sublinhado"
        >
          <UnderlineIcon size={14} />
        </Tool>
        <Tool
          active={editor.isActive("highlight")}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          label="Destacar"
        >
          <Highlighter size={14} />
        </Tool>
        <Tool
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          label="Título"
        >
          <Heading2 size={14} />
        </Tool>
        <Tool
          active={editor.isActive("heading", { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          label="Subtítulo"
        >
          <Heading3 size={14} />
        </Tool>
        <Tool
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          label="Lista"
        >
          <List size={14} />
        </Tool>
        <Tool
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          label="Lista numerada"
        >
          <ListOrdered size={14} />
        </Tool>
        <Tool
          active={editor.isActive("blockquote")}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          label="Citação"
        >
          <Quote size={14} />
        </Tool>
        <Tool onClick={setLink} label="Link">
          <Link2 size={14} />
        </Tool>
        <Tool
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          label="Tabela"
        >
          <TableIcon size={14} />
        </Tool>
        <Tool onClick={() => setFormulaOpen(true)} label="Fórmula">
          <Sigma size={14} />
        </Tool>
        {onAddDoubt && (
          <Tool
            onClick={() => {
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to, " ").trim();
              if (!text) {
                window.alert("Selecione um trecho do texto para registrar a dúvida.");
                return;
              }
              onAddDoubt(text, (doubtId) => {
                editor.chain().focus().setDoubtMark({ doubtId }).run();
              });
            }}
            label="Adicionar dúvida"
          >
            <HelpCircle size={14} />
          </Tool>
        )}
        <Tool onClick={() => editor.chain().focus().setHorizontalRule().run()} label="Separador">
          <Minus size={14} />
        </Tool>
        <Tool onClick={() => editor.chain().focus().undo().run()} label="Desfazer">
          <Undo2 size={14} />
        </Tool>
        <Tool onClick={() => editor.chain().focus().redo().run()} label="Refazer">
          <Redo2 size={14} />
        </Tool>
      </div>

      {bubble && onAddDoubt && (
        <div
          className="absolute z-20 -translate-x-1/2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-2 py-1 shadow-md"
          style={{ top: Math.max(4, bubble.top), left: bubble.left }}
        >
          <div className="flex gap-1">
            <button
              type="button"
              className="rounded px-2 py-1 text-xs hover:bg-[var(--color-bg-soft)]"
              onClick={() => void navigator.clipboard.writeText(bubble.text)}
            >
              Copiar
            </button>
            <button
              type="button"
              className="rounded px-2 py-1 text-xs hover:bg-[var(--color-bg-soft)]"
              onClick={() => editor.chain().focus().toggleHighlight().run()}
            >
              Destacar
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]"
              onClick={() => {
                onAddDoubt(bubble.text, (doubtId) => {
                  editor.chain().focus().setDoubtMark({ doubtId }).run();
                });
                setBubble(null);
              }}
            >
              <HelpCircle size={12} /> Dúvida
            </button>
          </div>
        </div>
      )}

      <EditorContent editor={editor} />
      <FormulaModal
        open={formulaOpen}
        onClose={() => setFormulaOpen(false)}
        onInsert={(latex) => {
          editor.chain().focus().insertContent(`$${latex}$`).run();
        }}
      />
    </div>
  );
}

function Tool({
  children,
  onClick,
  active,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "rounded p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text)]",
        active && "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
      )}
    >
      {children}
    </button>
  );
}

function normalize(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

function htmlToPlain(s: string) {
  return s.replace(/<[^>]+>/g, "").trim();
}
