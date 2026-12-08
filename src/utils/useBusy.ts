import { useCallback, useRef, useState } from "react";

// Trava a tela enquanto uma ação está gravando. O bloqueio de clique é imediato
// (evita clique duplo); o indicador só aparece após um instante, para não piscar
// em ações rápidas.
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(async <T>(action: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  // Envolve um handler: chamadas enquanto outra ação roda são ignoradas
  const guard = useCallback(
    <A extends unknown[]>(fn: (...args: A) => Promise<unknown>) =>
      (...args: A) => run(() => fn(...args)),
    [run]
  );

  return { busy, run, guard };
}
