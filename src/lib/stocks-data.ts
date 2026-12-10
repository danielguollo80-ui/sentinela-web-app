// Indicadores multi-TF das ações americanas (Yahoo Finance, pregão regular).
// Mesmas fórmulas da cripto: RSI/ADX de Wilder, DI real (não normalizado), EMA200 em todos os TFs.
import {
  calculateRSI, calculateMACD, calculateEMA, calculateATR, calculateBB, calculateADX,
  calculateSwingLevels, detectDivergence,
} from "./indicators";

type Candle = { t: number; h: number; l: number; c: number; v: number };

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json",
};

async function fetchCandles(sym: string, interval: string, range: string, revalidate: number) {
  try {
    const res = await fetch(
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}`,
      { headers: HEADERS, next: { revalidate } },
    );
    if (!res.ok) return null;
    const r = (await res.json())?.chart?.result?.[0];
    const q = r?.indicators?.quote?.[0];
    if (!r?.timestamp || !q) return null;
    const intraday = interval.endsWith("m") || interval.endsWith("h");
    const candles: Candle[] = [];
    r.timestamp.forEach((t: number, i: number) => {
      const h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i] ?? 0;
      if (h == null || l == null || c == null) return;
      if (intraday && v === 0 && h === l) return; // ponto de cotação, não é vela
      candles.push({ t, h, l, c, v });
    });
    return { candles, price: r.meta?.regularMarketPrice as number | undefined };
  } catch {
    return null;
  }
}

// 4H dentro de cada pregão (9:30–13:30 e 13:30–16:00), sem misturar um dia com o outro
function to4h(hourly: Candle[]): Candle[] {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
  const out: Candle[] = [];
  let current = "", n = 0;
  for (const k of hourly) {
    const d = day.format(new Date(k.t * 1000));
    if (d !== current) { current = d; n = 0; }
    const last = out[out.length - 1];
    if (n % 4 === 0) out.push({ ...k });
    else {
      last.h = Math.max(last.h, k.h);
      last.l = Math.min(last.l, k.l);
      last.c = k.c;
      last.v += k.v;
    }
    n++;
  }
  return out;
}

// WaveTrend (mesma fórmula do indicador "WT" do TradingView: canal 10, média 21)
function waveTrend(k: Candle[]): number {
  const ap = k.map(x => (x.h + x.l + x.c) / 3);
  const esa = calculateEMA(ap, 10);
  const d = calculateEMA(ap.map((v, i) => Math.abs(v - esa[i])), 10);
  const ci = ap.map((v, i) => (d[i] > 0 ? (v - esa[i]) / (0.015 * d[i]) : 0));
  return Math.round((calculateEMA(ci, 21).pop() ?? 0) * 10) / 10;
}

// Preço com maior volume negociado nas velas recebidas (perfil de volume em 50 faixas)
function volumePoc(k: Candle[]): number {
  const lo = Math.min(...k.map(x => x.l)), hi = Math.max(...k.map(x => x.h));
  const step = (hi - lo) / 50;
  if (!(step > 0)) return 0;
  const bins = new Array(50).fill(0);
  for (const x of k) bins[Math.min(49, Math.floor(((x.h + x.l + x.c) / 3 - lo) / step))] += x.v;
  return lo + (bins.indexOf(Math.max(...bins)) + 0.5) * step;
}

// seconds = duração da vela, para o volume usar sempre a última vela FECHADA
function calcTF(k: Candle[], seconds: number) {
  if (k.length < 30) return undefined;
  const c = k.map(x => x.c), h = k.map(x => x.h), l = k.map(x => x.l);
  const p = c[c.length - 1];
  const rsi = calculateRSI(c, 14);
  const rsiSeries = Array.from({ length: 12 }, (_, i) => calculateRSI(c.slice(0, c.length - 11 + i), 14));
  const macd = calculateMACD(c);
  const adx = calculateADX(h, l, c, 14);
  const atr = calculateATR(h, l, c, 14).pop() ?? 0;
  const ema21 = calculateEMA(c, 21).pop() ?? 0;
  const ema50 = calculateEMA(c, 50).pop() ?? 0;
  // EMA200 só quando há histórico suficiente para ela fazer sentido
  const ema200 = c.length >= 200 ? calculateEMA(c, 200).pop() : undefined;
  let pos = "NEUTRO";
  if (ema200 != null) {
    if (p > ema21 && ema21 > ema50 && ema50 > ema200) pos = "BULLISH FORTE";
    else if (p < ema21 && ema21 < ema50 && ema50 < ema200) pos = "BEARISH FORTE";
    else pos = p > ema200 ? "BULLISH" : "BEARISH";
  } else if (p > ema21 && p > ema50) pos = "BULLISH";
  else if (p < ema21 && p < ema50) pos = "BEARISH";
  const live = k[k.length - 1].t + seconds > Date.now() / 1000;
  const closed = live ? k.slice(0, -1) : k;
  const avg20 = closed.slice(-20).reduce((a, x) => a + x.v, 0) / Math.min(20, closed.length);
  return {
    rsi,
    macd_cross: macd.cross,
    macd_above_zero: macd.aboveZero,
    bb_position: calculateBB(c).position,
    adx: adx.adx,
    adx_label: adx.adx > 25 ? "FORTE" : adx.adx >= 20 ? "MODERADO" : "FRACO",
    plus_di: adx.plusDI,
    minus_di: adx.minusDI,
    atr,
    atr_pct: p > 0 ? Math.round((atr / p) * 10000) / 100 : 0,
    ema21, ema50, ema200,
    ema_position: pos,
    wt1: waveTrend(k),
    divergence: detectDivergence(c.slice(-20), [...new Array(8).fill(50), ...rsiSeries]),
    volume_ratio: avg20 > 0 ? Math.round((closed[closed.length - 1].v / avg20) * 100) / 100 : 0,
  };
}

export async function fetchStockMarketData(sym: string) {
  const [w, d, h, m15, m5] = await Promise.all([
    fetchCandles(sym, "1wk", "10y", 3600),
    fetchCandles(sym, "1d", "2y", 120),
    fetchCandles(sym, "1h", "730d", 120),
    fetchCandles(sym, "15m", "60d", 60),
    fetchCandles(sym, "5m", "5d", 30),
  ]);
  if (!d || d.candles.length < 30) return null;
  const price = d.price || d.candles[d.candles.length - 1].c;
  const levels = calculateSwingLevels(d.candles.map(x => x.h), d.candles.map(x => x.l), price, 180, 3, 3, 0.8);
  const indicators = {
    indicators_1w: w ? calcTF(w.candles, 5 * 86400) : undefined,
    indicators_1d: calcTF(d.candles, 23400),
    indicators_4h: h ? calcTF(to4h(h.candles), 4 * 3600) : undefined,
    indicators_1h: h ? calcTF(h.candles, 3600) : undefined,
    indicators_15m: m15 ? calcTF(m15.candles, 900) : undefined,
    indicators_5m: m5 ? calcTF(m5.candles, 300) : undefined,
  };
  return {
    price,
    // TF que falhar no Yahoo fica de fora, para não apagar o que veio do cache do bot
    indicators: Object.fromEntries(Object.entries(indicators).filter(([, v]) => v)) as typeof indicators,
    supports: levels.supports,
    resistances: levels.resistances,
    poc: volumePoc(d.candles.slice(-126)),
  };
}
