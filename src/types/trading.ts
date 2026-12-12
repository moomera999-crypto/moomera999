export type Timeframe = '15m' | '1h' | '4h';
export type SignalDirection = 'LONG' | 'SHORT';
export type TrendBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type DivergenceType = 'BULLISH' | 'BEARISH' | 'NONE';

export type TradeStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'TP1_HIT'
  | 'CLOSED_TP2'
  | 'CLOSED_TP3'
  | 'BREAKEVEN_WIN'
  | 'STOPPED_OUT';

export interface FairValueGap {
  type: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  timestamp: number;
  timeLabel: string;
  mitigated: boolean;
}

export interface OrderBlock {
  type: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  timestamp: number;
  timeLabel: string;
  mitigated: boolean;
}

export interface LiquidityPool {
  type: 'EQH' | 'EQL';
  price: number;
  touches: number;
}

export interface LiquiditySweep {
  type: 'BULLISH_SWEEP' | 'BEARISH_SWEEP' | 'NONE';
  sweptLevel: number | null;
  detail: string;
}

export interface CandleWithIndicators {
  timestamp: number;
  timeLabel: string;
  isoTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  atr14: number | null;
  adx14: number | null;
  plusDi14: number | null;
  minusDi14: number | null;
  volSma20: number | null;
  volumeRatio: number;
}

export interface TimeframeSnapshot {
  timeframe: Timeframe;
  candles: CandleWithIndicators[];
  latestClosed: CandleWithIndicators;
  previousClosed: CandleWithIndicators;
  support50: number;
  resistance50: number;
  swingHigh30: number;
  swingLow30: number;
  divergence: DivergenceType;
  divergenceDetail: string;
  fvgs: FairValueGap[];
  orderBlocks: OrderBlock[];
  liquidityPools: LiquidityPool[];
  liquiditySweep: LiquiditySweep;
  trendBias: TrendBias;
}

export interface Ticker24h {
  symbol: string;
  lastPrice: number;
  priceChange: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  quoteVolume: number;
  source: string;
}

export interface HardFilterStatus {
  passed: boolean;
  adxPass: boolean;
  adxValue: number;
  mtfOrDivPass: boolean;
  reasons: string[];
  blockedReason: string | null;
}

export interface ConfluenceItem {
  label: string;
  points: number;
  maxPoints: number;
  met: boolean;
}

export interface PositionSizing {
  accountBalanceUsdt: number;
  riskPerTradePct: number;
  riskUsd: number;
  positionSizeZec: number;
  positionValueUsdt: number;
}

export interface TelegramAlert {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  signal: SignalDirection;
  entry: number;
  tp1: number;
  tp2: number;
  tp3: number;
  stopLoss: number;
  score: number;
  confidence: number;
  macroTrend: TrendBias;
  riskRewardRatio: string;
  confluenceChecklist: ConfluenceItem[];
  positionSizing: PositionSizing;
  reason: string;
  lessonApplied?: string;
  adaptiveMinScore?: number;
  candleTimestamp: number;
  sentAt: string;
  rsiAtSignal: number;
  atrAtSignal: number;
  adxAtSignal: number;
  rvolAtSignal: number;
  h1Trend: TrendBias;
  source: 'bot_scan' | 'webhook' | 'manual_test';
  telegramForwarded: boolean;
}

export interface ManagedTrade {
  id: string;
  alertId: string;
  symbol: string;
  signal: SignalDirection;
  status: TradeStatus;
  entry: number;
  initialStopLoss: number;
  effectiveStopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  score: number;
  adaptiveMinScore?: number;
  macroTrend: TrendBias;
  positionSizing: PositionSizing;
  lessonApplied?: string;
  openedAt: string;
  updatedAt: string;
  closedAt: string | null;
  exitPrice: number | null;
  realizedR: number | null;
  notes: string[];
}

export interface PerformanceStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  netR: number;
  consecutiveLosses: number;
  adaptiveMinScore: number;
  recentLessons: string[];
}

export interface BotAutomationStatus {
  autoDispatchEnabled: boolean;
  telegramConfigured: boolean;
  geminiConfigured: boolean;
  adaptiveMinScore: number;
  lastScanAt: string | null;
  lastTelegramSentAt: string | null;
  lastScanNote: string;
}

export interface DashboardPayload {
  ticker: Ticker24h;
  m15: TimeframeSnapshot;
  h1: TimeframeSnapshot;
  h4: TimeframeSnapshot;
  hardFilter: HardFilterStatus;
  alerts: TelegramAlert[];
  activeTrade: ManagedTrade | null;
  tradesHistory: ManagedTrade[];
  performance: PerformanceStats;
  botStatus: BotAutomationStatus;
  updatedAt: string;
}
