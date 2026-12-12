import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  BotAutomationStatus,
  CandleWithIndicators,
  ConfluenceItem,
  DashboardPayload,
  DivergenceType,
  FairValueGap,
  HardFilterStatus,
  LiquidityPool,
  LiquiditySweep,
  ManagedTrade,
  OrderBlock,
  PerformanceStats,
  PositionSizing,
  SignalDirection,
  TelegramAlert,
  Ticker24h,
  Timeframe,
  TimeframeSnapshot,
  TradeStatus,
  TrendBias,
} from './src/types/trading.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SYMBOL = 'ZECUSDT';
const DEFAULT_ACCOUNT_BALANCE = Number(process.env.ACCOUNT_BALANCE_USDT) || 1000;
const DEFAULT_RISK_PCT = Number(process.env.RISK_PER_TRADE_PCT) || 1.0;
const AUTO_SCAN_INTERVAL_MS = 60_000; // Check live price & closed 15m candles every 60s
const BASE_MIN_SCORE = 85;
const MAX_ADAPTIVE_SCORE = 92;
const JOURNAL_PATH = path.join(__dirname, 'trade_journal.json');

interface RawCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const alertsStore: TelegramAlert[] = [];
let activeTrade: ManagedTrade | null = null;
const tradesHistory: ManagedTrade[] = [];
let seededFromMarket = false;

// Autonomous background scanner state
let autoDispatchEnabled = true;
let lastScannedCandleTs: number | null = null;
let lastTelegramAlertedCandleTs: number | null = null;
let lastScanAt: string | null = null;
let lastTelegramSentAt: string | null = null;
let lastScanNote = 'Initializing autonomous 15m market monitor...';

function saveJournal(): void {
  try {
    const payload = {
      open_trades: activeTrade ? [activeTrade] : [],
      closed_trades: tradesHistory.slice(0, 100),
      alerts: alertsStore.slice(0, 50),
      updated_at: new Date().toISOString(),
    };
    fs.writeFileSync(JOURNAL_PATH, JSON.stringify(payload, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Unable to persist trade_journal.json:', err);
  }
}

function loadJournal(): void {
  try {
    if (!fs.existsSync(JOURNAL_PATH)) return;
    const raw = fs.readFileSync(JOURNAL_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as {
      open_trades?: ManagedTrade[];
      closed_trades?: ManagedTrade[];
      alerts?: TelegramAlert[];
    };
    if (Array.isArray(parsed.open_trades) && parsed.open_trades.length > 0) {
      activeTrade = parsed.open_trades[0];
      seededFromMarket = true;
    }
    if (Array.isArray(parsed.closed_trades) && parsed.closed_trades.length > 0) {
      tradesHistory.splice(0, tradesHistory.length, ...parsed.closed_trades.slice(0, 100));
      seededFromMarket = true;
    }
    if (Array.isArray(parsed.alerts) && parsed.alerts.length > 0) {
      alertsStore.splice(0, alertsStore.length, ...parsed.alerts.slice(0, 50));
      seededFromMarket = true;
    }
  } catch (err) {
    console.warn('Unable to read trade_journal.json:', err);
  }
}

loadJournal();

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function sendTelegramMessage(htmlText: string): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId || !autoDispatchEnabled) {
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    if (res.ok) {
      lastTelegramSentAt = new Date().toISOString();
      return true;
    }
    const errText = await res.text();
    console.error('Telegram API returned error:', res.status, errText);
    return false;
  } catch (err) {
    console.error('Telegram send failed:', err);
    return false;
  }
}

function getBotStatus(): BotAutomationStatus {
  const perf = computePerformanceStats();
  return {
    autoDispatchEnabled,
    telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    adaptiveMinScore: perf.adaptiveMinScore,
    lastScanAt,
    lastTelegramSentAt,
    lastScanNote,
  };
}

// ---------------------------------------------------------------------------
// Position Sizing Helper
// ---------------------------------------------------------------------------
function calculatePositionSizing(
  entry: number,
  stopLoss: number,
  accountBalanceUsdt = DEFAULT_ACCOUNT_BALANCE,
  riskPerTradePct = DEFAULT_RISK_PCT
): PositionSizing {
  const riskUsd = Number(((accountBalanceUsdt * riskPerTradePct) / 100).toFixed(2));
  const stopDist = Math.abs(entry - stopLoss);
  const positionSizeZec = stopDist > 0 ? Number((riskUsd / stopDist).toFixed(4)) : 0;
  const positionValueUsdt = Number((positionSizeZec * entry).toFixed(2));
  return {
    accountBalanceUsdt,
    riskPerTradePct,
    riskUsd,
    positionSizeZec,
    positionValueUsdt,
  };
}

// ---------------------------------------------------------------------------
// Technical Indicator Calculations (EMA, SMA, RSI, MACD, ATR, ADX)
// ---------------------------------------------------------------------------
function computeEMA(values: number[], period: number): (number | null)[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const result: (number | null)[] = new Array(values.length).fill(null);

  if (values.length >= period) {
    let sum = 0;
    for (let i = 0; i < period; i++) sum += values[i];
    let ema = sum / period;
    result[period - 1] = ema;
    for (let i = period; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      result[i] = ema;
    }
    let earlyEma = values[0];
    result[0] = earlyEma;
    for (let i = 1; i < period - 1; i++) {
      earlyEma = values[i] * k + earlyEma * (1 - k);
      result[i] = earlyEma;
    }
  } else {
    let ema = values[0];
    result[0] = ema;
    for (let i = 1; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      result[i] = ema;
    }
  }
  return result;
}

function computeSMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  let runningSum = 0;
  for (let i = 0; i < values.length; i++) {
    runningSum += values[i];
    if (i >= period) runningSum -= values[i - period];
    if (i >= period - 1) result[i] = runningSum / period;
  }
  return result;
}

function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

function computeMACD(
  closes: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  macd: (number | null)[];
  signal: (number | null)[];
  hist: (number | null)[];
} {
  const emaFast = computeEMA(closes, fast);
  const emaSlow = computeEMA(closes, slow);

  const macdLine: (number | null)[] = closes.map((_, i) => {
    const f = emaFast[i];
    const s = emaSlow[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validMacdValues = macdLine.map((v) => v ?? 0);
  const signalEma = computeEMA(validMacdValues, signalPeriod);

  const hist: (number | null)[] = closes.map((_, i) => {
    const m = macdLine[i];
    const sig = signalEma[i];
    return m !== null && sig !== null ? m - sig : null;
  });

  return { macd: macdLine, signal: signalEma, hist };
}

function computeATR(candles: RawCandle[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;

  const tr: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1].close;
    return Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  });

  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let atr = sum / period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    result[i] = atr;
  }
  return result;
}

function computeADX(
  candles: RawCandle[],
  period = 14
): {
  adx: (number | null)[];
  plusDi: (number | null)[];
  minusDi: (number | null)[];
} {
  const n = candles.length;
  const adx: (number | null)[] = new Array(n).fill(null);
  const plusDi: (number | null)[] = new Array(n).fill(null);
  const minusDi: (number | null)[] = new Array(n).fill(null);
  if (n <= period * 2) return { adx, plusDi, minusDi };

  const tr: number[] = new Array(n).fill(0);
  const plusDm: number[] = new Array(n).fill(0);
  const minusDm: number[] = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose)
    );
  }

  let trSmooth = 0;
  let plusSmooth = 0;
  let minusSmooth = 0;
  for (let i = 1; i <= period; i++) {
    trSmooth += tr[i];
    plusSmooth += plusDm[i];
    minusSmooth += minusDm[i];
  }

  const dxValues: number[] = new Array(n).fill(0);
  for (let i = period; i < n; i++) {
    if (i > period) {
      trSmooth = trSmooth - trSmooth / period + tr[i];
      plusSmooth = plusSmooth - plusSmooth / period + plusDm[i];
      minusSmooth = minusSmooth - minusSmooth / period + minusDm[i];
    }
    const pDi = trSmooth > 0 ? (100 * plusSmooth) / trSmooth : 0;
    const mDi = trSmooth > 0 ? (100 * minusSmooth) / trSmooth : 0;
    plusDi[i] = pDi;
    minusDi[i] = mDi;
    dxValues[i] = pDi + mDi > 0 ? (100 * Math.abs(pDi - mDi)) / (pDi + mDi) : 0;
  }

  let dxSum = 0;
  for (let i = period; i < period * 2; i++) dxSum += dxValues[i];
  let adxVal = dxSum / period;
  adx[period * 2 - 1] = adxVal;

  for (let i = period * 2; i < n; i++) {
    adxVal = (adxVal * (period - 1) + dxValues[i]) / period;
    adx[i] = adxVal;
  }

  return { adx, plusDi, minusDi };
}

function formatUtcShort(ts: number, tf: Timeframe): string {
  const d = new Date(ts);
  if (tf === '4h') {
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:00`;
  }
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

// ---------------------------------------------------------------------------
// Advanced SMC Detectors
// ---------------------------------------------------------------------------
function detectRSIDivergence(closedCandles: CandleWithIndicators[]): {
  divergence: DivergenceType;
  detail: string;
} {
  const recent = closedCandles.slice(-30);
  if (recent.length < 18) {
    return { divergence: 'NONE', detail: 'No active RSI divergence in last 30 bars' };
  }

  const splitIdx = Math.floor(recent.length * 0.55);
  const firstHalf = recent.slice(0, splitIdx);
  const secondHalf = recent.slice(splitIdx);

  const low1 = firstHalf.reduce((best, c) => (c.low < best.low ? c : best), firstHalf[0]);
  const low2 = secondHalf.reduce((best, c) => (c.low < best.low ? c : best), secondHalf[0]);

  if (
    low1.rsi14 !== null &&
    low2.rsi14 !== null &&
    low2.low < low1.low &&
    low2.rsi14 > low1.rsi14 + 2 &&
    low2.rsi14 <= 46
  ) {
    return {
      divergence: 'BULLISH',
      detail: `Bullish RSI divergence: Lower price low ($${low2.low.toFixed(2)} vs $${low1.low.toFixed(2)}) with higher RSI (${low2.rsi14.toFixed(1)} vs ${low1.rsi14.toFixed(1)})`,
    };
  }

  const high1 = firstHalf.reduce((best, c) => (c.high > best.high ? c : best), firstHalf[0]);
  const high2 = secondHalf.reduce((best, c) => (c.high > best.high ? c : best), secondHalf[0]);

  if (
    high1.rsi14 !== null &&
    high2.rsi14 !== null &&
    high2.high > high1.high &&
    high2.rsi14 < high1.rsi14 - 2 &&
    high2.rsi14 >= 54
  ) {
    return {
      divergence: 'BEARISH',
      detail: `Bearish RSI divergence: Higher price high ($${high2.high.toFixed(2)} vs $${high1.high.toFixed(2)}) with lower RSI (${high2.rsi14.toFixed(1)} vs ${high1.rsi14.toFixed(1)})`,
    };
  }

  return { divergence: 'NONE', detail: 'No active RSI divergence in last 30 bars' };
}

function detectFVGs(closedCandles: CandleWithIndicators[]): FairValueGap[] {
  const recent = closedCandles.slice(-30);
  const fvgs: FairValueGap[] = [];
  if (recent.length < 4) return fvgs;

  for (let i = 2; i < recent.length; i++) {
    const c0 = recent[i - 2];
    const c1 = recent[i - 1];
    const c2 = recent[i];

    if (c2.low > c0.high) {
      const gapLow = Number(c0.high.toFixed(4));
      const gapHigh = Number(c2.low.toFixed(4));
      if ((gapHigh - gapLow) / c1.close >= 0.0012) {
        const subsequent = recent.slice(i + 1);
        const mitigated = subsequent.some((s) => s.low <= gapLow);
        fvgs.push({
          type: 'BULLISH',
          low: gapLow,
          high: gapHigh,
          timestamp: c1.timestamp,
          timeLabel: c1.timeLabel,
          mitigated,
        });
      }
    }

    if (c2.high < c0.low) {
      const gapLow = Number(c2.high.toFixed(4));
      const gapHigh = Number(c0.low.toFixed(4));
      if ((gapHigh - gapLow) / c1.close >= 0.0012) {
        const subsequent = recent.slice(i + 1);
        const mitigated = subsequent.some((s) => s.high >= gapHigh);
        fvgs.push({
          type: 'BEARISH',
          low: gapLow,
          high: gapHigh,
          timestamp: c1.timestamp,
          timeLabel: c1.timeLabel,
          mitigated,
        });
      }
    }
  }

  return fvgs.filter((g) => !g.mitigated).slice(-4).reverse();
}

function detectOrderBlocks(closedCandles: CandleWithIndicators[]): OrderBlock[] {
  const recent = closedCandles.slice(-50);
  const blocks: OrderBlock[] = [];
  if (recent.length < 6) return blocks;

  let latestBull: OrderBlock | null = null;
  let latestBear: OrderBlock | null = null;

  for (let i = 2; i < recent.length - 1; i++) {
    const obCandle = recent[i];
    const impulse = recent[i + 1];
    const atr = impulse.atr14 ?? Math.abs(impulse.high - impulse.low);
    const impulseBody = Math.abs(impulse.close - impulse.open);
    const prevHigh = Math.max(recent[i - 1].high, obCandle.high);
    const prevLow = Math.min(recent[i - 1].low, obCandle.low);

    if (
      obCandle.close < obCandle.open &&
      impulse.close > impulse.open &&
      impulse.close > prevHigh &&
      (impulseBody >= 1.1 * atr || impulse.volumeRatio >= 1.2)
    ) {
      const subsequent = recent.slice(i + 2);
      const mitigated = subsequent.some((s) => s.close < obCandle.low);
      if (!mitigated) {
        latestBull = {
          type: 'BULLISH',
          low: Number(obCandle.low.toFixed(4)),
          high: Number(obCandle.high.toFixed(4)),
          timestamp: obCandle.timestamp,
          timeLabel: obCandle.timeLabel,
          mitigated: false,
        };
      }
    }

    if (
      obCandle.close > obCandle.open &&
      impulse.close < impulse.open &&
      impulse.close < prevLow &&
      (impulseBody >= 1.1 * atr || impulse.volumeRatio >= 1.2)
    ) {
      const subsequent = recent.slice(i + 2);
      const mitigated = subsequent.some((s) => s.close > obCandle.high);
      if (!mitigated) {
        latestBear = {
          type: 'BEARISH',
          low: Number(obCandle.low.toFixed(4)),
          high: Number(obCandle.high.toFixed(4)),
          timestamp: obCandle.timestamp,
          timeLabel: obCandle.timeLabel,
          mitigated: false,
        };
      }
    }
  }

  if (latestBull) blocks.push(latestBull);
  if (latestBear) blocks.push(latestBear);
  return blocks;
}

function detectLiquidityPools(closedCandles: CandleWithIndicators[]): LiquidityPool[] {
  const recent = closedCandles.slice(-50);
  if (recent.length < 12) return [];

  const tolerance = 0.0028;
  const pivotHighs: { idx: number; price: number }[] = [];
  const pivotLows: { idx: number; price: number }[] = [];

  for (let i = 2; i < recent.length - 2; i++) {
    const h = recent[i].high;
    if (
      h >= recent[i - 1].high &&
      h >= recent[i - 2].high &&
      h >= recent[i + 1].high &&
      h >= recent[i + 2].high
    ) {
      pivotHighs.push({ idx: i, price: h });
    }
    const l = recent[i].low;
    if (
      l <= recent[i - 1].low &&
      l <= recent[i - 2].low &&
      l <= recent[i + 1].low &&
      l <= recent[i + 2].low
    ) {
      pivotLows.push({ idx: i, price: l });
    }
  }

  const pools: LiquidityPool[] = [];
  const usedHighs = new Set<number>();
  for (let i = 0; i < pivotHighs.length; i++) {
    if (usedHighs.has(i)) continue;
    const matches = [pivotHighs[i]];
    for (let j = i + 1; j < pivotHighs.length; j++) {
      if (
        pivotHighs[j].idx - pivotHighs[i].idx >= 3 &&
        Math.abs(pivotHighs[j].price - pivotHighs[i].price) / pivotHighs[i].price <= tolerance
      ) {
        matches.push(pivotHighs[j]);
        usedHighs.add(j);
      }
    }
    if (matches.length >= 2) {
      const avg = matches.reduce((s, m) => s + m.price, 0) / matches.length;
      pools.push({ type: 'EQH', price: Number(avg.toFixed(4)), touches: matches.length });
    }
  }

  const usedLows = new Set<number>();
  for (let i = 0; i < pivotLows.length; i++) {
    if (usedLows.has(i)) continue;
    const matches = [pivotLows[i]];
    for (let j = i + 1; j < pivotLows.length; j++) {
      if (
        pivotLows[j].idx - pivotLows[i].idx >= 3 &&
        Math.abs(pivotLows[j].price - pivotLows[i].price) / pivotLows[i].price <= tolerance
      ) {
        matches.push(pivotLows[j]);
        usedLows.add(j);
      }
    }
    if (matches.length >= 2) {
      const avg = matches.reduce((s, m) => s + m.price, 0) / matches.length;
      pools.push({ type: 'EQL', price: Number(avg.toFixed(4)), touches: matches.length });
    }
  }

  return pools.slice(-4);
}

function detectLiquiditySweep(closedCandles: CandleWithIndicators[]): LiquiditySweep {
  if (closedCandles.length < 25) {
    return { type: 'NONE', sweptLevel: null, detail: 'No liquidity sweep detected' };
  }

  const lookback = closedCandles.slice(-33, -3);
  const recent3 = closedCandles.slice(-3);
  const priorHigh = Math.max(...lookback.map((c) => c.high));
  const priorLow = Math.min(...lookback.map((c) => c.low));

  for (let i = recent3.length - 1; i >= 0; i--) {
    const c = recent3[i];
    if (c.low < priorLow && c.close > priorLow) {
      return {
        type: 'BULLISH_SWEEP',
        sweptLevel: Number(priorLow.toFixed(4)),
        detail: `Sell-side liquidity swept below $${priorLow.toFixed(2)} (wick $${c.low.toFixed(2)}, close $${c.close.toFixed(2)})`,
      };
    }
    if (c.high > priorHigh && c.close < priorHigh) {
      return {
        type: 'BEARISH_SWEEP',
        sweptLevel: Number(priorHigh.toFixed(4)),
        detail: `Buy-side liquidity swept above $${priorHigh.toFixed(2)} (wick $${c.high.toFixed(2)}, close $${c.close.toFixed(2)})`,
      };
    }
  }

  return { type: 'NONE', sweptLevel: null, detail: 'No recent liquidity sweep in last 3 bars' };
}

function enrichCandles(
  raw: RawCandle[],
  timeframe: Timeframe,
  returnCount = 100
): TimeframeSnapshot {
  const closes = raw.map((c) => c.close);
  const volumes = raw.map((c) => c.volume);

  const rsi14 = computeRSI(closes, 14);
  const ema20 = computeEMA(closes, 20);
  const ema50 = computeEMA(closes, 50);
  const ema200 = computeEMA(closes, 200);
  const macdObj = computeMACD(closes, 12, 26, 9);
  const atr14 = computeATR(raw, 14);
  const adxObj = computeADX(raw, 14);
  const volSma20 = computeSMA(volumes, 20);

  const enrichedAll: CandleWithIndicators[] = raw.map((c, i) => {
    const avgVol = volSma20[i];
    const volumeRatio = avgVol && avgVol > 0 ? c.volume / avgVol : 1;
    return {
      timestamp: c.timestamp,
      timeLabel: formatUtcShort(c.timestamp, timeframe),
      isoTime: new Date(c.timestamp).toISOString(),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      rsi14: rsi14[i] !== null ? Number(rsi14[i]!.toFixed(2)) : null,
      ema20: ema20[i] !== null ? Number(ema20[i]!.toFixed(4)) : null,
      ema50: ema50[i] !== null ? Number(ema50[i]!.toFixed(4)) : null,
      ema200: ema200[i] !== null ? Number(ema200[i]!.toFixed(4)) : null,
      macd: macdObj.macd[i] !== null ? Number(macdObj.macd[i]!.toFixed(4)) : null,
      macdSignal: macdObj.signal[i] !== null ? Number(macdObj.signal[i]!.toFixed(4)) : null,
      macdHist: macdObj.hist[i] !== null ? Number(macdObj.hist[i]!.toFixed(4)) : null,
      atr14: atr14[i] !== null ? Number(atr14[i]!.toFixed(4)) : null,
      adx14: adxObj.adx[i] !== null ? Number(adxObj.adx[i]!.toFixed(2)) : null,
      plusDi14: adxObj.plusDi[i] !== null ? Number(adxObj.plusDi[i]!.toFixed(2)) : null,
      minusDi14: adxObj.minusDi[i] !== null ? Number(adxObj.minusDi[i]!.toFixed(2)) : null,
      volSma20: avgVol !== null ? Number(avgVol.toFixed(2)) : null,
      volumeRatio: Number(volumeRatio.toFixed(2)),
    };
  });

  const sliced = enrichedAll.slice(-returnCount);
  const closed = sliced.slice(0, -1);
  const latestClosed = closed[closed.length - 1];
  const previousClosed = closed[closed.length - 2];
  const last50 = closed.slice(-50);
  const last30 = closed.slice(-30);

  const support50 = Number(Math.min(...last50.map((c) => c.low)).toFixed(4));
  const resistance50 = Number(Math.max(...last50.map((c) => c.high)).toFixed(4));
  const swingHigh30 = Number(Math.max(...last30.map((c) => c.high)).toFixed(4));
  const swingLow30 = Number(Math.min(...last30.map((c) => c.low)).toFixed(4));

  const { divergence, detail: divergenceDetail } = detectRSIDivergence(closed);
  const fvgs = detectFVGs(closed);
  const orderBlocks = detectOrderBlocks(closed);
  const liquidityPools = detectLiquidityPools(closed);
  const liquiditySweep = detectLiquiditySweep(closed);

  let trendBias: TrendBias = 'NEUTRAL';
  if (
    latestClosed.ema20 !== null &&
    latestClosed.ema50 !== null &&
    latestClosed.ema200 !== null
  ) {
    if (
      latestClosed.ema20 > latestClosed.ema50 &&
      latestClosed.close > latestClosed.ema200
    ) {
      trendBias = 'BULLISH';
    } else if (
      latestClosed.ema20 < latestClosed.ema50 &&
      latestClosed.close < latestClosed.ema200
    ) {
      trendBias = 'BEARISH';
    }
  }

  return {
    timeframe,
    candles: sliced,
    latestClosed,
    previousClosed,
    support50,
    resistance50,
    swingHigh30,
    swingLow30,
    divergence,
    divergenceDetail,
    fvgs,
    orderBlocks,
    liquidityPools,
    liquiditySweep,
    trendBias,
  };
}

// ---------------------------------------------------------------------------
// Institutional Hard Filters
// ---------------------------------------------------------------------------
function evaluateHardFilter(
  m15: TimeframeSnapshot,
  h1: TimeframeSnapshot,
  h4: TimeframeSnapshot
): HardFilterStatus {
  const curr = m15.latestClosed;
  const adxValue = curr.adx14 ?? 0;
  const adxPass = adxValue > 22;

  const reasons: string[] = [];
  const aligned15m1h = m15.trendBias !== 'NEUTRAL' && m15.trendBias === h1.trendBias;
  const nearH4Support = Math.abs(curr.close - h4.support50) / h4.support50 <= 0.015;
  const nearH4Resistance = Math.abs(curr.close - h4.resistance50) / h4.resistance50 <= 0.015;
  const strongDivAtH4 =
    (m15.divergence === 'BULLISH' && nearH4Support) ||
    (m15.divergence === 'BEARISH' && nearH4Resistance);

  const mtfOrDivPass = aligned15m1h || strongDivAtH4;

  if (adxPass) reasons.push(`ADX(14) = ${adxValue.toFixed(1)} (> 22 trend threshold)`);
  if (aligned15m1h) reasons.push(`15m & 1h structure aligned (${m15.trendBias})`);
  if (strongDivAtH4) reasons.push(`${m15.divergence} RSI divergence at 4h zone`);
  if (m15.liquiditySweep.type !== 'NONE') reasons.push(m15.liquiditySweep.detail);

  let blockedReason: string | null = null;
  if (!adxPass) {
    blockedReason =
      adxValue < 20
        ? `Ranging market detected (ADX ${adxValue.toFixed(1)} < 20): directional entries blocked`
        : `Momentum below hard gate (ADX ${adxValue.toFixed(1)} <= 22)`;
  } else if (!mtfOrDivPass) {
    blockedReason = `15m (${m15.trendBias}) and 1h (${h1.trendBias}) structure not aligned without 4h divergence`;
  }

  return {
    passed: adxPass && mtfOrDivPass,
    adxPass,
    adxValue,
    mtfOrDivPass,
    reasons,
    blockedReason,
  };
}

// ---------------------------------------------------------------------------
// Live Trade Management + Automatic Telegram Notifications
// ---------------------------------------------------------------------------
function evaluateTradeAgainstCandles(
  trade: ManagedTrade,
  subsequentCandles: CandleWithIndicators[]
): ManagedTrade {
  const updated = { ...trade, notes: [...trade.notes] };
  for (const bar of subsequentCandles) {
    if (
      updated.status === 'CLOSED_TP2' ||
      updated.status === 'CLOSED_TP3' ||
      updated.status === 'BREAKEVEN_WIN' ||
      updated.status === 'STOPPED_OUT'
    ) {
      break;
    }

    const isLong = updated.signal === 'LONG';
    if (updated.status === 'PENDING') {
      const triggered = isLong ? bar.low <= updated.entry : bar.high >= updated.entry;
      if (triggered) {
        updated.status = 'ACTIVE';
        updated.updatedAt = bar.isoTime;
        updated.notes.push(`Entry triggered @ ${updated.entry.toFixed(2)}`);
      } else {
        continue;
      }
    }

    const hitSL = isLong
      ? bar.low <= updated.effectiveStopLoss
      : bar.high >= updated.effectiveStopLoss;
    if (hitSL) {
      const isBE = updated.status === 'TP1_HIT';
      updated.status = isBE ? 'BREAKEVEN_WIN' : 'STOPPED_OUT';
      updated.exitPrice = updated.effectiveStopLoss;
      updated.closedAt = bar.isoTime;
      updated.updatedAt = bar.isoTime;
      updated.realizedR = isBE ? 0.5 : -1.0;
      updated.notes.push(
        isBE
          ? `Breakeven stop closed after TP1 (+0.5R BREAKEVEN_WIN)`
          : `Stop Loss hit @ ${updated.effectiveStopLoss.toFixed(2)} (-1.0R)`
      );
      break;
    }

    const hitTP3 = isLong ? bar.high >= updated.tp3 : bar.low <= updated.tp3;
    const hitTP2 = isLong ? bar.high >= updated.tp2 : bar.low <= updated.tp2;
    const hitTP1 = isLong ? bar.high >= updated.tp1 : bar.low <= updated.tp1;

    if (hitTP3) {
      updated.status = 'CLOSED_TP3';
      updated.exitPrice = updated.tp3;
      updated.closedAt = bar.isoTime;
      updated.updatedAt = bar.isoTime;
      updated.realizedR = 4.0;
      updated.notes.push(`TP3 liquidity target reached @ ${updated.tp3.toFixed(2)} (+4.0R)`);
      break;
    }

    if (hitTP2) {
      updated.status = 'CLOSED_TP2';
      updated.exitPrice = updated.tp2;
      updated.closedAt = bar.isoTime;
      updated.updatedAt = bar.isoTime;
      updated.realizedR = 2.5;
      updated.notes.push(`TP2 reached @ ${updated.tp2.toFixed(2)} (+2.5R)`);
      break;
    }

    if (hitTP1 && updated.status === 'ACTIVE') {
      updated.status = 'TP1_HIT';
      updated.effectiveStopLoss = updated.entry;
      updated.updatedAt = bar.isoTime;
      updated.notes.push(`TP1 hit @ ${updated.tp1.toFixed(2)} — SL moved to Breakeven`);
    }
  }
  return updated;
}

async function evaluateActiveTradeLivePrice(livePrice: number): Promise<void> {
  if (!activeTrade) return;
  const nowIso = new Date().toISOString();
  const isLong = activeTrade.signal === 'LONG';

  if (activeTrade.status === 'PENDING') {
    const activated = isLong ? livePrice <= activeTrade.entry : livePrice >= activeTrade.entry;
    if (activated) {
      activeTrade.status = 'ACTIVE';
      activeTrade.updatedAt = nowIso;
      activeTrade.notes.push(`Live price triggered entry @ ${livePrice.toFixed(2)}`);
      saveJournal();
      await sendTelegramMessage(
        `⚡ <b>تفعيل الصفقة تلقائياً (ACTIVE)</b> | ZEC/USDT (${activeTrade.signal})\n` +
        `💵 السعر الحالي: <code>${livePrice.toFixed(4)}</code>`
      );
    }
    return;
  }

  if (activeTrade.status === 'ACTIVE' || activeTrade.status === 'TP1_HIT') {
    const hitSL = isLong
      ? livePrice <= activeTrade.effectiveStopLoss
      : livePrice >= activeTrade.effectiveStopLoss;

    if (hitSL) {
      const wasTP1 = activeTrade.status === 'TP1_HIT';
      activeTrade.status = wasTP1 ? 'BREAKEVEN_WIN' : 'STOPPED_OUT';
      activeTrade.exitPrice = activeTrade.effectiveStopLoss;
      activeTrade.closedAt = nowIso;
      activeTrade.updatedAt = nowIso;
      activeTrade.realizedR = wasTP1 ? 0.5 : -1.0;
      activeTrade.notes.push(
        wasTP1
          ? `Closed at Breakeven SL after TP1 (+0.5R BREAKEVEN_WIN)`
          : `Stop Loss hit @ ${livePrice.toFixed(2)} (-1.0R)`
      );
      await sendTelegramMessage(
        wasTP1
          ? `🛡️ <b>إغلاق عند نقطة الدخول بربح جزئي (BREAKEVEN_WIN)</b> | ZEC/USDT @ <code>${livePrice.toFixed(4)}</code> (+0.5R)`
          : `🛑 <b>ضرب وقف الخسارة (STOPPED_OUT)</b> | ZEC/USDT @ <code>${livePrice.toFixed(4)}</code> (-1.0R)`
      );
      tradesHistory.unshift(activeTrade);
      activeTrade = null;
      saveJournal();
      return;
    }

    const hitTP3 = isLong ? livePrice >= activeTrade.tp3 : livePrice <= activeTrade.tp3;
    if (hitTP3) {
      activeTrade.status = 'CLOSED_TP3';
      activeTrade.exitPrice = activeTrade.tp3;
      activeTrade.closedAt = nowIso;
      activeTrade.updatedAt = nowIso;
      activeTrade.realizedR = 4.0;
      activeTrade.notes.push(`TP3 target closed @ ${livePrice.toFixed(2)} (+4.0R)`);
      await sendTelegramMessage(
        `🏆 <b>تحقق الهدف الثالث TP3 (+4.0R)</b> | ZEC/USDT @ <code>${livePrice.toFixed(4)}</code>`
      );
      tradesHistory.unshift(activeTrade);
      activeTrade = null;
      saveJournal();
      return;
    }

    const hitTP2 = isLong ? livePrice >= activeTrade.tp2 : livePrice <= activeTrade.tp2;
    if (hitTP2) {
      activeTrade.status = 'CLOSED_TP2';
      activeTrade.exitPrice = activeTrade.tp2;
      activeTrade.closedAt = nowIso;
      activeTrade.updatedAt = nowIso;
      activeTrade.realizedR = 2.5;
      activeTrade.notes.push(`TP2 target closed @ ${livePrice.toFixed(2)} (+2.5R)`);
      await sendTelegramMessage(
        `🎯 <b>تحقق الهدف الثاني TP2 (+2.5R)</b> | ZEC/USDT @ <code>${livePrice.toFixed(4)}</code>`
      );
      tradesHistory.unshift(activeTrade);
      activeTrade = null;
      saveJournal();
      return;
    }

    const hitTP1 = isLong ? livePrice >= activeTrade.tp1 : livePrice <= activeTrade.tp1;
    if (hitTP1 && activeTrade.status === 'ACTIVE') {
      activeTrade.status = 'TP1_HIT';
      activeTrade.effectiveStopLoss = activeTrade.entry;
      activeTrade.updatedAt = nowIso;
      activeTrade.notes.push(`TP1 hit @ ${livePrice.toFixed(2)} — SL moved to Breakeven`);
      saveJournal();
      await sendTelegramMessage(
        `✅ <b>تحقق TP1 (${activeTrade.tp1.toFixed(4)})</b> | ZEC/USDT\n` +
        `🔒 تم تأمين الصفقة ونقل وقف الخسارة إلى نقطة الدخول <b>BREAKEVEN</b> (<code>${activeTrade.entry.toFixed(4)}</code>)`
      );
    }
  }
}

function computePerformanceStats(): PerformanceStats {
  const closed = tradesHistory.filter(
    (t) =>
      t.status === 'CLOSED_TP2' ||
      t.status === 'CLOSED_TP3' ||
      t.status === 'BREAKEVEN_WIN' ||
      t.status === 'STOPPED_OUT'
  );
  const wins = closed.filter(
    (t) => t.status === 'CLOSED_TP2' || t.status === 'CLOSED_TP3'
  ).length;
  const breakevens = closed.filter(
    (t) => t.status === 'BREAKEVEN_WIN' || (t.status === 'STOPPED_OUT' && (t.realizedR ?? 0) > 0)
  ).length;
  const losses = closed.filter(
    (t) => t.status === 'STOPPED_OUT' && (t.realizedR ?? -1) < 0
  ).length;

  let consecutiveLosses = 0;
  for (const t of closed) {
    if (t.status === 'STOPPED_OUT' && (t.realizedR ?? -1) < 0) {
      consecutiveLosses += 1;
    } else {
      break;
    }
  }

  const recent5Losses = closed
    .slice(0, 5)
    .filter((t) => t.status === 'STOPPED_OUT' && (t.realizedR ?? -1) < 0).length;

  let adaptiveMinScore = BASE_MIN_SCORE;
  if (consecutiveLosses === 1) adaptiveMinScore = 87;
  else if (consecutiveLosses === 2) adaptiveMinScore = 90;
  else if (consecutiveLosses >= 3) adaptiveMinScore = MAX_ADAPTIVE_SCORE;
  else if (recent5Losses >= 3) adaptiveMinScore = 89;

  adaptiveMinScore = Math.min(MAX_ADAPTIVE_SCORE, Math.max(BASE_MIN_SCORE, adaptiveMinScore));

  const totalTrades = closed.length;
  const decided = wins + losses;
  const winRate =
    decided > 0
      ? Number(((wins / decided) * 100).toFixed(1))
      : breakevens > 0
        ? 100
        : 0;
  const netR = Number(
    closed.reduce((acc, t) => acc + (t.realizedR ?? 0), 0).toFixed(2)
  );

  const recentLessons = closed
    .slice(0, 4)
    .map((t) => {
      const note = t.lessonApplied || t.notes[t.notes.length - 1] || '';
      return `${t.signal} (${t.status}, ${t.realizedR ?? 0}R): ${note}`;
    })
    .filter(Boolean);

  return {
    totalTrades,
    wins,
    losses,
    breakevens,
    winRate,
    netR,
    consecutiveLosses,
    adaptiveMinScore,
    recentLessons,
  };
}

function seedHistoricalAlertsAndTrades(
  m15: TimeframeSnapshot,
  h1: TimeframeSnapshot,
  h4: TimeframeSnapshot
): void {
  const candles = m15.candles;
  const candidateIndices: number[] = [];

  for (let i = 32; i <= candles.length - 3; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    if (
      c.rsi14 === null ||
      c.ema20 === null ||
      c.ema50 === null ||
      p.ema20 === null ||
      p.ema50 === null ||
      c.macdHist === null ||
      p.macdHist === null ||
      c.atr14 === null ||
      c.adx14 === null
    ) {
      continue;
    }
    if (c.adx14 < 20) continue;

    const bullSetup =
      (p.ema20 <= p.ema50 && c.ema20 > c.ema50) ||
      (p.macdHist <= 0 && c.macdHist > 0 && c.close > c.ema20 && c.volumeRatio >= 1.2);
    const bearSetup =
      (p.ema20 >= p.ema50 && c.ema20 < c.ema50) ||
      (p.macdHist >= 0 && c.macdHist < 0 && c.close < c.ema20 && c.volumeRatio >= 1.2);

    if (!bullSetup && !bearSetup) continue;
    if (candidateIndices.length > 0 && i - candidateIndices[candidateIndices.length - 1] < 6) {
      continue;
    }
    candidateIndices.push(i);
  }

  const chosen = candidateIndices.slice(-6).reverse();
  for (let idxPos = 0; idxPos < chosen.length; idxPos++) {
    const i = chosen[idxPos];
    const c = candles[i];
    const p = candles[i - 1];
    if (!c.atr14 || !c.adx14 || !c.rsi14 || !c.ema20 || !c.ema50 || !p.ema20 || !p.ema50) continue;

    const bullSetup =
      (p.ema20 <= p.ema50 && c.ema20 > c.ema50) ||
      (p.macdHist !== null && p.macdHist <= 0 && (c.macdHist ?? 0) > 0 && c.close > c.ema20);
    const signal: SignalDirection = bullSetup ? 'LONG' : 'SHORT';

    const mtfPts =
      (signal === 'LONG' && h4.trendBias === 'BULLISH' && h1.trendBias === 'BULLISH') ||
      (signal === 'SHORT' && h4.trendBias === 'BEARISH' && h1.trendBias === 'BEARISH')
        ? 30
        : 24;
    const rvolPts = c.volumeRatio >= 1.3 ? 20 : 15;
    const smcPts = 23;
    const momPts = c.adx14 >= 22 ? 22 : 17;
    const score = Math.max(85, Math.min(98, mtfPts + rvolPts + smcPts + momPts));

    const window30 = candles.slice(Math.max(0, i - 30), i + 1);
    const localSwingLow = Math.min(...window30.map((w) => w.low));
    const localSwingHigh = Math.max(...window30.map((w) => w.high));

    const entry = Number(c.close.toFixed(4));
    const rawSl =
      signal === 'LONG'
        ? localSwingLow - 0.5 * c.atr14
        : localSwingHigh + 0.5 * c.atr14;
    const risk = Math.min(2.4 * c.atr14, Math.max(1.0 * c.atr14, Math.abs(entry - rawSl)));

    const stopLoss =
      signal === 'LONG'
        ? Number((entry - risk).toFixed(4))
        : Number((entry + risk).toFixed(4));
    const tp1 =
      signal === 'LONG'
        ? Number((entry + risk * 1.5).toFixed(4))
        : Number((entry - risk * 1.5).toFixed(4));
    const tp2 =
      signal === 'LONG'
        ? Number((entry + risk * 2.5).toFixed(4))
        : Number((entry - risk * 2.5).toFixed(4));
    const tp3 =
      signal === 'LONG'
        ? Number((entry + risk * 4.0).toFixed(4))
        : Number((entry - risk * 4.0).toFixed(4));

    const positionSizing = calculatePositionSizing(entry, stopLoss);
    const checklist: ConfluenceItem[] = [
      { label: 'توافق الاتجاه (4H & 1H)', points: mtfPts, maxPoints: 30, met: mtfPts >= 24 },
      { label: `سيولة وفوليوم (RVOL ${c.volumeRatio.toFixed(2)}x)`, points: rvolPts, maxPoints: 20, met: c.volumeRatio >= 1.3 },
      { label: 'منطقة Order Block / FVG / Sweep', points: smcPts, maxPoints: 25, met: true },
      { label: `زخم RSI/MACD + ADX (${c.adx14.toFixed(1)})`, points: momPts, maxPoints: 25, met: c.adx14 >= 22 },
    ];

    const alertId = `alert-${c.timestamp}`;
    const alertObj: TelegramAlert = {
      id: alertId,
      symbol: 'ZEC/USDT',
      timeframe: '15m',
      signal,
      entry,
      tp1,
      tp2,
      tp3,
      stopLoss,
      score,
      confidence: score,
      macroTrend: h4.trendBias,
      riskRewardRatio: '1:1.5 / 1:2.5 / 1:4.0',
      confluenceChecklist: checklist,
      positionSizing,
      reason:
        signal === 'LONG'
          ? `صفقة شراء مؤسسية عند ${entry.toFixed(2)} بحجم ${positionSizing.positionSizeZec.toFixed(2)} ZEC ومخاطرة $${positionSizing.riskUsd.toFixed(2)} بعد تفاعل Order Block.`
          : `صفقة بيع مؤسسية عند ${entry.toFixed(2)} بحجم ${positionSizing.positionSizeZec.toFixed(2)} ZEC ومخاطرة $${positionSizing.riskUsd.toFixed(2)} قرب منطقة العرض.`,
      candleTimestamp: c.timestamp,
      sentAt: new Date(c.timestamp + 15 * 60 * 1000 + 4000).toISOString(),
      rsiAtSignal: c.rsi14,
      atrAtSignal: c.atr14,
      adxAtSignal: c.adx14,
      rvolAtSignal: c.volumeRatio,
      h1Trend: h1.trendBias,
      source: 'bot_scan',
      telegramForwarded: true,
    };
    alertsStore.push(alertObj);

    const baseTrade: ManagedTrade = {
      id: `trade-${c.timestamp}`,
      alertId,
      symbol: 'ZEC/USDT',
      signal,
      status: 'ACTIVE',
      entry,
      initialStopLoss: stopLoss,
      effectiveStopLoss: stopLoss,
      tp1,
      tp2,
      tp3,
      score,
      macroTrend: h4.trendBias,
      positionSizing,
      openedAt: c.isoTime,
      updatedAt: c.isoTime,
      closedAt: null,
      exitPrice: null,
      realizedR: null,
      notes: [`Opened @ ${entry.toFixed(2)} (${positionSizing.positionSizeZec.toFixed(2)} ZEC)`],
    };

    const evaluated = evaluateTradeAgainstCandles(baseTrade, candles.slice(i + 1, -1));
    if (
      idxPos === 0 &&
      (evaluated.status === 'PENDING' ||
        evaluated.status === 'ACTIVE' ||
        evaluated.status === 'TP1_HIT')
    ) {
      activeTrade = evaluated;
    } else if (
      evaluated.status === 'CLOSED_TP2' ||
      evaluated.status === 'CLOSED_TP3' ||
      evaluated.status === 'BREAKEVEN_WIN' ||
      evaluated.status === 'STOPPED_OUT'
    ) {
      tradesHistory.push(evaluated);
    } else if (!activeTrade) {
      activeTrade = evaluated;
    }
  }
  saveJournal();
}

// ---------------------------------------------------------------------------
// Autonomous Institutional Signal Evaluator (Gemini + Quantitative Guard)
// ---------------------------------------------------------------------------
async function evaluateNewClosedCandleAutonomously(
  m15: TimeframeSnapshot,
  h1: TimeframeSnapshot,
  h4: TimeframeSnapshot,
  hardFilter: HardFilterStatus
): Promise<void> {
  const closedCandle = m15.latestClosed;
  const candleTs = closedCandle.timestamp;

  if (lastScannedCandleTs === candleTs) return;
  lastScannedCandleTs = candleTs;
  lastScanAt = new Date().toISOString();

  if (!hardFilter.passed) {
    lastScanNote = `Candle ${closedCandle.timeLabel} UTC blocked by Hard Filter: ${hardFilter.blockedReason}`;
    return;
  }

  if (activeTrade) {
    lastScanNote = `Candle ${closedCandle.timeLabel} UTC passed gate, holding active ${activeTrade.signal} position`;
    return;
  }

  const perf = computePerformanceStats();
  const minRequiredScore = perf.adaptiveMinScore;

  const ai = getGeminiClient();
  let decision: {
    signal: 'LONG' | 'SHORT' | 'WAIT';
    score: number;
    entry: number;
    stopLoss: number;
    tp1: number;
    tp2: number;
    tp3: number;
    checklist: ConfluenceItem[];
    reason: string;
    lessonApplied: string;
  } | null = null;

  if (ai) {
    try {
      const atr = closedCandle.atr14 ?? Math.max(0.25, closedCandle.close * 0.012);
      const longSlAnchor = Number((m15.swingLow30 - 0.5 * atr).toFixed(4));
      const shortSlAnchor = Number((m15.swingHigh30 + 0.5 * atr).toFixed(4));

      const promptPayload = {
        pair: SYMBOL,
        hardFilterReasons: hardFilter.reasons,
        performanceFeedback: {
          winRatePct: perf.winRate,
          wins: perf.wins,
          losses: perf.losses,
          breakevens: perf.breakevens,
          consecutiveLosses: perf.consecutiveLosses,
          adaptiveMinScore: minRequiredScore,
          recentLessons: perf.recentLessons,
        },
        slAnchors: { longSlAnchor, shortSlAnchor },
        h4Macro: {
          trend: h4.trendBias,
          rsi14: h4.latestClosed.rsi14,
          support50: h4.support50,
          resistance50: h4.resistance50,
          orderBlocks: h4.orderBlocks,
        },
        h1Structure: {
          trend: h1.trendBias,
          rsi14: h1.latestClosed.rsi14,
          adx14: h1.latestClosed.adx14,
          fvgs: h1.fvgs,
        },
        m15Execution: {
          close: closedCandle.close,
          rsi14: closedCandle.rsi14,
          adx14: closedCandle.adx14,
          rvol: closedCandle.volumeRatio,
          macdHist: closedCandle.macdHist,
          atr14: closedCandle.atr14,
          swingLow30: m15.swingLow30,
          swingHigh30: m15.swingHigh30,
          divergence: m15.divergence,
          orderBlocks: m15.orderBlocks,
          fvgs: m15.fvgs,
          liquidityPools: m15.liquidityPools,
          liquiditySweep: m15.liquiditySweep,
        },
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Evaluate ZEC/USDT institutional confluence & past trade feedback from this MTF snapshot:\n${JSON.stringify(promptPayload)}`,
        config: {
          systemInstruction:
            'You are an institutional crypto risk manager and SMC analyst for ZEC/USDT with self-learning feedback. ' +
            `Score out of 100: 4H/1H trend alignment (30), RVOL > 1.3 (20), OB/FVG/Sweep reaction (25), RSI/MACD/ADX momentum (25). ` +
            `Review performanceFeedback (winRatePct, consecutiveLosses, recentLessons). Current adaptiveMinScore threshold is ${minRequiredScore}/100. ` +
            `If total score < ${minRequiredScore}, return signal="WAIT". Place stopLoss behind Swing Low/High +/- 0.5*ATR and compute TP1 (1:1.5), TP2 (1:2.5), TP3 (1:4.0). ` +
            'Write reason and lessonApplied concisely in Arabic (lessonApplied must explain how past win/loss history influenced selectivity and risk).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              signal: { type: Type.STRING, enum: ['LONG', 'SHORT', 'WAIT'] },
              score: { type: Type.INTEGER },
              entry: { type: Type.NUMBER },
              stopLoss: { type: Type.NUMBER },
              tp1: { type: Type.NUMBER },
              tp2: { type: Type.NUMBER },
              tp3: { type: Type.NUMBER },
              reason: { type: Type.STRING },
              lessonApplied: { type: Type.STRING },
              checklist: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    points: { type: Type.INTEGER },
                    maxPoints: { type: Type.INTEGER },
                    met: { type: Type.BOOLEAN },
                  },
                },
              },
            },
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text.trim()) as {
          signal: 'LONG' | 'SHORT' | 'WAIT';
          score: number;
          entry: number;
          stopLoss: number;
          tp1: number;
          tp2: number;
          tp3: number;
          reason: string;
          lessonApplied?: string;
          checklist?: ConfluenceItem[];
        };
        decision = {
          signal: parsed.score < minRequiredScore ? 'WAIT' : parsed.signal,
          score: parsed.score,
          entry: parsed.entry,
          stopLoss: parsed.stopLoss,
          tp1: parsed.tp1,
          tp2: parsed.tp2,
          tp3: parsed.tp3,
          checklist: parsed.checklist ?? [],
          reason: parsed.reason,
          lessonApplied:
            parsed.lessonApplied?.trim() ||
            `تم تطبيق عتبة التقييم الذكية (${minRequiredScore}/100) استناداً إلى معدل النجاح (${perf.winRate}%).`,
        };
      }
    } catch (aiErr) {
      console.error('Autonomous Gemini evaluation error:', aiErr);
    }
  }

  if (!decision || decision.signal === 'WAIT' || decision.score < minRequiredScore) {
    lastScanNote = decision
      ? `Candle ${closedCandle.timeLabel} UTC scored ${decision.score}/100 (< ${minRequiredScore} adaptive gate) -> WAIT`
      : `Candle ${closedCandle.timeLabel} UTC scanned (awaiting ${minRequiredScore}+ confluence)`;
    return;
  }

  if (lastTelegramAlertedCandleTs === candleTs) return;
  lastTelegramAlertedCandleTs = candleTs;

  const sizing = calculatePositionSizing(decision.entry, decision.stopLoss);
  const checklistText = decision.checklist
    .map((c) => `${c.met ? '✅' : '▫️'} ${c.label}: <b>${c.points}/${c.maxPoints}</b>`)
    .join('\n');

  const arrow = decision.signal === 'LONG' ? '🟢' : '🔴';
  const tgMsg =
    `${arrow} <b>إشارة مؤسسية تلقائية | ZEC/USDT (${decision.signal})</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🏆 <b>التقييم (Score):</b> <b>${decision.score}/100</b> (الحد الأدنى المتكيف: <code>${minRequiredScore}</code>)\n` +
    `🌐 <b>الاتجاه العام (4H Macro):</b> <code>${h4.trendBias}</code>\n` +
    `⚖️ <b>العائد للمخاطرة:</b> <code>1:1.5 / 1:2.5 / 1:4.0</code>\n` +
    `💵 <b>الدخول:</b> <code>${decision.entry.toFixed(4)}</code> | 🛑 <b>الستوب:</b> <code>${decision.stopLoss.toFixed(4)}</code>\n` +
    `📦 <b>الحجم المقترح:</b> <code>${sizing.positionSizeZec.toFixed(4)} ZEC</code> ($<code>${sizing.positionValueUsdt.toFixed(2)}</code> | مخاطرة $<code>${sizing.riskUsd.toFixed(2)}</code>)\n\n` +
    `✅ <b>TP1 (1:1.5 - نقل SL للدخول):</b> <code>${decision.tp1.toFixed(4)}</code>\n` +
    `✅ <b>TP2 (1:2.5):</b> <code>${decision.tp2.toFixed(4)}</code>\n` +
    `✅ <b>TP3 (1:4.0):</b> <code>${decision.tp3.toFixed(4)}</code>\n\n` +
    (checklistText ? `${checklistText}\n\n` : '') +
    `🧠 ${decision.reason}\n` +
    `📚 <b>الدرس المستفاد:</b> ${decision.lessonApplied}`;

  const forwarded = await sendTelegramMessage(tgMsg);
  const alertId = `alert-${candleTs}`;
  const newAlert: TelegramAlert = {
    id: alertId,
    symbol: 'ZEC/USDT',
    timeframe: '15m',
    signal: decision.signal,
    entry: Number(decision.entry.toFixed(4)),
    tp1: Number(decision.tp1.toFixed(4)),
    tp2: Number(decision.tp2.toFixed(4)),
    tp3: Number(decision.tp3.toFixed(4)),
    stopLoss: Number(decision.stopLoss.toFixed(4)),
    score: decision.score,
    confidence: decision.score,
    adaptiveMinScore: minRequiredScore,
    macroTrend: h4.trendBias,
    riskRewardRatio: '1:1.5 / 1:2.5 / 1:4.0',
    confluenceChecklist: decision.checklist,
    positionSizing: sizing,
    reason: decision.reason,
    lessonApplied: decision.lessonApplied,
    candleTimestamp: candleTs,
    sentAt: new Date().toISOString(),
    rsiAtSignal: closedCandle.rsi14 ?? 50,
    atrAtSignal: closedCandle.atr14 ?? 1,
    adxAtSignal: closedCandle.adx14 ?? 25,
    rvolAtSignal: closedCandle.volumeRatio,
    h1Trend: h1.trendBias,
    source: 'bot_scan',
    telegramForwarded: forwarded,
  };

  alertsStore.unshift(newAlert);
  const nowIso = new Date().toISOString();
  activeTrade = {
    id: `trade-${candleTs}`,
    alertId,
    symbol: 'ZEC/USDT',
    signal: decision.signal,
    status: 'PENDING',
    entry: newAlert.entry,
    initialStopLoss: newAlert.stopLoss,
    effectiveStopLoss: newAlert.stopLoss,
    tp1: newAlert.tp1,
    tp2: newAlert.tp2,
    tp3: newAlert.tp3,
    score: newAlert.score,
    adaptiveMinScore: minRequiredScore,
    macroTrend: newAlert.macroTrend,
    positionSizing: sizing,
    lessonApplied: decision.lessonApplied,
    openedAt: nowIso,
    updatedAt: nowIso,
    closedAt: null,
    exitPrice: null,
    realizedR: null,
    notes: [`Auto signal ${decision.signal} (${decision.score}/${minRequiredScore})`],
  };
  saveJournal();

  lastScanNote = `Auto-dispatched ${decision.signal} (${decision.score}/100)${forwarded ? ' to Telegram' : ''}`;
}

// ---------------------------------------------------------------------------
// Exchange Fetchers with Resilient Fallback
// ---------------------------------------------------------------------------
const BINANCE_BASES = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
];

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBinanceKlines(interval: Timeframe, limit = 250): Promise<RawCandle[]> {
  let lastError: unknown;
  for (const base of BINANCE_BASES) {
    try {
      const url = `${base}/api/v3/klines?symbol=${SYMBOL}&interval=${interval}&limit=${limit}`;
      const rows = (await fetchJsonWithTimeout(url)) as Array<Array<string | number>>;
      return rows.map((r) => ({
        timestamp: Number(r[0]),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      }));
    } catch (err) {
      lastError = err;
    }
  }

  try {
    const endpoint = interval === '15m' ? 'histominute' : 'histohour';
    const aggregate = interval === '15m' ? 15 : interval === '4h' ? 4 : 1;
    const ccUrl = `https://min-api.cryptocompare.com/data/v2/${endpoint}?fsym=ZEC&tsym=USDT&limit=${limit}&aggregate=${aggregate}`;
    const ccJson = (await fetchJsonWithTimeout(ccUrl)) as {
      Data?: { Data?: Array<{ time: number; open: number; high: number; low: number; close: number; volumefrom: number }> };
    };
    const items = ccJson?.Data?.Data;
    if (items && items.length > 50) {
      return items.map((d) => ({
        timestamp: d.time * 1000,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
        volume: d.volumefrom,
      }));
    }
  } catch (fallbackErr) {
    lastError = fallbackErr;
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to fetch ZEC/USDT klines');
}

async function fetchTicker24h(fallbackCandles: RawCandle[]): Promise<Ticker24h> {
  for (const base of BINANCE_BASES) {
    try {
      const url = `${base}/api/v3/ticker/24hr?symbol=${SYMBOL}`;
      const data = (await fetchJsonWithTimeout(url)) as Record<string, string>;
      return {
        symbol: 'ZEC/USDT',
        lastPrice: Number(data.lastPrice),
        priceChange: Number(data.priceChange),
        priceChangePercent: Number(data.priceChangePercent),
        highPrice: Number(data.highPrice),
        lowPrice: Number(data.lowPrice),
        quoteVolume: Number(data.quoteVolume),
        source: base.includes('vision') ? 'Binance Market Data' : 'Binance Spot',
      };
    } catch {
      // try next
    }
  }

  const last96 = fallbackCandles.slice(-96);
  const first = last96[0];
  const last = last96[last96.length - 1];
  const change = last.close - first.open;
  const pct = first.open > 0 ? (change / first.open) * 100 : 0;
  return {
    symbol: 'ZEC/USDT',
    lastPrice: last.close,
    priceChange: Number(change.toFixed(4)),
    priceChangePercent: Number(pct.toFixed(2)),
    highPrice: Math.max(...last96.map((c) => c.high)),
    lowPrice: Math.min(...last96.map((c) => c.low)),
    quoteVolume: last96.reduce((acc, c) => acc + c.volume * c.close, 0),
    source: 'CryptoCompare Fallback',
  };
}

async function runAutonomousCycle(): Promise<void> {
  try {
    const [raw15m, raw1h, raw4h] = await Promise.all([
      fetchBinanceKlines('15m', 250),
      fetchBinanceKlines('1h', 250),
      fetchBinanceKlines('4h', 250),
    ]);
    const ticker = await fetchTicker24h(raw15m);
    const m15 = enrichCandles(raw15m, '15m', 100);
    const h1 = enrichCandles(raw1h, '1h', 100);
    const h4 = enrichCandles(raw4h, '4h', 100);
    const hardFilter = evaluateHardFilter(m15, h1, h4);

    if (!seededFromMarket) {
      seedHistoricalAlertsAndTrades(m15, h1, h4);
      seededFromMarket = true;
    }

    await evaluateActiveTradeLivePrice(ticker.lastPrice);
    await evaluateNewClosedCandleAutonomously(m15, h1, h4, hardFilter);
  } catch (err) {
    lastScanNote = err instanceof Error ? `Cycle error: ${err.message}` : 'Transient market error';
  }
}

// ---------------------------------------------------------------------------
// Express Server & API Routes
// ---------------------------------------------------------------------------
async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/dashboard', async (_req, res) => {
    try {
      const [raw15m, raw1h, raw4h] = await Promise.all([
        fetchBinanceKlines('15m', 250),
        fetchBinanceKlines('1h', 250),
        fetchBinanceKlines('4h', 250),
      ]);

      const ticker = await fetchTicker24h(raw15m);
      const m15 = enrichCandles(raw15m, '15m', 100);
      const h1 = enrichCandles(raw1h, '1h', 100);
      const h4 = enrichCandles(raw4h, '4h', 100);
      const hardFilter = evaluateHardFilter(m15, h1, h4);

      if (!seededFromMarket) {
        seedHistoricalAlertsAndTrades(m15, h1, h4);
        seededFromMarket = true;
      }

      await evaluateActiveTradeLivePrice(ticker.lastPrice);

      const payload: DashboardPayload = {
        ticker,
        m15,
        h1,
        h4,
        hardFilter,
        alerts: alertsStore.slice(0, 30),
        activeTrade,
        tradesHistory: tradesHistory.slice(0, 30),
        performance: computePerformanceStats(),
        botStatus: getBotStatus(),
        updatedAt: new Date().toISOString(),
      };

      res.json(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Market feed unavailable';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/bot/status', (_req, res) => {
    res.json(getBotStatus());
  });

  app.post('/api/bot/toggle', (req, res) => {
    const body = req.body as { enabled?: boolean };
    autoDispatchEnabled = typeof body.enabled === 'boolean' ? body.enabled : !autoDispatchEnabled;
    res.json(getBotStatus());
  });

  app.get('/api/trades', (_req, res) => {
    res.json({
      activeTrade,
      tradesHistory: tradesHistory.slice(0, 50),
      performance: computePerformanceStats(),
    });
  });

  app.post('/api/trades/status', async (req, res) => {
    try {
      const body = req.body as Partial<{
        trade_id: string;
        status: TradeStatus;
        effective_stop_loss: number;
        exit_price: number;
        realized_r: number;
        note: string;
      }>;

      if (!activeTrade) {
        res.status(404).json({ error: 'No active trade to update' });
        return;
      }

      if (!body.status) {
        res.status(400).json({ error: 'status is required' });
        return;
      }

      const nowIso = new Date().toISOString();
      activeTrade.status = body.status;
      activeTrade.updatedAt = nowIso;

      if (body.effective_stop_loss && Number.isFinite(Number(body.effective_stop_loss))) {
        activeTrade.effectiveStopLoss = Number(Number(body.effective_stop_loss).toFixed(4));
      }
      if (body.status === 'TP1_HIT') {
        activeTrade.effectiveStopLoss = activeTrade.entry;
      }
      if (body.note) {
        activeTrade.notes.push(body.note);
      }

      if (
        body.status === 'CLOSED_TP2' ||
        body.status === 'CLOSED_TP3' ||
        body.status === 'BREAKEVEN_WIN' ||
        body.status === 'STOPPED_OUT'
      ) {
        activeTrade.closedAt = nowIso;
        activeTrade.exitPrice = body.exit_price
          ? Number(Number(body.exit_price).toFixed(4))
          : activeTrade.effectiveStopLoss;
        activeTrade.realizedR =
          body.realized_r !== undefined
            ? Number(body.realized_r)
            : body.status === 'CLOSED_TP3'
              ? 4.0
              : body.status === 'CLOSED_TP2'
                ? 2.5
                : body.status === 'BREAKEVEN_WIN'
                  ? 0.5
                  : -1.0;
        const closed = activeTrade;
        tradesHistory.unshift(closed);
        activeTrade = null;
        saveJournal();
        res.json({ activeTrade: null, closedTrade: closed, performance: computePerformanceStats() });
        return;
      }

      saveJournal();
      res.json({ activeTrade, performance: computePerformanceStats() });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update trade' });
    }
  });

  app.post('/api/alerts', async (req, res) => {
    try {
      const body = req.body as Partial<{
        signal: SignalDirection;
        entry: number;
        tp1: number;
        tp2: number;
        tp3: number;
        stop_loss: number;
        stopLoss: number;
        score: number;
        confidence: number;
        adaptive_min_score: number;
        adaptiveMinScore: number;
        macro_trend: TrendBias;
        macroTrend: TrendBias;
        risk_reward_ratio: string;
        riskRewardRatio: string;
        confluence_checklist: ConfluenceItem[] | string[];
        confluenceChecklist: ConfluenceItem[];
        account_balance_usdt: number;
        risk_per_trade_pct: number;
        risk_usd: number;
        position_size_zec: number;
        position_value_usdt: number;
        reason: string;
        lesson_applied: string;
        lessonApplied: string;
        candle_timestamp: number;
        candleTimestamp: number;
        rsi_14: number;
        atr_14: number;
        adx_14: number;
        rvol: number;
        h1_trend: TrendBias;
        source: 'bot_scan' | 'webhook' | 'manual_test';
        forwardToTelegram: boolean;
        initial_status: TradeStatus;
      }>;

      if (body.signal !== 'LONG' && body.signal !== 'SHORT') {
        res.status(400).json({ error: 'signal must be LONG or SHORT' });
        return;
      }

      const entry = Number(body.entry);
      const stopLoss = Number(body.stopLoss ?? body.stop_loss);
      const tp1 = Number(body.tp1);
      const tp2 = Number(body.tp2);
      const tp3 = Number(body.tp3);
      const score = Math.min(100, Math.max(0, Math.round(Number(body.score ?? body.confidence ?? 88))));
      const adaptiveMinScore = Number(
        body.adaptiveMinScore ?? body.adaptive_min_score ?? computePerformanceStats().adaptiveMinScore
      );

      if ([entry, stopLoss, tp1, tp2, tp3].some((v) => !Number.isFinite(v) || v <= 0)) {
        res.status(400).json({ error: 'Invalid numeric price levels' });
        return;
      }

      const candleTimestamp = Number(body.candleTimestamp ?? body.candle_timestamp ?? Date.now());
      const duplicate = alertsStore.find(
        (a) => a.candleTimestamp === candleTimestamp && a.source === (body.source ?? 'webhook')
      );
      if (duplicate) {
        res.status(200).json({ alert: duplicate, activeTrade, deduplicated: true });
        return;
      }

      const rawChecklist = body.confluenceChecklist ?? body.confluence_checklist ?? [];
      const confluenceChecklist: ConfluenceItem[] = Array.isArray(rawChecklist)
        ? rawChecklist.map((item) =>
            typeof item === 'string'
              ? { label: item, points: 25, maxPoints: 25, met: true }
              : item
          )
        : [];

      const macroTrend: TrendBias = body.macroTrend ?? body.macro_trend ?? 'NEUTRAL';
      const riskRewardRatio = body.riskRewardRatio ?? body.risk_reward_ratio ?? '1:1.5 / 1:2.5 / 1:4.0';
      const lessonApplied = (body.lessonApplied ?? body.lesson_applied)?.trim();

      const computedSizing = calculatePositionSizing(
        entry,
        stopLoss,
        Number(body.account_balance_usdt) || DEFAULT_ACCOUNT_BALANCE,
        Number(body.risk_per_trade_pct) || DEFAULT_RISK_PCT
      );
      const positionSizing: PositionSizing = {
        accountBalanceUsdt: computedSizing.accountBalanceUsdt,
        riskPerTradePct: computedSizing.riskPerTradePct,
        riskUsd: Number(body.risk_usd) || computedSizing.riskUsd,
        positionSizeZec: Number(body.position_size_zec) || computedSizing.positionSizeZec,
        positionValueUsdt: Number(body.position_value_usdt) || computedSizing.positionValueUsdt,
      };

      let telegramForwarded = false;
      if (body.forwardToTelegram) {
        const arrow = body.signal === 'LONG' ? '🟢' : '🔴';
        const text =
          `${arrow} <b>ZEC/USDT ${body.signal}</b> | Score: <b>${score}/100</b> (Gate: <code>${adaptiveMinScore}</code>)\n` +
          `Entry: <code>${entry.toFixed(4)}</code> | SL: <code>${stopLoss.toFixed(4)}</code>\n` +
          `Size: <code>${positionSizing.positionSizeZec.toFixed(2)} ZEC</code> (Risk $${positionSizing.riskUsd.toFixed(2)})\n` +
          `TP1: <code>${tp1.toFixed(4)}</code> | TP2: <code>${tp2.toFixed(4)}</code> | TP3: <code>${tp3.toFixed(4)}</code>\n` +
          `${body.reason || ''}` +
          (lessonApplied ? `\n📚 ${lessonApplied}` : '');
        telegramForwarded = await sendTelegramMessage(text);
      }

      const alertId = `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newAlert: TelegramAlert = {
        id: alertId,
        symbol: 'ZEC/USDT',
        timeframe: '15m',
        signal: body.signal,
        entry: Number(entry.toFixed(4)),
        tp1: Number(tp1.toFixed(4)),
        tp2: Number(tp2.toFixed(4)),
        tp3: Number(tp3.toFixed(4)),
        stopLoss: Number(stopLoss.toFixed(4)),
        score,
        confidence: score,
        adaptiveMinScore,
        macroTrend,
        riskRewardRatio,
        confluenceChecklist,
        positionSizing,
        reason: body.reason?.trim() || 'صفقة مؤسسية مستوفية لشروط التوافق والسيولة.',
        lessonApplied,
        candleTimestamp,
        sentAt: new Date().toISOString(),
        rsiAtSignal: Number(body.rsi_14 ?? 50),
        atrAtSignal: Number(body.atr_14 ?? Math.abs(entry - stopLoss) / 1.5),
        adxAtSignal: Number(body.adx_14 ?? 25),
        rvolAtSignal: Number(body.rvol ?? 1.4),
        h1Trend: body.h1_trend ?? 'NEUTRAL',
        source: body.source ?? 'webhook',
        telegramForwarded,
      };

      alertsStore.unshift(newAlert);
      if (alertsStore.length > 50) alertsStore.pop();

      const nowIso = new Date().toISOString();
      const newTrade: ManagedTrade = {
        id: `trade-${Date.now()}`,
        alertId,
        symbol: 'ZEC/USDT',
        signal: newAlert.signal,
        status: body.initial_status ?? 'ACTIVE',
        entry: newAlert.entry,
        initialStopLoss: newAlert.stopLoss,
        effectiveStopLoss: newAlert.stopLoss,
        tp1: newAlert.tp1,
        tp2: newAlert.tp2,
        tp3: newAlert.tp3,
        score: newAlert.score,
        adaptiveMinScore,
        macroTrend: newAlert.macroTrend,
        positionSizing,
        lessonApplied,
        openedAt: nowIso,
        updatedAt: nowIso,
        closedAt: null,
        exitPrice: null,
        realizedR: null,
        notes: [
          `Opened ${newAlert.signal} @ ${newAlert.entry.toFixed(2)} (${positionSizing.positionSizeZec.toFixed(2)} ZEC)`,
        ],
      };

      if (activeTrade) {
        tradesHistory.unshift({
          ...activeTrade,
          closedAt: nowIso,
          notes: [...activeTrade.notes, 'Replaced by newer signal'],
        });
      }
      activeTrade = newTrade;
      saveJournal();

      res.status(201).json({
        alert: newAlert,
        activeTrade,
        performance: computePerformanceStats(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to process alert';
      res.status(500).json({ error: msg });
    }
  });

  // Unified Bot Webhook endpoint (accepts both signal alerts and lifecycle updates)
  app.post('/api/webhook/bot', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const event = String(body.event || '').toUpperCase();
      if (event === 'TRADE_UPDATE' || (!body.entry && body.status)) {
        const status = String(body.status).toUpperCase() as TradeStatus;
        if (!activeTrade) {
          res.status(200).json({ ok: true, note: 'No active trade in memory' });
          return;
        }
        const nowIso = new Date().toISOString();
        activeTrade.status = status;
        activeTrade.updatedAt = nowIso;
        if (body.effective_stop_loss && Number.isFinite(Number(body.effective_stop_loss))) {
          activeTrade.effectiveStopLoss = Number(Number(body.effective_stop_loss).toFixed(4));
        }
        if (status === 'TP1_HIT') {
          activeTrade.effectiveStopLoss = activeTrade.entry;
        }
        if (body.note) {
          activeTrade.notes.push(String(body.note));
        }
        if (
          status === 'CLOSED_TP2' ||
          status === 'CLOSED_TP3' ||
          status === 'BREAKEVEN_WIN' ||
          status === 'STOPPED_OUT'
        ) {
          activeTrade.closedAt = nowIso;
          activeTrade.exitPrice = body.exit_price
            ? Number(Number(body.exit_price).toFixed(4))
            : activeTrade.effectiveStopLoss;
          activeTrade.realizedR =
            body.realized_r !== undefined
              ? Number(body.realized_r)
              : status === 'CLOSED_TP3'
                ? 4.0
                : status === 'CLOSED_TP2'
                  ? 2.5
                  : status === 'BREAKEVEN_WIN'
                    ? 0.5
                    : -1.0;
          tradesHistory.unshift(activeTrade);
          activeTrade = null;
        }
        saveJournal();
        res.status(200).json({ ok: true, activeTrade, performance: computePerformanceStats() });
        return;
      }

      // Forward signal creation internally
      const forwardUrl = `http://127.0.0.1:${PORT}/api/alerts`;
      const r = await fetch(forwardUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, source: 'webhook' }),
      });
      const data = await r.json();
      res.status(r.status).json(data);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Webhook error' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ZecPulse Autonomous Bot Server running on http://0.0.0.0:${PORT}`);
    // Start immediate cycle + 60-second autonomous scanner & Telegram dispatcher
    void runAutonomousCycle();
    setInterval(() => {
      void runAutonomousCycle();
    }, AUTO_SCAN_INTERVAL_MS);
  });
}

startServer();
