// Desafio dos números: plano de N números (1..N, cada um vale R$ N) em 10 linhas.
// Todo mês são marcados 10 números, no máximo 2 por linha — o plano dura N/10 meses.
// O multiplicador (x1 a x5) só muda o valor: com x3 o número 50 vale R$ 150, no mesmo prazo.

export const PLAN_SIZES = [100, 200, 250, 300, 400];
export const ROWS = 10;
export const PER_MONTH = 10;
export const PER_ROW_MONTH = 2;
export const MULTIPLIERS = [1, 2, 3, 4, 5];

export type InvestmentPlan = {
  id: string;
  name: string | null;
  size: number;
  multiplier: number;
  cdi_rate: number; // % ao ano
  start_month: string; // "YYYY-MM"
  created_at: string;
};

export type InvestmentDeposit = {
  id: string;
  plan_id: string;
  number: number;
  month: string; // competência "YYYY-MM" (mês do plano a que o número pertence)
  created_at: string; // quando o dinheiro entrou de fato — usado nos juros
};

// ---------- meses "YYYY-MM" ----------

export const monthKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

export const addMonths = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
};

export const monthDiff = (from: string, to: string) => {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
};

// "nov/26"
export const shortMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${label}/${String(y).slice(2)}`;
};

// ---------- grade ----------

export const planMonths = (size: number) => size / PER_MONTH;
export const perRow = (size: number) => size / ROWS;
export const rowOf = (number: number, size: number) => Math.floor((number - 1) / perRow(size));
export const planTotal = (size: number, multiplier = 1) => ((size * (size + 1)) / 2) * multiplier;

// ---------- viabilidade ----------

type Pick = { number: number; month: string };

// Dá para fechar o plano respeitando 10 por mês e 2 por linha? É um problema de fluxo:
// cada linha precisa escoar os números que sobram para os meses com vaga, e cada par
// (linha, mês) aceita só o que falta para chegar a 2. `closed` zera a vaga de uma linha
// num mês — serve para descobrir quais linhas são obrigatórias no mês.
export function canComplete(size: number, start: string, picks: Pick[], closed?: { row: number; month: string }) {
  const months = planMonths(size);
  const left = Array<number>(ROWS).fill(perRow(size));
  const monthUsed = Array<number>(months).fill(0);
  const cellUsed = Array.from({ length: ROWS }, () => Array<number>(months).fill(0));
  for (const p of picks) {
    const row = rowOf(p.number, size);
    const m = monthDiff(start, p.month);
    left[row]--;
    if (m < 0 || m >= months) continue;
    monthUsed[m]++;
    cellUsed[row][m]++;
  }
  const need = left.reduce((acc, n) => acc + n, 0);
  if (need === 0) return true;

  // nós: 0 = origem, 1..ROWS = linhas, ROWS+1..ROWS+months = meses, último = destino
  const sink = ROWS + months + 1;
  const cap = Array.from({ length: sink + 1 }, () => Array<number>(sink + 1).fill(0));
  const closedIdx = closed ? monthDiff(start, closed.month) : -1;
  for (let r = 0; r < ROWS; r++) {
    cap[0][r + 1] = left[r];
    for (let m = 0; m < months; m++) {
      if (closed && closed.row === r && closedIdx === m) continue;
      cap[r + 1][ROWS + 1 + m] = Math.max(PER_ROW_MONTH - cellUsed[r][m], 0);
    }
  }
  for (let m = 0; m < months; m++) cap[ROWS + 1 + m][sink] = Math.max(PER_MONTH - monthUsed[m], 0);

  const augment = (node: number, seen: boolean[]): boolean => {
    if (node === sink) return true;
    seen[node] = true;
    for (let next = 0; next <= sink; next++) {
      if (seen[next] || cap[node][next] <= 0) continue;
      if (augment(next, seen)) {
        cap[node][next]--;
        cap[next][node]++;
        return true;
      }
    }
    return false;
  };

  let flow = 0;
  while (flow < need && augment(0, Array<boolean>(sink + 1).fill(false))) flow++;
  return flow === need;
}

// ---------- CDB 100% do CDI ----------

// IR regressivo pelo prazo de cada aporte
export const irRate = (heldMonths: number) => {
  const days = heldMonths * 30;
  if (days <= 180) return 0.225;
  if (days <= 360) return 0.2;
  if (days <= 720) return 0.175;
  return 0.15;
};

export type ScheduleRow = {
  month: string;
  deposited: number; // real
  projected: number; // estimado com o aporte médio
  balance: number; // saldo bruto no fim do mês
};

export function projectPlan(plan: InvestmentPlan, deposits: InvestmentDeposit[], today = monthKey()) {
  const months = planMonths(plan.size);
  const rate = (1 + plan.cdi_rate / 100) ** (1 / 12) - 1;
  const current = Math.max(monthDiff(plan.start_month, today), 0);

  const multiplier = plan.multiplier ?? 1;
  const total = planTotal(plan.size, multiplier);
  const depositedTotal = deposits.reduce((acc, d) => acc + d.number * multiplier, 0);
  const remainingTotal = total - depositedTotal;
  const remainingCount = plan.size - deposits.length;
  const average = remainingCount > 0 ? remainingTotal / remainingCount : 0;

  // Aporte real entra no mês em que foi feito (created_at), não na competência
  const actualAt = new Map<number, number>();
  deposits.forEach((d) => {
    const idx = Math.max(monthDiff(plan.start_month, monthKey(new Date(d.created_at))), 0);
    actualAt.set(idx, (actualAt.get(idx) ?? 0) + d.number * multiplier);
  });

  // O que falta: vagas de meses futuros no próprio mês; vagas atrasadas são compensadas agora
  const projectedAt = new Map<number, number>();
  const countByMonth = new Map<string, number>();
  deposits.forEach((d) => countByMonth.set(d.month, (countByMonth.get(d.month) ?? 0) + 1));
  for (let m = 0; m < months; m++) {
    const free = PER_MONTH - (countByMonth.get(addMonths(plan.start_month, m)) ?? 0);
    if (free <= 0) continue;
    const at = Math.max(m, current);
    projectedAt.set(at, (projectedAt.get(at) ?? 0) + free * average);
  }

  // Resgate no fim do último mês com aporte
  const lastIdx = Math.max(months - 1, ...actualAt.keys(), ...projectedAt.keys());
  const redemption = lastIdx + 1;

  const schedule: ScheduleRow[] = [];
  let balance = 0;
  let net = 0;
  let todayBalance = 0;
  for (let m = 0; m < redemption; m++) {
    const deposited = actualAt.get(m) ?? 0;
    const projected = projectedAt.get(m) ?? 0;
    balance = (balance + deposited + projected) * (1 + rate);
    schedule.push({ month: addMonths(plan.start_month, m), deposited, projected, balance });

    // Líquido: cada aporte paga IR sobre o próprio rendimento, pelo próprio prazo
    const held = redemption - m;
    const amount = deposited + projected;
    const gain = amount * ((1 + rate) ** held - 1);
    net += amount + gain * (1 - irRate(held));

    // Saldo hoje: só o que já foi depositado, rendendo até o mês atual
    if (m < current) todayBalance += deposited * (1 + rate) ** (current - m);
    else if (m === current) todayBalance += deposited;
  }

  return {
    months,
    current,
    total,
    depositedTotal,
    remainingTotal,
    remainingCount,
    average,
    monthlyAverage: average * PER_MONTH,
    gross: balance,
    net,
    todayBalance,
    redemptionMonth: addMonths(plan.start_month, redemption),
    schedule,
  };
}
