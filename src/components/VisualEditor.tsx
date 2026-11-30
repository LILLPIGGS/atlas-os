import { useEffect } from "react";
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
import {
  Bold,
  Heading2,
  Heading3,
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

export function VisualEditor({
  value,
  onChange,
  placeholder = "Clique para escrever…",
  className,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
}) {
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
    ],
    content: mdToEditorHtml(value),
    editorProps: {
      attributes: {
        class:
          "prose-atlas min-h-[220px] max-w-none px-3 py-2 focus:outline-none",
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    const next = mdToEditorHtml(value);
    const current = editor.getHTML();
    // Evita loop quando o valor externo é o mesmo HTML
    if (normalize(current) !== normalize(next) && value !== current) {
      // Só sincroniza se o valor externo mudou de verdade (ex.: import IA)
      if (mdToEditorHtml(value) !== current && htmlToPlain(value) !== htmlToPlain(current)) {
        editor.commands.setContent(next, { emitUpdate: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  if (!editor) return null;

  const insertFormula = (preset?: string) => {
    const latex =
      preset ??
      window.prompt(
        "Digite a fórmula. Exemplos: x^2 · a/b · raiz · integral. Opção avançada: código LaTeX.",
        "x^2",
      );
    if (!latex) return;
    editor.chain().focus().insertContent(`$${latex}$`).run();
  };

  const FORMULA_PRESETS = [
    { label: "Fração", latex: "\\frac{a}{b}" },
    { label: "Potência", latex: "x^{n}" },
    { label: "Raiz", latex: "\\sqrt{x}" },
    { label: "Índice", latex: "x_{i}" },
    { label: "Soma", latex: "\\sum_{i=1}^{n}" },
    { label: "Integral", latex: "\\int_{a}^{b}" },
    { label: "Derivada", latex: "\\frac{d}{dx}" },
    { label: "Matriz", latex: "\\begin{pmatrix}a & b\\\\ c & d\\end{pmatrix}" },
    { label: "π", latex: "\\pi" },
    { label: "θ", latex: "\\theta" },
    { label: "∞", latex: "\\infty" },
  ];

  const setLink = () => {
    const url = window.prompt("URL do link");
    if (!url) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]",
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
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          label="Tabela"
        >
          <TableIcon size={14} />
        </Tool>
        <Tool onClick={() => insertFormula()} label="Fórmula">
          <Sigma size={14} />
        </Tool>
        <Tool onClick={() => editor.chain().focus().setHorizontalRule().run()} label="Separador">
          <Minus size={14} />
        </Tool>
        <Tool onClick={() => editor.chain().focus().undo().run()} label="Desfazer">
          <Undo2 size={14} />
        </Tool>
        <Tool onClick={() => editor.chain().focus().redo().run()} label="Refazer">
          <Redo2 size={14} />
        </Tool>
        <div className="ml-1 flex flex-wrap gap-0.5 border-l border-[var(--color-border-subtle)] pl-1">
          {FORMULA_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              title={p.label}
              className="rounded px-1.5 py-1 text-[10px] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text)]"
              onClick={() => insertFormula(p.latex)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <EditorContent editor={editor} />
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
