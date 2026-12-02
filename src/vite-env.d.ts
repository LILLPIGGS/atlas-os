/// <reference types="vite/client" />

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
