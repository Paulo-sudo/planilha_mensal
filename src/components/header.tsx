import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { HiOutlineWallet, HiBars3, HiXMark } from "react-icons/hi2";
import ThemeToggle from "./theme_toggle";

const links = [
  { to: "/faturamento", label: "Faturamento" },
  { to: "/historico", label: "Histórico" },
  { to: "/investimentos", label: "Investimentos" },
  { to: "/operacoes", label: "Cadastros" },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // Fecha o menu ao trocar de página
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Fecha com Esc
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const current = links.find((l) => location.pathname.startsWith(l.to));

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-pure">
            <HiOutlineWallet className="h-5 w-5" />
          </div>
          <span className="hidden text-sm font-semibold text-slate-900 sm:inline">Planilha Mensal</span>
          {current && (
            <span className="truncate text-sm font-semibold text-slate-900 sm:hidden">{current.label}</span>
          )}
        </div>

        {/* Desktop */}
        <nav className="hidden items-center gap-1 sm:flex">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) =>
                `btn btn-sm ${isActive ? "bg-slate-100 text-slate-900" : "btn-ghost"}`
              }
            >
              {link.label}
            </NavLink>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <ThemeToggle />
        </nav>

        {/* Mobile */}
        <div className="flex items-center gap-1 sm:hidden">
          <ThemeToggle />
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <HiXMark className="h-5 w-5" /> : <HiBars3 className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <>
          <div
            className="absolute inset-x-0 top-full z-30 h-screen bg-black/20 sm:hidden"
            onClick={() => setOpen(false)}
          />
          <nav className="absolute inset-x-0 top-full z-40 border-b border-slate-200 bg-white shadow-lg sm:hidden">
            <div className="flex flex-col p-2">
              {links.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-3 text-sm font-medium ${
                      isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50"
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
