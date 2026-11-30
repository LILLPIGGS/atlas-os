declare module "@tauri-apps/plugin-updater" {
  export type DownloadEvent =
    | { event: "Started"; data: { contentLength?: number } }
    | { event: "Progress"; data: { chunkLength: number } }
    | { event: "Finished" };

  export interface Update {
    version: string;
    body?: string | null;
    date?: string;
    downloadAndInstall: (
      onEvent?: (event: DownloadEvent) => void,
    ) => Promise<void>;
  }

  export function check(): Promise<Update | null>;
}

declare module "@tauri-apps/plugin-process" {
  export function relaunch(): Promise<void>;
}
