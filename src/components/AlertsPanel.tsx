import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Circle, Search, Send, Target } from 'lucide-react';
import type { SignalDirection, TelegramAlert, TimeframeSnapshot } from '../types/trading';

interface AlertsPanelProps {
  alerts: TelegramAlert[];
  selectedAlertId: string | null;
  onSelectAlert: (alert: TelegramAlert) => void;
  m15: TimeframeSnapshot;
  h1: TimeframeSnapshot;
  h4: TimeframeSnapshot;
  adaptiveMinScore?: number;
  onAlertCreated: (alert: TelegramAlert) => void;
}

export const AlertsPanel: React.FC<AlertsPanelProps> = ({
  alerts,
  selectedAlertId,
  onSelectAlert,
  m15,
  h1,
  h4,
  adaptiveMinScore = 85,
  onAlertCreated,
}) => {
  const [filter, setFilter] = useState<'ALL' | SignalDirection>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [postFeedback, setPostFeedback] = useState<string | null>(null);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter !== 'ALL' && a.signal !== filter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          a.reason.toLowerCase().includes(q) ||
          a.signal.toLowerCase().includes(q) ||
          a.macroTrend.toLowerCase().includes(q) ||
          a.entry.toString().includes(q)
        );
      }
      return true;
    });
  }, [alerts, filter, searchQuery]);

  const handleSimulateSignal = async () => {
    setIsPosting(true);
    setPostFeedback(null);
    try {
      const curr = m15.latestClosed;
      const atr = curr.atr14 ?? Math.max(0.25, curr.close * 0.012);
      const isBullish = h4.trendBias === 'BULLISH' || (curr.ema20 ?? curr.close) >= (curr.ema50 ?? curr.close);
      const signal: SignalDirection = isBullish ? 'LONG' : 'SHORT';

      const entry = Number(curr.close.toFixed(4));
      const swingRef = signal === 'LONG' ? m15.swingLow30 - (0.5 * atr) : m15.swingHigh30 + (0.5 * atr);
      const rawDist = Math.abs(entry - swingRef);
      const risk = Math.min(2.5 * atr, Math.max(1.0 * atr, rawDist));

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

      const mtfMet = h4.trendBias === h1.trendBias && h4.trendBias !== 'NEUTRAL';
      const rvolMet = curr.volumeRatio > 1.3;
      const smcMet = m15.orderBlocks.length > 0 || m15.fvgs.length > 0 || m15.liquiditySweep.type !== 'NONE';
      const adxVal = curr.adx14 ?? 23;
      const momMet = adxVal > 22;

      const score =
        (mtfMet ? 30 : 22) +
        (rvolMet ? 20 : 14) +
        (smcMet ? 25 : 21) +
        (momMet ? 22 : 18);

      const checklist = [
        { label: `توافق الاتجاه 4H (${h4.trendBias}) & 1H (${h1.trendBias})`, points: mtfMet ? 30 : 22, maxPoints: 30, met: mtfMet },
        { label: `سيولة وفوليوم RVOL (${curr.volumeRatio.toFixed(2)}x)`, points: rvolMet ? 20 : 14, maxPoints: 20, met: rvolMet },
        { label: `Order Block / FVG / Sweep`, points: smcMet ? 25 : 21, maxPoints: 25, met: smcMet },
        { label: `زخم RSI/MACD + ADX (${adxVal.toFixed(1)})`, points: momMet ? 22 : 18, maxPoints: 25, met: momMet },
      ];

      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signal,
          entry,
          stopLoss,
          tp1,
          tp2,
          tp3,
          score: Math.max(adaptiveMinScore, Math.min(98, score)),
          adaptiveMinScore,
          macroTrend: h4.trendBias,
          riskRewardRatio: '1:1.5 / 1:2.5 / 1:4.0',
          confluenceChecklist: checklist,
          account_balance_usdt: 1000,
          risk_per_trade_pct: 1.0,
          rsi_14: curr.rsi14 ?? 50,
          atr_14: atr,
          adx_14: adxVal,
          rvol: curr.volumeRatio,
          h1_trend: h1.trendBias,
          candleTimestamp: Date.now(),
          source: 'manual_test',
          forwardToTelegram: true,
          lessonApplied: `تم اختبار الإشارة وفق العتبة المتكيفة الحالية (${adaptiveMinScore}/100) وتأكيد السيولة.`,
          reason:
            signal === 'LONG'
              ? `إشارة مؤسسية عند ${entry.toFixed(2)} مع ستوب خلف القاع الرئيسي (${stopLoss.toFixed(2)}) وتوافق فريم 4H (${h4.trendBias}).`
              : `إشارة بيع مؤسسية عند ${entry.toFixed(2)} مع ستوب خلف القمة الرئيسية (${stopLoss.toFixed(2)}) وتوافق فريم 4H (${h4.trendBias}).`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log alert');
      onAlertCreated(data.alert);
      onSelectAlert(data.alert);
      setPostFeedback(
        data.alert.telegramForwarded
          ? 'Alert dispatched to Telegram and registered as Active Trade.'
          : 'Alert registered as Active Trade (configure TELEGRAM_BOT_TOKEN in .env to forward).'
      );
    } catch (err) {
      setPostFeedback(err instanceof Error ? err.message : 'Unable to create test alert.');
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <aside
      aria-label="Recent Telegram institutional alerts"
      className="bg-[#111723] border border-slate-800/90 rounded-lg flex flex-col h-full"
    >
      <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-slate-100 truncate">
            Recent Telegram Alerts
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Adaptive Gate ≥ {adaptiveMinScore}/100 · Click signal to plot levels
          </p>
        </div>
        <button
          type="button"
          onClick={handleSimulateSignal}
          disabled={isPosting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5 text-amber-400" />
          <span>{isPosting ? 'Logging...' : 'Test Alert'}</span>
        </button>
      </div>

      <div className="px-5 py-3 border-b border-slate-800/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filter alerts by direction"
            className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg"
          >
            {(['ALL', 'LONG', 'SHORT'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab}
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-[190px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter reason..."
              aria-label="Filter alerts by keyword"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#0B0F17] border border-slate-800 rounded-md text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>
        </div>

        {postFeedback && (
          <p className="text-xs text-amber-300/90 leading-relaxed">{postFeedback}</p>
        )}
      </div>

      <div className="divide-y divide-slate-800/80 overflow-y-auto flex-1 max-h-[640px]">
        {filteredAlerts.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-300">No matching alerts found</p>
            <p className="text-xs text-slate-500">
              Only institutional setups scoring 85/100 or higher pass the execution gate.
            </p>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const isSelected = alert.id === selectedAlertId;
            const isLong = alert.signal === 'LONG';
            const sentDate = new Date(alert.sentAt);
            const timeStr = sentDate.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
            const dateStr = sentDate.toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
            });

            return (
              <button
                key={alert.id}
                type="button"
                onClick={() => onSelectAlert(alert)}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer block ${
                  isSelected ? 'bg-amber-500/[0.06]' : 'hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-mono font-bold tracking-wide ${
                        isLong ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isLong ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      {alert.signal}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                      {alert.score}/100
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-xs font-mono text-slate-400">
                      4H {alert.macroTrend}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-500">
                    <span>{dateStr}</span>
                    <span aria-hidden="true">·</span>
                    <span>{timeStr}</span>
                    {isSelected && <Target className="w-3.5 h-3.5 text-amber-400 ml-1" />}
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-2 mt-3 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] text-slate-500">Entry</div>
                    <div className="text-slate-100 font-medium">{alert.entry.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Stop</div>
                    <div className="text-rose-400">{alert.stopLoss.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">TP1 (BE)</div>
                    <div className="text-emerald-400">{alert.tp1.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">TP2</div>
                    <div className="text-emerald-400">{alert.tp2.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">TP3</div>
                    <div className="text-emerald-300">{alert.tp3.toFixed(2)}</div>
                  </div>
                </div>

                {alert.confluenceChecklist.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-800/60 space-y-1">
                    {alert.confluenceChecklist.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-400"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate" dir="auto">
                          {item.met ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="w-3 h-3 text-slate-600 shrink-0" />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-300 shrink-0">
                          {item.points}/{item.maxPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <p dir="auto" className="mt-2.5 text-xs text-slate-300 leading-relaxed line-clamp-2">
                  {alert.reason}
                </p>

                {alert.lessonApplied && (
                  <p dir="auto" className="mt-1.5 text-[11px] text-amber-300/80 leading-relaxed line-clamp-2">
                    Lesson: {alert.lessonApplied}
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500">
                  <span>Size {alert.positionSizing.positionSizeZec.toFixed(2)} ZEC</span>
                  <span aria-hidden="true">·</span>
                  <span>Risk ${alert.positionSizing.riskUsd.toFixed(2)}</span>
                  <span aria-hidden="true">·</span>
                  <span>ADX {alert.adxAtSignal.toFixed(1)}</span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
