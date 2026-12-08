import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabase_client";
import Background from "../components/background";
import Header from "../components/header";
import Spinner from "../components/spinner";
import EntityTag from "../components/entity_tag";
import { brl } from "../utils/format";
import {
  HiChevronDown,
  HiChevronRight,
  HiOutlineArrowTrendingDown,
  HiOutlineArrowTrendingUp,
  HiOutlineCheckCircle,
  HiOutlineClock,
} from "react-icons/hi2";

type Month = { id: string; name: string; year: number };

type HistDebit = {
  id: string;
  description: string;
  value: number;
  paid: boolean;
  group: string | null;
  credit_card: string | null;
  current: number | null;
  installments: number | null;
  month_id: string;
};

type Card = { name: string; icon: string | null; color: string | null };

type MonthSummary = Month & {
  index: number; // posição cronológica (ano * 12 + mês)
  short: string;
  label: string;
  debits: HistDebit[];
  total: number;
  paid: number;
  isCurrent: boolean;
};

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const monthIndex = (name: string) => MONTHS.indexOf(name.toLowerCase());
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Soma por chave (grupo ou cartão), maior primeiro
const sumBy = (debits: HistDebit[], key: (d: HistDebit) => string | null) => {
  const map = new Map<string, number>();
  debits.forEach((d) => {
    const k = key(d);
    if (k) map.set(k, (map.get(k) ?? 0) + (d.value || 0));
  });
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
};

// Busca em páginas para não esbarrar no limite de 1000 linhas do Supabase
const fetchAllDebits = async (monthIds: string[]) => {
  const pageSize = 1000;
  const all: HistDebit[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("debits")
      .select("id, description, value, paid, group, credit_card, current, installments, month_id")
      .in("month_id", monthIds)
      .order("value", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      console.error("Erro ao buscar débitos do histórico:", error);
      break;
    }
    all.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return all;
};

export default function Historico() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [months, setMonths] = useState<Month[]>([]);
  const [debits, setDebits] = useState<HistDebit[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) {
        navigate("/login");
        return;
      }
      const userId = data.user.id;

      const [{ data: monthRows }, { data: cardRows }] = await Promise.all([
        supabase.from("month").select("id, name, year").eq("user_id", userId),
        supabase.from("credit_cards").select("name, icon, color").eq("user_id", userId),
      ]);
      setMonths(monthRows ?? []);
      setCards(cardRows ?? []);
      if (monthRows?.length) setDebits(await fetchAllDebits(monthRows.map((m) => m.id)));
      setLoading(false);
    };
    init();
  }, [navigate]);

  const summaries = useMemo<MonthSummary[]>(() => {
    const now = new Date();
    const currentIndex = now.getFullYear() * 12 + now.getMonth();
    return months
      .map((m) => {
        const index = m.year * 12 + monthIndex(m.name);
        const items = debits.filter((d) => d.month_id === m.id && !d.description.includes("byduuid"));
        const total = items.reduce((acc, d) => acc + (d.value || 0), 0);
        const paid = items.filter((d) => d.paid).reduce((acc, d) => acc + (d.value || 0), 0);
        return {
          ...m,
          index,
          short: `${capitalize(m.name.slice(0, 3))}/${String(m.year).slice(2)}`,
          label: `${capitalize(m.name)} de ${m.year}`,
          debits: items,
          total,
          paid,
          isCurrent: index === currentIndex,
        };
      })
      .filter((m) => m.index <= currentIndex)
      .sort((a, b) => a.index - b.index);
  }, [months, debits]);

  // Gráfico: últimos 12 meses, incluindo o atual para comparação
  const chartMonths = summaries.slice(-12);
  const chartMax = Math.max(...chartMonths.map((m) => m.total), 1);
  const previous = summaries.filter((m) => !m.isCurrent).reverse();
  const average = previous.length ? previous.reduce((acc, m) => acc + m.total, 0) / previous.length : 0;

  const cardOf = (name: string) => cards.find((c) => c.name === name);

  const variation = (month: MonthSummary) => {
    const before = summaries[summaries.indexOf(month) - 1];
    if (!before || before.total === 0) return null;
    const pct = ((month.total - before.total) / before.total) * 100;
    if (Math.abs(pct) < 0.5) return null;
    const up = pct > 0;
    const Icon = up ? HiOutlineArrowTrendingUp : HiOutlineArrowTrendingDown;
    return (
      <span
        title={`Em relação a ${before.label.toLowerCase()}`}
        className={`inline-flex items-center gap-1 text-xs tabular-nums ${up ? "text-rose-600" : "text-emerald-600"}`}
      >
        <Icon className="h-3.5 w-3.5" />
        {up ? "+" : ""}
        {pct.toFixed(0)}%
      </span>
    );
  };

  return (
    <>
      {loading && (
        <Background>
          <Spinner />
        </Background>
      )}

      <div className="min-h-screen bg-slate-50">
        <Header />

        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="mb-6">
            <p className="text-sm font-medium text-indigo-600">Histórico</p>
            <h1 className="text-2xl font-semibold text-slate-900">Meses anteriores</h1>
          </div>

          {!loading && previous.length === 0 && (
            <div className="card p-8 text-center text-sm text-slate-500">
              Ainda não há meses anteriores registrados.
            </div>
          )}

          {previous.length > 0 && (
            <>
              <section className="card mb-8 p-5">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Total por mês</h2>
                  <p className="text-xs text-slate-500">
                    Média dos meses anteriores:{" "}
                    <span className="font-semibold tabular-nums text-slate-700">{brl(average)}</span>
                  </p>
                </div>

                <div className="flex h-48 items-end gap-0.5 border-b border-slate-200">
                  {chartMonths.map((m) => {
                    const height = (m.total / chartMax) * 100;
                    const isHovered = hovered === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onMouseEnter={() => setHovered(m.id)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(m.id)}
                        onBlur={() => setHovered(null)}
                        onClick={() => !m.isCurrent && setOpenMonth(m.id)}
                        aria-label={`${m.label}: ${brl(m.total)}`}
                        className="relative flex h-full flex-1 items-end justify-center focus:outline-none"
                      >
                        {isHovered && (
                          <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs shadow-lg">
                            <p className="font-medium text-slate-900">
                              {m.label}
                              {m.isCurrent && <span className="text-slate-500"> · atual</span>}
                            </p>
                            <p className="tabular-nums text-slate-700">Total {brl(m.total)}</p>
                            <p className="tabular-nums text-slate-500">Pago {brl(m.paid)}</p>
                          </div>
                        )}
                        <div
                          className={`w-full max-w-12 rounded-t transition-colors ${
                            m.isCurrent
                              ? "bg-indigo-300"
                              : isHovered
                              ? "bg-indigo-600"
                              : "bg-indigo-500"
                          }`}
                          style={{ height: `${Math.max(height, m.total > 0 ? 1 : 0)}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-0.5">
                  {chartMonths.map((m) => (
                    <span key={m.id} className="flex-1 text-center text-[11px] text-slate-500">
                      {m.short}
                    </span>
                  ))}
                </div>
              </section>

              <section className="card overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-base font-semibold text-slate-900">Resumo por mês</h2>
                </div>

                <div className="divide-y divide-slate-100">
                  {previous.map((m) => {
                    const isOpen = openMonth === m.id;
                    const pending = m.total - m.paid;
                    const byGroup = sumBy(m.debits, (d) => d.group);
                    const byCard = sumBy(m.debits, (d) => d.credit_card);

                    return (
                      <div key={m.id}>
                        <button
                          type="button"
                          onClick={() => setOpenMonth(isOpen ? null : m.id)}
                          className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-slate-50"
                        >
                          {isOpen ? (
                            <HiChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                          ) : (
                            <HiChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-900">{m.label}</p>
                            <p className="text-xs text-slate-500">
                              {m.debits.length} {m.debits.length === 1 ? "lançamento" : "lançamentos"}
                            </p>
                          </div>
                          <div className="hidden sm:block">{variation(m)}</div>
                          <div className="text-right">
                            <p className="font-semibold tabular-nums text-slate-900">{brl(m.total)}</p>
                            {pending > 0.005 ? (
                              <p className="inline-flex items-center gap-1 text-xs tabular-nums text-amber-600">
                                <HiOutlineClock className="h-3.5 w-3.5" />
                                {brl(pending)} em aberto
                              </p>
                            ) : (
                              <p className="inline-flex items-center gap-1 text-xs text-emerald-600">
                                <HiOutlineCheckCircle className="h-3.5 w-3.5" />
                                Tudo pago
                              </p>
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="grid gap-6 bg-slate-50/60 px-5 py-4 lg:grid-cols-[1fr_1.4fr]">
                            <div className="space-y-5">
                              {byGroup.length > 0 && (
                                <div>
                                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    Por grupo
                                  </h3>
                                  <ul className="space-y-1.5">
                                    {byGroup.map(([name, value]) => (
                                      <li key={name} className="flex items-center justify-between gap-3 text-sm">
                                        <EntityTag kind="group" name={name} />
                                        <span className="tabular-nums text-slate-700">{brl(value)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {byCard.length > 0 && (
                                <div>
                                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    Por cartão
                                  </h3>
                                  <ul className="space-y-1.5">
                                    {byCard.map(([name, value]) => (
                                      <li key={name} className="flex items-center justify-between gap-3 text-sm">
                                        <EntityTag
                                          kind="card"
                                          name={name}
                                          icon={cardOf(name)?.icon}
                                          color={cardOf(name)?.color}
                                        />
                                        <span className="tabular-nums text-slate-700">{brl(value)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {byGroup.length === 0 && byCard.length === 0 && (
                                <p className="text-sm text-slate-500">Nenhum grupo ou cartão neste mês.</p>
                              )}
                            </div>

                            <div>
                              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                Lançamentos
                              </h3>
                              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                                {m.debits.map((d) => (
                                  <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                                    <span
                                      title={d.paid ? "Pago" : "Não pago"}
                                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                        d.paid ? "bg-emerald-500" : "bg-amber-500"
                                      }`}
                                    />
                                    <span className="min-w-0 flex-1 truncate uppercase text-slate-800">
                                      {d.description}
                                    </span>
                                    {d.installments ? (
                                      <span className="badge bg-slate-100 tabular-nums text-slate-600">
                                        {d.current}/{d.installments}
                                      </span>
                                    ) : null}
                                    <span className="w-28 text-right font-medium tabular-nums text-slate-900">
                                      {brl(d.value)}
                                    </span>
                                  </li>
                                ))}
                                {m.debits.length === 0 && (
                                  <li className="px-3 py-2 text-sm text-slate-500">Sem lançamentos.</li>
                                )}
                              </ul>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </>
  );
}
