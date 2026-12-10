// DIREÇÃO DO MERCADO — resumo transparente dos indicadores (não é previsão).
// Usado pela cripto e pelas ações, para a regra ser exatamente a mesma. Por TF:
//   LONG  = preço acima da EMA200 + ADX >= 20 + DI+ ao menos 5 pts acima do DI-
//   SHORT = preço abaixo da EMA200 + ADX >= 20 + DI- ao menos 5 pts acima do DI+
//   LATERAL = qualquer outro caso
type Dir = "LONG" | "SHORT" | "LATERAL";
export type DirectionData = {
  rsi?: number; adx?: number; plus_di?: number; minus_di?: number; ema200?: number; ema_position?: string;
};

export function getDirection({ price, d1w, d1, d4, d1h }: {
  price: number; d1w: DirectionData; d1: DirectionData; d4: DirectionData; d1h: DirectionData;
}) {
  const tfDir = (d: DirectionData): Dir => {
    const adx = d.adx ?? 0, pdi = d.plus_di ?? 0, mdi = d.minus_di ?? 0;
    const pos = (d.ema_position ?? "").toUpperCase();
    const above = d.ema200 && price > 0 ? price > d.ema200 : pos.includes("BULL");
    const below = d.ema200 && price > 0 ? price < d.ema200 : pos.includes("BEAR");
    if (adx >= 20 && pdi - mdi >= 5 && above) return "LONG";
    if (adx >= 20 && mdi - pdi >= 5 && below) return "SHORT";
    return "LATERAL";
  };
  const combine = (a: Dir, b: Dir): { dir: Dir | "MISTA"; fraco: boolean } => {
    if (a === b) return { dir: a, fraco: false };
    if (a === "LATERAL") return { dir: b, fraco: true };
    if (b === "LATERAL") return { dir: a, fraco: true };
    return { dir: "MISTA", fraco: false };
  };
  const chips = [
    { tf: "1W", d: d1w }, { tf: "1D", d: d1 }, { tf: "4H", d: d4 }, { tf: "1H", d: d1h },
  ].map(chip => ({ ...chip, x: tfDir(chip.d) }));
  const tendencia = combine(tfDir(d1), tfDir(d1w));   // diário manda, semanal confirma
  const agora = combine(tfDir(d4), tfDir(d1h));
  const label = (x: { dir: Dir | "MISTA"; fraco: boolean }) =>
    x.dir === "LONG" ? `ALTA${x.fraco ? " (fraca)" : ""}` :
    x.dir === "SHORT" ? `BAIXA${x.fraco ? " (fraca)" : ""}` :
    x.dir === "MISTA" ? "MISTA" : "LATERAL";
  const emoji = (x: Dir | "MISTA") => x === "LONG" ? "🟢" : x === "SHORT" ? "🔴" : x === "MISTA" ? "🟡" : "⚪";
  const color = (x: Dir | "MISTA") => x === "LONG" ? "text-emerald-400" : x === "SHORT" ? "text-rose-400" : x === "MISTA" ? "text-amber-400" : "text-slate-300";
  const T = tendencia.dir, A = agora.dir;
  const leitura =
    T === "SHORT" && A === "SHORT" ? "Baixa alinhada nos tempos maiores e no curto prazo — favorece SHORT." :
    T === "SHORT" && A === "LATERAL" ? "Tendência de baixa em pausa — SHORT só em repique até resistência; LONG é contra a tendência." :
    T === "SHORT" && A === "LONG" ? "Repique contra a tendência de baixa — cuidado com LONG; SHORT só quando o repique perder força." :
    T === "LONG" && A === "LONG" ? "Alta alinhada nos tempos maiores e no curto prazo — favorece LONG." :
    T === "LONG" && A === "LATERAL" ? "Tendência de alta em pausa — LONG só em recuo até suporte; SHORT é contra a tendência." :
    T === "LONG" && A === "SHORT" ? "Correção contra a tendência de alta — cuidado com SHORT; LONG só quando a correção perder força." :
    A === "MISTA" || T === "MISTA" ? "Tempos gráficos em conflito — sem direção clara; reduzir mão e exigir confirmação." :
    "Sem tendência definida — mercado lateral; operar só extremos com confirmação.";
  const rsi1d = d1.rsi ?? 50;
  const alerta =
    rsi1d < 30 ? `⚠️ Diário sobrevendido (RSI ${rsi1d.toFixed(1)}): risco de repique forte — evite SHORT no fundo.` :
    rsi1d > 70 ? `⚠️ Diário sobrecomprado (RSI ${rsi1d.toFixed(1)}): risco de correção forte — evite LONG no topo.` :
    null;

  return { chips, tendencia, agora, leitura, alerta, label, emoji, color };
}

export function DirectionCard({ price, d1w, d1, d4, d1h }: {
  price: number; d1w: DirectionData; d1: DirectionData; d4: DirectionData; d1h: DirectionData;
}) {
  const { chips, tendencia, agora, leitura, alerta, label, emoji, color } = getDirection({ price, d1w, d1, d4, d1h });

  return (
    <div className="lg:col-span-5 p-4 flex flex-col justify-center border-r border-white/10 bg-slate-950/30">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">🧭</span>
        <span className="text-[11px] font-black uppercase tracking-[0.15em] text-cyan-400">
          DIREÇÃO DO MERCADO
        </span>
      </div>

      <div className="flex flex-col gap-1 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 w-20">Tendência</span>
          <span className={`text-sm md:text-base font-black tracking-tight ${color(tendencia.dir)}`}>
            {emoji(tendencia.dir)} {label(tendencia)}
          </span>
          <span className="text-[9px] text-slate-500 font-mono">1D + 1W</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 w-20">Agora</span>
          <span className={`text-sm md:text-base font-black tracking-tight ${color(agora.dir)}`}>
            {emoji(agora.dir)} {label(agora)}
          </span>
          <span className="text-[9px] text-slate-500 font-mono">4H + 1H</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-2">
        {chips.map(({ tf, d, x }) => {
          return (
            <span key={tf} className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border border-white/10 bg-slate-900/60 ${color(x)}`}>
              {tf} {emoji(x)} {x} · ADX {d.adx != null ? d.adx.toFixed(0) : "—"}
            </span>
          );
        })}
      </div>

      <p className="text-[10px] text-slate-300/90 font-medium leading-relaxed">{leitura}</p>
      {alerta && (
        <p className="mt-1 text-[10px] text-amber-400 font-bold leading-relaxed">{alerta}</p>
      )}
    </div>
  );
}
