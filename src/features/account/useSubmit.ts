import { useCallback, useRef, useState } from "react";

/**
 * Envio protegido contra repetição: enquanto a primeira chamada não termina, cliques, Enter e
 * envios seguidos são ignorados (o host também recusa a mesma operação em andamento).
 */
export function useSubmit<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      if (busyRef.current) return undefined;
      busyRef.current = true;
      setBusy(true);
      try {
        return await fn(...args);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [fn],
  );
  return { run, busy };
}
