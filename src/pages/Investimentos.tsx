import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabase_client";
import Background from "../components/background";
import Header from "../components/header";
import Spinner from "../components/spinner";
import { brl } from "../utils/format";
import {
  addMonths,
  canComplete,
  InvestmentDeposit,
  InvestmentPlan,
  monthDiff,
  monthKey,
  MULTIPLIERS,
  PER_MONTH,
  PER_ROW_MONTH,
  perRow,
  PLAN_SIZES,
  planMonths,
  planTotal,
  projectPlan,
  ROWS,
  rowOf,
  shortMonth,
} from "../utils/investment";
import {
  HiChevronDown,
  HiChevronRight,
  HiOutlineArrowTrendingUp,
  HiOutlineBanknotes,
  HiOutlineCalendarDays,
  HiOutlineCheck,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineWallet,
  HiXMark,
} from "react-icons/hi2";

const DEFAULT_CDI = 14.9;

export default function Investimentos() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [planId, setPlanId] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<InvestmentDeposit[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>(monthKey());
  const [pending, setPending] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [cdiDraft, setCdiDraft] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newPlan, setNewPlan] = useState({ name: "", size: 100, multiplier: 1, cdi: String(DEFAULT_CDI), start: monthKey() });
  const [removing, setRemoving] = useState<InvestmentDeposit | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);

  const plan = plans.find((p) => p.id === planId) ?? null;

  const fetchPlans = async () => {
    const user = (await supabase.auth.getUser()).data.user;
    const { data, error } = await supabase
      .from("investment_plans")
      .select("*")
      .eq("user_id", user ? user.id : null)
      .order("created_at", { ascending: true });
    if (error) console.error("Erro ao buscar planos:", error);
    setPlans(data ?? []);
    return (data ?? []) as InvestmentPlan[];
  };

  const fetchDeposits = async (id: string) => {
    const { data, error } = await supabase
      .from("investment_deposits")
      .select("*")
      .eq("plan_id", id)
      .order("created_at", { ascending: true });
    if (error) console.error("Erro ao buscar depósitos:", error);
    setDeposits(data ?? []);
    return (data ?? []) as InvestmentDeposit[];
  };

  useEffect(() => {
    const init = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) {
        navigate("/login");
        return;
      }
      const list = await fetchPlans();
      if (list.length) setPlanId(list[list.length - 1].id);
      else setShowCreate(true);
      setLoading(false);
    };
    init();
  }, [navigate]);

  // Ao trocar de plano: carrega depósitos e escolhe o mês a preencher
  useEffect(() => {
    if (!plan) return;
    setPending([]);
    setCdiDraft(String(plan.cdi_rate).replace(".", ","));
    fetchDeposits(plan.id).then((list) => setSelectedMonth(defaultMonth(plan, list)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  const months = plan ? planMonths(plan.size) : 0;
  const current = plan ? monthDiff(plan.start_month, monthKey()) : 0;
  const lastOpen = Math.min(current, months - 1); // último mês que já pode ser preenchido

  const countByMonth = useMemo(() => {
    const map = new Map<string, number>();
    deposits.forEach((d) => map.set(d.month, (map.get(d.month) ?? 0) + 1));
    return map;
  }, [deposits]);

  const byNumber = useMemo(() => new Map(deposits.map((d) => [d.number, d])), [deposits]);

  const projection = useMemo(() => (plan ? projectPlan(plan, deposits) : null), [plan, deposits]);

  // Olha para frente: bloqueia linhas que, escolhidas agora, impediriam fechar o plano no prazo,
  // e aponta as linhas que precisam de mais um número neste mês
  const feasibility = useMemo(() => {
    if (!plan) return null;
    const picks = [
      ...deposits.map((d) => ({ number: d.number, month: d.month })),
      ...pending.map((number) => ({ number, month: selectedMonth })),
    ];
    const ok = canComplete(plan.size, plan.start_month, picks);
    const taken = new Set(picks.map((p) => p.number));
    const cols = perRow(plan.size);
    const rowOpen = Array.from({ length: ROWS }, (_, row) => {
      const sample = Array.from({ length: cols }, (_, c) => row * cols + c + 1).find((n) => !taken.has(n));
      return (
        sample !== undefined &&
        canComplete(plan.size, plan.start_month, [...picks, { number: sample, month: selectedMonth }])
      );
    });
    const required = ok
      ? Array.from({ length: ROWS }, (_, row) => row).filter(
          (row) => !canComplete(plan.size, plan.start_month, picks, { row, month: selectedMonth })
        )
      : [];
    return { ok, rowOpen, required };
  }, [plan, deposits, pending, selectedMonth]);

  if (loading) {
    return (
      <Background>
        <Spinner />
      </Background>
    );
  }

  const monthCount = (countByMonth.get(selectedMonth) ?? 0) + pending.length;
  const rowCount = (row: number) =>
    deposits.filter((d) => d.month === selectedMonth && rowOf(d.number, plan!.size) === row).length +
    pending.filter((n) => rowOf(n, plan!.size) === row).length;
  const multiplier = plan?.multiplier ?? 1;
  const pendingTotal = pending.reduce((acc, n) => acc + n, 0) * multiplier;
  const selectedIdx = plan ? monthDiff(plan.start_month, selectedMonth) : 0;
  const canFillSelected = selectedIdx >= 0 && selectedIdx <= lastOpen;
  // Se os depósitos antigos já deixaram o plano inviável, não trava nada — só avisa
  const wouldStrand = (row: number) => !!feasibility?.ok && !feasibility.rowOpen[row];
  const isBlocked = (n: number) => {
    const row = rowOf(n, plan!.size);
    return !canFillSelected || monthCount >= PER_MONTH || rowCount(row) >= PER_ROW_MONTH || wouldStrand(row);
  };
  const requiredRows = (feasibility?.required ?? []).filter((row) => rowCount(row) < PER_ROW_MONTH);

  const toggleNumber = (n: number) => {
    if (!plan) return;
    const deposit = byNumber.get(n);
    if (deposit) {
      if (deposit.month === selectedMonth) setRemoving(deposit);
      return;
    }
    if (pending.includes(n)) {
      setPending(pending.filter((p) => p !== n));
      return;
    }
    if (isBlocked(n)) return;
    setPending([...pending, n]);
  };

  const handleSave = async () => {
    if (!plan || !pending.length) return;
    setSaving(true);
    const user = (await supabase.auth.getUser()).data.user;
    const { error } = await supabase.from("investment_deposits").insert(
      pending.map((number) => ({
        plan_id: plan.id,
        user_id: user ? user.id : null,
        number,
        month: selectedMonth,
      }))
    );
    if (error) console.error("Erro ao salvar depósito:", error);
    else {
      setPending([]);
      const list = await fetchDeposits(plan.id);
      // Mês completo: pula para o próximo pendente
      if (list.filter((d) => d.month === selectedMonth).length >= PER_MONTH) {
        setSelectedMonth(defaultMonth(plan, list));
      }
    }
    setSaving(false);
  };

  const handleRemove = async () => {
    if (!removing || !plan) return;
    const { error } = await supabase.from("investment_deposits").delete().eq("id", removing.id);
    if (error) console.error("Erro ao remover depósito:", error);
    setRemoving(null);
    await fetchDeposits(plan.id);
  };

  const handleCreate = async () => {
    const cdi = Number(newPlan.cdi.replace(",", "."));
    if (!cdi || !newPlan.start) return;
    setSaving(true);
    const user = (await supabase.auth.getUser()).data.user;
    const { data, error } = await supabase
      .from("investment_plans")
      .insert({
        user_id: user ? user.id : null,
        name: newPlan.name.trim() || null,
        size: newPlan.size,
        multiplier: newPlan.multiplier,
        cdi_rate: cdi,
        start_month: newPlan.start,
      })
      .select()
      .single();
    setSaving(false);
    if (error) {
      console.error("Erro ao criar plano:", error);
      return;
    }
    await fetchPlans();
    setPlanId(data.id);
    setShowCreate(false);
    setNewPlan({ name: "", size: 100, multiplier: 1, cdi: String(DEFAULT_CDI), start: monthKey() });
  };

  const handleCdiBlur = async () => {
    if (!plan) return;
    const cdi = Number(cdiDraft.replace(",", "."));
    if (!cdi || cdi === plan.cdi_rate) {
      setCdiDraft(String(plan.cdi_rate).replace(".", ","));
      return;
    }
    const { error } = await supabase.from("investment_plans").update({ cdi_rate: cdi }).eq("id", plan.id);
    if (error) console.error("Erro ao atualizar CDI:", error);
    else setPlans(plans.map((p) => (p.id === plan.id ? { ...p, cdi_rate: cdi } : p)));
  };

  const handleDeletePlan = async () => {
    if (!plan) return;
    const { error } = await supabase.from("investment_plans").delete().eq("id", plan.id);
    if (error) console.error("Erro ao excluir plano:", error);
    setDeletingPlan(false);
    const list = await fetchPlans();
    setPlanId(list.length ? list[list.length - 1].id : null);
    if (!list.length) {
      setDeposits([]);
      setShowCreate(true);
    }
  };

  const planLabel = (p: InvestmentPlan) =>
    p.name || `Desafio ${p.size} números${(p.multiplier ?? 1) > 1 ? ` x${p.multiplier}` : ""}`;
  const depositedPercent = projection ? Math.round((projection.depositedTotal / projection.total) * 100) : 0;

  const cellClass = (n: number) => {
    const deposit = byNumber.get(n);
    const base =
      "flex h-9 min-w-[2.25rem] items-center justify-center rounded-md text-xs font-medium tabular-nums transition-colors";
    if (deposit) {
      return deposit.month === selectedMonth
        ? `${base} bg-indigo-600 text-pure hover:brightness-110`
        : `${base} bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 cursor-default`;
    }
    if (pending.includes(n)) return `${base} bg-indigo-50 text-indigo-700 ring-2 ring-inset ring-indigo-500`;
    return isBlocked(n)
      ? `${base} border border-slate-200 text-slate-300 cursor-not-allowed`
      : `${base} border border-slate-200 text-slate-600 hover:border-indigo-400 hover:text-indigo-600`;
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-indigo-600">Investimentos</p>
            <h1 className="text-2xl font-semibold text-slate-900">
              {plan ? planLabel(plan) : "Desafio dos números"}
            </h1>
            {plan && (
              <p className="mt-1 text-sm text-slate-500">
                {plan.size} números{multiplier > 1 && ` x${multiplier}`} · {months} meses · {shortMonth(plan.start_month)} a{" "}
                {shortMonth(addMonths(plan.start_month, months - 1))} · CDB 100% do CDI
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {plans.length > 1 && (
              <select value={planId ?? ""} onChange={(e) => setPlanId(e.target.value)} className="input w-auto">
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {planLabel(p)}
                  </option>
                ))}
              </select>
            )}
            {plan && (
              <button onClick={() => setDeletingPlan(true)} className="btn btn-ghost">
                <HiOutlineTrash className="h-4 w-4" />
                Excluir
              </button>
            )}
            <button onClick={() => setShowCreate(true)} className="btn btn-primary">
              <HiOutlinePlus className="h-4 w-4" />
              Novo plano
            </button>
          </div>
        </div>

        {!plan && (
          <section className="card flex flex-col items-center px-6 py-16 text-center">
            <span className="rounded-lg bg-indigo-50 p-3 text-indigo-600">
              <HiOutlineArrowTrendingUp className="h-6 w-6" />
            </span>
            <h2 className="mt-4 text-base font-semibold text-slate-900">Nenhum plano ainda</h2>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              Escolha quantos números quer guardar e acompanhe os depósitos e o rendimento no CDB.
            </p>
            <button onClick={() => setShowCreate(true)} className="btn btn-primary mt-5">
              <HiOutlinePlus className="h-4 w-4" />
              Criar plano
            </button>
          </section>
        )}

        {plan && projection && (
          <>
            <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">Depositado</p>
                  <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                    <HiOutlineBanknotes className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-600">
                  {brl(projection.depositedTotal)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${depositedPercent}%` }}
                    />
                  </div>
                  <span className="text-xs tabular-nums text-slate-500">{depositedPercent}%</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">de {brl(projection.total)}</p>
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">Aporte médio mensal</p>
                  <span className="rounded-lg bg-slate-100 p-2 text-slate-600">
                    <HiOutlineCalendarDays className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {brl(projection.monthlyAverage)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  faltam {brl(projection.remainingTotal)} em {projection.remainingCount} números
                </p>
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">Saldo estimado hoje</p>
                  <span className="rounded-lg bg-slate-100 p-2 text-slate-600">
                    <HiOutlineWallet className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {brl(projection.todayBalance)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  rendimento {brl(projection.todayBalance - projection.depositedTotal)} (bruto)
                </p>
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">
                    Valor futuro · {shortMonth(projection.redemptionMonth)}
                  </p>
                  <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                    <HiOutlineArrowTrendingUp className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-indigo-600">{brl(projection.gross)}</p>
                <p className="mt-1 text-xs text-slate-500">
                  líquido de IR <span className="font-medium text-slate-700">{brl(projection.net)}</span>
                </p>
              </div>
            </div>

            <section className="card mb-6 p-5">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Mês do depósito</h2>
                  <p className="text-sm text-slate-500">
                    {PER_MONTH} números por mês, no máximo {PER_ROW_MONTH} por linha. Meses atrasados podem ser
                    compensados.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  CDI a.a.
                  <input
                    value={cdiDraft}
                    onChange={(e) => setCdiDraft(e.target.value)}
                    onBlur={handleCdiBlur}
                    inputMode="decimal"
                    className="input w-20 text-right tabular-nums"
                  />
                  %
                </label>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {Array.from({ length: months }, (_, m) => {
                  const key = addMonths(plan.start_month, m);
                  const count = countByMonth.get(key) ?? 0;
                  const open = m <= lastOpen;
                  const late = open && m < current && count < PER_MONTH;
                  const active = key === selectedMonth;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!open}
                      onClick={() => {
                        setSelectedMonth(key);
                        setPending([]);
                      }}
                      className={`flex shrink-0 flex-col items-center rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        active
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span className="font-medium">{shortMonth(key)}</span>
                      <span
                        className={`tabular-nums ${
                          count >= PER_MONTH ? "text-emerald-600" : late ? "text-orange-600" : "text-slate-400"
                        }`}
                      >
                        {count}/{PER_MONTH}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="card mb-6 p-5">
              {feasibility && !feasibility.ok && (
                <p className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-200">
                  Do jeito que está, não dá mais para fechar o plano no prazo respeitando 2 números por linha.
                </p>
              )}
              {canFillSelected && monthCount < PER_MONTH && requiredRows.length > 0 && (
                <p className="mb-4 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-700 ring-1 ring-inset ring-orange-200">
                  {requiredRows.length === 1 ? "A linha " : "As linhas "}
                  {joinRows(requiredRows)}
                  {requiredRows.length === 1 ? " precisa" : " precisam"} de mais um número neste mês para o plano
                  fechar no prazo.
                </p>
              )}
              <div className="overflow-x-auto">
                <div className="inline-flex min-w-full flex-col gap-1.5">
                  {Array.from({ length: ROWS }, (_, row) => {
                    const cols = perRow(plan.size);
                    const used = rowCount(row);
                    return (
                      <div key={row} className="flex items-center gap-1.5">
                        <span
                          className={`w-14 shrink-0 text-xs tabular-nums ${
                            used >= PER_ROW_MONTH
                              ? "text-slate-300"
                              : requiredRows.includes(row)
                                ? "font-semibold text-orange-600"
                                : "text-slate-500"
                          }`}
                          title="Números desta linha no mês selecionado"
                        >
                          L{row + 1} · {used}/{PER_ROW_MONTH}
                        </span>
                        <div
                          className="grid flex-1 gap-1.5"
                          style={{ gridTemplateColumns: `repeat(${cols}, minmax(2.25rem, 1fr))` }}
                        >
                          {Array.from({ length: cols }, (_, c) => {
                            const n = row * cols + c + 1;
                            const deposit = byNumber.get(n);
                            return (
                              <button
                                key={n}
                                type="button"
                                onClick={() => toggleNumber(n)}
                                title={
                                  deposit
                                    ? `Depositado · competência ${shortMonth(deposit.month)}`
                                    : !pending.includes(n) && rowCount(row) < PER_ROW_MONTH && wouldStrand(row)
                                      ? "Bloqueado: outras linhas precisam desta vaga para o plano fechar no prazo"
                                      : brl(n * multiplier)
                                }
                                className={cellClass(n)}
                              >
                                {n}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-indigo-600" /> {shortMonth(selectedMonth)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-emerald-50 ring-1 ring-inset ring-emerald-200" /> outros meses
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded ring-2 ring-inset ring-indigo-500" /> selecionado
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-slate-600">
                    <span className="tabular-nums">{monthCount}/{PER_MONTH}</span> no mês
                    {pending.length > 0 && (
                      <>
                        {" "}· <span className="font-semibold tabular-nums text-slate-900">{brl(pendingTotal)}</span>
                      </>
                    )}
                  </span>
                  {pending.length > 0 && (
                    <button onClick={() => setPending([])} className="btn btn-ghost">
                      Limpar
                    </button>
                  )}
                  <button onClick={handleSave} disabled={!pending.length || saving} className="btn btn-primary">
                    <HiOutlineCheck className="h-4 w-4" />
                    Salvar depósito
                  </button>
                </div>
              </div>
            </section>

            <section className="card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSchedule(!showSchedule)}
                className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-slate-50"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Evolução mês a mês</h2>
                  <p className="text-sm text-slate-500">
                    Depósitos reais + aporte médio de {brl(projection.average)} por número restante
                  </p>
                </div>
                {showSchedule ? (
                  <HiChevronDown className="h-5 w-5 text-slate-400" />
                ) : (
                  <HiChevronRight className="h-5 w-5 text-slate-400" />
                )}
              </button>
              {showSchedule && (
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="th">Mês</th>
                        <th className="th text-right">Depositado</th>
                        <th className="th text-right">Previsto</th>
                        <th className="th text-right">Saldo bruto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {projection.schedule.map((row) => (
                        <tr key={row.month} className="hover:bg-slate-50">
                          <td className="td font-medium text-slate-900">{shortMonth(row.month)}</td>
                          <td className="td text-right tabular-nums text-emerald-600">
                            {row.deposited ? brl(row.deposited) : "—"}
                          </td>
                          <td className="td text-right tabular-nums text-slate-500">
                            {row.projected ? brl(row.projected) : "—"}
                          </td>
                          <td className="td text-right font-semibold tabular-nums text-slate-900">
                            {brl(row.balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {showCreate && (
        <Background>
          <div className="modal max-w-md">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Novo plano</h2>
                <p className="text-sm text-slate-500">Cada número vale o próprio valor em reais vezes o multiplicador.</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowCreate(false)}>
                <HiXMark className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <span className="label">Quantidade de números</span>
                <div className="grid grid-cols-5 gap-2">
                  {PLAN_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setNewPlan({ ...newPlan, size })}
                      className={`btn btn-sm ${newPlan.size === size ? "btn-primary" : "btn-secondary"}`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="label">Multiplicador</span>
                <div className="grid grid-cols-5 gap-2">
                  {MULTIPLIERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setNewPlan({ ...newPlan, multiplier: m })}
                      className={`btn btn-sm ${newPlan.multiplier === m ? "btn-primary" : "btn-secondary"}`}
                    >
                      x{m}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {planMonths(newPlan.size)} meses · total {brl(planTotal(newPlan.size, newPlan.multiplier))} ·
                  média {brl(planTotal(newPlan.size, newPlan.multiplier) / planMonths(newPlan.size))}/mês
                </p>
              </div>
              <div>
                <label className="label">Nome (opcional)</label>
                <input
                  value={newPlan.name}
                  onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                  placeholder={`Desafio ${newPlan.size} números${newPlan.multiplier > 1 ? ` x${newPlan.multiplier}` : ""}`}
                  className="input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Início</label>
                  <input
                    type="month"
                    value={newPlan.start}
                    onChange={(e) => setNewPlan({ ...newPlan, start: e.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">CDI a.a. (%)</label>
                  <input
                    value={newPlan.cdi}
                    onChange={(e) => setNewPlan({ ...newPlan, cdi: e.target.value })}
                    inputMode="decimal"
                    className="input"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="btn btn-secondary">
                Cancelar
              </button>
              <button onClick={handleCreate} disabled={saving} className="btn btn-primary">
                Criar plano
              </button>
            </div>
          </div>
        </Background>
      )}

      {removing && (
        <Background>
          <div className="modal max-w-sm">
            <h2 className="text-lg font-semibold text-slate-900">Desfazer depósito</h2>
            <p className="mt-1 text-sm text-slate-500">
              Remover o número {removing.number} ({brl(removing.number * multiplier)}) de {shortMonth(removing.month)}?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setRemoving(null)} className="btn btn-secondary">
                Cancelar
              </button>
              <button onClick={handleRemove} className="btn btn-danger">
                Remover
              </button>
            </div>
          </div>
        </Background>
      )}

      {deletingPlan && plan && (
        <Background>
          <div className="modal max-w-sm">
            <h2 className="text-lg font-semibold text-slate-900">Excluir plano</h2>
            <p className="mt-1 text-sm text-slate-500">
              "{planLabel(plan)}" e todos os {deposits.length} depósitos serão apagados. Não dá para desfazer.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setDeletingPlan(false)} className="btn btn-secondary">
                Cancelar
              </button>
              <button onClick={handleDeletePlan} className="btn btn-danger">
                Excluir
              </button>
            </div>
          </div>
        </Background>
      )}
    </div>
  );
}

// Mês atual se ainda tem vaga; senão o mais antigo pendente; senão o último liberado
function defaultMonth(plan: InvestmentPlan, deposits: InvestmentDeposit[]) {
  const months = planMonths(plan.size);
  const lastOpen = Math.min(Math.max(monthDiff(plan.start_month, monthKey()), 0), months - 1);
  const count = (key: string) => deposits.filter((d) => d.month === key).length;
  const currentKey = addMonths(plan.start_month, lastOpen);
  if (count(currentKey) < PER_MONTH) return currentKey;
  for (let m = 0; m <= lastOpen; m++) {
    const key = addMonths(plan.start_month, m);
    if (count(key) < PER_MONTH) return key;
  }
  return currentKey;
}

// [6, 9] -> "7 e 10"
function joinRows(rows: number[]) {
  const labels = rows.map((r) => String(r + 1));
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}` : labels[0];
}
