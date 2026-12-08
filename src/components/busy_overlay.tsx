import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export default function BusyOverlay({ busy, label = "Salvando…" }: { busy: boolean; label?: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!busy) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), 150);
    return () => clearTimeout(timer);
  }, [busy]);

  if (!busy) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] cursor-wait" aria-busy="true">
      <div
        className={`pointer-events-none fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-lg transition-opacity duration-200 ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        role="status"
      >
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
        {label}
      </div>
    </div>,
    document.getElementById("background-root") as HTMLElement
  );
}
