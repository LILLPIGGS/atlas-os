import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    doubtMark: {
      setDoubtMark: (attrs: { doubtId: string }) => ReturnType;
      unsetDoubtMark: () => ReturnType;
    };
  }
}

/** Marcação suave de dúvida no editor visual (não altera formatação permanente do texto). */
export const DoubtMark = Mark.create({
  name: "doubtMark",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      doubtId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-doubt-id"),
        renderHTML: (attrs) =>
          attrs.doubtId ? { "data-doubt-id": attrs.doubtId } : {},
      },
    };
  },
  parseHTML() {
    // O realce genérico também lê <mark>. Dê preferência à regra que reconhece a dúvida.
    return [{ tag: "mark[data-doubt-id]", priority: 60 }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "mark",
      mergeAttributes(HTMLAttributes, {
        class: "atlas-doubt-mark",
        title: "Dúvida registrada — clique para ver as opções",
      }),
      0,
    ];
  },
  addCommands() {
    return {
      setDoubtMark:
        (attrs) =>
        ({ commands }) =>
          commands.setMark(this.name, attrs),
      unsetDoubtMark:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
