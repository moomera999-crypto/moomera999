import React from 'react';
import type { HardFilterStatus, TimeframeSnapshot } from '../types/trading';

interface IndicatorMatrixProps {
  m15: TimeframeSnapshot;
  h1: TimeframeSnapshot;
  h4: TimeframeSnapshot;
  hardFilter: HardFilterStatus;
}

export const IndicatorMatrix: React.FC<IndicatorMatrixProps> = ({
  m15,
  h1,
  h4,
  hardFilter,
}) => {
  const c15 = m15.latestClosed;
  const c1h = h1.latestClosed;
  const c4h = h4.latestClosed;

  const formatObSummary = (snap: TimeframeSnapshot) => {
    if (snap.orderBlocks.length === 0) return 'None active';
    return snap.orderBlocks
      .map((ob) => `${ob.type === 'BULLISH' ? 'Bull' : 'Bear'} ${ob.low.toFixed(1)}–${ob.high.toFixed(1)}`)
      .join(' · ');
  };

  const formatPoolSummary = (snap: TimeframeSnapshot) => {
    if (snap.liquidityPools.length === 0) return 'No EQH/EQL';
    return snap.liquidityPools.map((p) => `${p.type} ${p.price.toFixed(1)}`).join(' · ');
  };

  const rows = [
    {
      metric: 'Trend Structure (EMA 20/50/200)',
      v15: m15.trendBias,
      v1h: h1.trendBias,
      v4h: h4.trendBias,
      note:
        m15.trendBias === h1.trendBias && h1.trendBias === h4.trendBias
          ? 'Full 3-Frame Alignment'
          : m15.trendBias === h1.trendBias
            ? '15m / 1h Aligned'
            : 'Divergent Structure',
    },
    {
      metric: 'ADX (14) Trend Strength',
      v15: c15.adx14 !== null ? c15.adx14.toFixed(2) : '—',
      v1h: c1h.adx14 !== null ? c1h.adx14.toFixed(2) : '—',
      v4h: c4h.adx14 !== null ? c4h.adx14.toFixed(2) : '—',
      note:
        (c15.adx14 ?? 0) < 20
          ? 'Ranging (< 20 Blocked)'
          : (c15.adx14 ?? 0) > 22
            ? 'Active Trend (> 22)'
            : 'Transition (20–22)',
    },
    {
      metric: 'Relative Volume (RVOL vs 20)',
      v15: `${c15.volumeRatio.toFixed(2)}x`,
      v1h: `${c1h.volumeRatio.toFixed(2)}x`,
      v4h: `${c4h.volumeRatio.toFixed(2)}x`,
      note: c15.volumeRatio > 1.3 ? 'High Institutional Flow' : 'Normal Liquidity',
    },
    {
      metric: 'RSI (14) & Divergence',
      v15: c15.rsi14 !== null ? c15.rsi14.toFixed(2) : '—',
      v1h: c1h.rsi14 !== null ? c1h.rsi14.toFixed(2) : '—',
      v4h: c4h.rsi14 !== null ? c4h.rsi14.toFixed(2) : '—',
      note: m15.divergence !== 'NONE' ? `${m15.divergence} Divergence` : 'No 15m Divergence',
    },
    {
      metric: 'Order Blocks (Bullish / Bearish)',
      v15: `${m15.orderBlocks.length} active`,
      v1h: `${h1.orderBlocks.length} active`,
      v4h: `${h4.orderBlocks.length} active`,
      note: formatObSummary(m15),
    },
    {
      metric: 'Equal Highs / Lows (50-Bar Pool)',
      v15: `${m15.liquidityPools.length} pools`,
      v1h: `${h1.liquidityPools.length} pools`,
      v4h: `${h4.liquidityPools.length} pools`,
      note: formatPoolSummary(m15),
    },
    {
      metric: 'Liquidity Sweep (Last 3 Bars)',
      v15: m15.liquiditySweep.type === 'NONE' ? 'None' : m15.liquiditySweep.type.replace('_SWEEP', ''),
      v1h: h1.liquiditySweep.type === 'NONE' ? 'None' : h1.liquiditySweep.type.replace('_SWEEP', ''),
      v4h: h4.liquiditySweep.type === 'NONE' ? 'None' : h4.liquiditySweep.type.replace('_SWEEP', ''),
      note: m15.liquiditySweep.detail,
    },
    {
      metric: 'Active Unmitigated FVG Zones',
      v15: `${m15.fvgs.length} active`,
      v1h: `${h1.fvgs.length} active`,
      v4h: `${h4.fvgs.length} active`,
      note:
        m15.fvgs[0]
          ? `Latest 15m ${m15.fvgs[0].type} (${m15.fvgs[0].low.toFixed(2)}–${m15.fvgs[0].high.toFixed(2)})`
          : 'No Unfilled 15m FVG',
    },
  ];

  return (
    <section
      aria-label="Multi-timeframe institutional SMC matrix"
      className="bg-[#111723] border border-slate-800/90 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-slate-100">
            Institutional SMC & MTF Matrix (15m · 1h · 4h)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Order Blocks, Equal Highs/Lows liquidity pools, Liquidity Sweeps, FVG imbalances, and ADX trend filters
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-300">
          Hard Filter Gate:{' '}
          <span className={hardFilter.passed ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
            {hardFilter.passed ? 'PASSED (AI Ready)' : 'BLOCKED (API Saved)'}
          </span>
        </div>
      </div>

      <div
        className={`px-5 py-2.5 border-b border-slate-800/80 text-xs flex flex-wrap items-center gap-x-3 gap-y-1 ${
          hardFilter.passed
            ? 'bg-emerald-500/[0.06] text-emerald-200'
            : 'bg-rose-500/[0.06] text-rose-200'
        }`}
      >
        <span className="font-semibold">
          {hardFilter.passed ? 'Confluence Gate Met:' : 'Gate Blocked:'}
        </span>
        {hardFilter.passed ? (
          hardFilter.reasons.map((r, idx) => (
            <React.Fragment key={r}>
              {idx > 0 && <span className="text-slate-600" aria-hidden="true">·</span>}
              <span>{r}</span>
            </React.Fragment>
          ))
        ) : (
          <span>{hardFilter.blockedReason}</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800/80 text-xs text-slate-400 bg-[#0D131E]">
              <th className="py-2.5 px-5 font-medium">SMC / Technical Factor</th>
              <th className="py-2.5 px-4 font-medium text-right">15m Sniper</th>
              <th className="py-2.5 px-4 font-medium text-right">1h Structure</th>
              <th className="py-2.5 px-4 font-medium text-right">4h Macro</th>
              <th className="py-2.5 px-5 font-medium text-right">Confluence Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-xs">
            {rows.map((r) => (
              <tr key={r.metric} className="hover:bg-slate-800/30 transition-colors h-10">
                <td className="py-2.5 px-5 text-slate-200 font-medium whitespace-nowrap">
                  {r.metric}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                  {r.v15}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {r.v1h}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                  {r.v4h}
                </td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-400 max-w-[340px] truncate">
                  {r.note}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
