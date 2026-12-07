/// <reference types="vite/client" />

/** 0.5.3 — canal de compilação ("stable" ou "test"), definido em vite.config.ts. */
declare const __ATLAS_CHANNEL__: "stable" | "test";
/** Identificação da build (script do canal Test); campos nulos quando não informados. */
declare const __ATLAS_BUILD__: { number: number | null; commit: string | null; builtAt: string | null };

declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const url: string;
  export default url;
}

declare module "mathlive";
declare module "mathlive/static.css";
declare module "mathlive/fonts.css";

declare namespace JSX {
  interface IntrinsicElements {
    "math-field": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
      value?: string;
    };
  }
}
