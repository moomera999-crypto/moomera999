import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Code2,
  LayoutDashboard,
  Menu,
  RefreshCw,
  X,
} from 'lucide-react';
import { ActiveTradeCard } from './components/ActiveTradeCard';
import { AlertsPanel } from './components/AlertsPanel';
import { BotWebhookView } from './components/BotWebhookView';
import { IndicatorMatrix } from './components/IndicatorMatrix';
import { ZecChartSuite } from './components/ZecChartSuite';
import type {
  DashboardPayload,
  TelegramAlert,
  Timeframe,
} from './types/trading';

type NavSection = 'overview' | 'indicators' | 'alerts' | 'webhook';

export default function App() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [selectedAlert, setSelectedAlert] = useState<TelegramAlert | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadDashboard = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to fetch market telemetry');
      setData(json as DashboardPayload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to market data server');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      loadDashboard(false);
    }, 15000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadDashboard]);

  const handleAlertCreated = (newAlert: TelegramAlert) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        alerts: [newAlert, ...prev.alerts.filter((a) => a.id !== newAlert.id)],
      };
    });
    loadDashboard(false);
  };

  const handleToggleAutoDispatch = async () => {
    try {
      const res = await fetch('/api/bot/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !(data?.botStatus.autoDispatchEnabled ?? true) }),
      });
      if (res.ok) {
        const nextStatus = await res.json();
        setData((prev) => (prev ? { ...prev, botStatus: nextStatus } : prev));
      }
    } catch {
      // ignore transient error
    }
  };

  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Trading Desk', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'indicators', label: 'SMC & MTF Matrix', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'alerts', label: 'Telegram Alerts', icon: <Bell className="w-4 h-4" /> },
    { id: 'webhook', label: 'Bot Integration', icon: <Code2 className="w-4 h-4" /> },
  ];

  const activeSnapshot = data
    ? timeframe === '15m'
      ? data.m15
      : timeframe === '1h'
        ? data.h1
        : data.h4
    : null;

  const c15 = data?.m15.latestClosed;
  const c1h = data?.h1.latestClosed;
  const c4h = data?.h4.latestClosed;

  const adxValue = c15?.adx14 ?? null;
  const adxStateLabel =
    adxValue === null
      ? 'Calculating'
      : adxValue < 20
        ? 'Ranging (< 20)'
        : adxValue > 22
          ? 'Trending (> 22)'
          : 'Weak (20–22)';

  const rsiValue = c15?.rsi14 ?? null;
  const rsiLabel =
    rsiValue === null
      ? 'Calculating'
      : rsiValue <= 35
        ? 'Oversold Watch'
        : rsiValue >= 65
          ? 'Overbought Watch'
          : 'Neutral';

  const sectionTitleMap: Record<NavSection, string> = {
    overview: 'Institutional SMC Desk',
    indicators: 'SMC & MTF Matrix',
    alerts: 'Telegram Alerts',
    webhook: 'Bot Integration',
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800/80">
        <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          ZecPulse
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Dashboard sections" className="px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveNav(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-slate-800/90 text-amber-400'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {data && (
        <div className="mt-auto px-5 py-5 border-t border-slate-800/80 space-y-3 text-xs">
          <div className="font-medium text-slate-300">SMC & Account Context</div>
          <div className="divide-y divide-slate-800/70 font-mono tabular-nums">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">4h Macro</span>
              <span
                className={
                  data.h4.trendBias === 'BULLISH'
                    ? 'text-emerald-400'
                    : data.h4.trendBias === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-slate-300'
                }
              >
                {data.h4.trendBias}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">15m Sweep</span>
              <span className="text-amber-300">
                {data.m15.liquiditySweep.type === 'NONE'
                  ? 'None'
                  : data.m15.liquiditySweep.type.replace('_SWEEP', '')}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Order Blocks</span>
              <span className="text-slate-200">{data.m15.orderBlocks.length} active</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Win Rate</span>
              <span className="text-emerald-400">{data.performance.winRate.toFixed(1)}%</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Adaptive Gate</span>
              <span
                className={
                  data.performance.adaptiveMinScore > 85 ? 'text-amber-300' : 'text-slate-200'
                }
              >
                {data.performance.adaptiveMinScore}/100
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Hard Gate</span>
              <span className={data.hardFilter.passed ? 'text-emerald-400' : 'text-rose-400'}>
                {data.hardFilter.passed ? 'OPEN' : 'BLOCKED'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Auto Telegram</span>
              <button
                type="button"
                onClick={handleToggleAutoDispatch}
                className={`cursor-pointer font-mono ${
                  !data.botStatus.telegramConfigured
                    ? 'text-amber-300'
                    : data.botStatus.autoDispatchEnabled
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                }`}
              >
                {!data.botStatus.telegramConfigured
                  ? 'SET SECRETS'
                  : data.botStatus.autoDispatchEnabled
                    ? 'ACTIVE'
                    : 'PAUSED'}
              </button>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 leading-relaxed">
            {data.botStatus.lastScanNote}
          </div>
          <div className="text-[11px] text-slate-500">Feed: {data.ticker.source}</div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex">
      <aside className="hidden lg:block w-[248px] shrink-0 bg-[#0E131D] border-r border-slate-800/80 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-[260px] bg-[#0E131D] border-r border-slate-800 h-full">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0B0F17]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">ZEC/USDT</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-[family-name:var(--font-display)] font-semibold text-slate-100 truncate">
                {sectionTitleMap[activeNav]}
              </span>
              {data && (
                <>
                  <span className="text-slate-600 hidden md:inline" aria-hidden="true">·</span>
                  <span className="text-xs font-mono tabular-nums text-slate-400 hidden md:inline">
                    4H Macro: {data.h4.trendBias}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoRefresh
                  ? 'bg-slate-800/80 border-slate-700 text-slate-200'
                  : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {autoRefresh ? 'Auto 15s On' : 'Auto Off'}
            </button>
            <button
              type="button"
              onClick={() => loadDashboard(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {error && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-rose-200">
                  Market Data Connection Interrupted
                </p>
                <p className="text-xs text-rose-300/80 mt-0.5">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => loadDashboard(true)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-rose-500 text-white hover:bg-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry Feed
              </button>
            </div>
          )}

          {loading && !data ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="h-28 bg-[#111723] border border-slate-800/90 rounded-lg" />
                ))}
              </div>
              <div className="h-44 bg-[#111723] border border-slate-800/90 rounded-lg" />
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <div className="xl:col-span-8 h-[560px] bg-[#111723] border border-slate-800/90 rounded-lg" />
                <div className="xl:col-span-4 h-[560px] bg-[#111723] border border-slate-800/90 rounded-lg" />
              </div>
            </div>
          ) : null}

          {data && activeSnapshot && (
            <>
              {/* 4-Column KPI Strip */}
              <section
                aria-label="Institutional ZEC/USDT telemetry metrics"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
              >
                <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>ZEC / USDT Spot</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        data.ticker.priceChangePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {data.ticker.priceChangePercent >= 0 ? '+' : ''}
                      {data.ticker.priceChangePercent.toFixed(2)}% (24h)
                    </span>
                  </div>
                  <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-50">
                    ${data.ticker.lastPrice.toFixed(2)}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                    <span>4H {data.h4.trendBias}</span>
                    <span aria-hidden="true">·</span>
                    <span>1H {data.h1.trendBias}</span>
                  </div>
                </div>

                <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>ADX (14) & RVOL</span>
                    <span
                      className={`font-medium ${
                        (adxValue ?? 0) > 22
                          ? 'text-emerald-400'
                          : (adxValue ?? 0) < 20
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {adxStateLabel}
                    </span>
                  </div>
                  <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-50">
                    {adxValue !== null ? adxValue.toFixed(1) : '—'}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                    <span>RVOL {c15 ? `${c15.volumeRatio.toFixed(2)}x` : '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Gate &gt; 22 ADX</span>
                  </div>
                </div>

                <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>RSI (14) & Divergence</span>
                    <span
                      className={`font-medium ${
                        data.m15.divergence === 'BULLISH'
                          ? 'text-emerald-400'
                          : data.m15.divergence === 'BEARISH'
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {data.m15.divergence !== 'NONE' ? `${data.m15.divergence} Div` : rsiLabel}
                    </span>
                  </div>
                  <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-50">
                    {rsiValue !== null ? rsiValue.toFixed(2) : '—'}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                    <span>1H {c1h?.rsi14?.toFixed(1) ?? '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>4H {c4h?.rsi14?.toFixed(1) ?? '—'}</span>
                  </div>
                </div>

                <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>SMC Liquidity & Gate</span>
                    <span
                      className={`font-medium inline-flex items-center gap-1 ${
                        data.hardFilter.passed ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      <Activity className="w-3.5 h-3.5" />
                      {data.hardFilter.passed ? 'Gate Open' : 'Gate Blocked'}
                    </span>
                  </div>
                  <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-50">
                    {data.m15.orderBlocks.length} OB · {data.m15.fvgs.length} FVG
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                    <span>EQH/L {data.m15.liquidityPools.length}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Sweep{' '}
                      {data.m15.liquiditySweep.type === 'NONE'
                        ? 'None'
                        : data.m15.liquiditySweep.type.replace('_SWEEP', '')}
                    </span>
                  </div>
                </div>
              </section>

              {/* Active Trade, Position Sizing & Win Rate Summary */}
              {(activeNav === 'overview' || activeNav === 'alerts') && (
                <ActiveTradeCard
                  activeTrade={data.activeTrade}
                  tradesHistory={data.tradesHistory}
                  performance={data.performance}
                  livePrice={data.ticker.lastPrice}
                  selectedAlert={selectedAlert}
                  onTradeUpdated={() => loadDashboard(true)}
                />
              )}

              {activeNav === 'overview' && (
                <>
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                    <div className="xl:col-span-8">
                      <ZecChartSuite
                        snapshot={activeSnapshot}
                        activeTimeframe={timeframe}
                        onTimeframeChange={setTimeframe}
                        selectedAlert={selectedAlert}
                        onClearAlert={() => setSelectedAlert(null)}
                      />
                    </div>
                    <div className="xl:col-span-4">
                      <AlertsPanel
                        alerts={data.alerts}
                        selectedAlertId={selectedAlert?.id ?? null}
                        onSelectAlert={(alert) =>
                          setSelectedAlert((curr) => (curr?.id === alert.id ? null : alert))
                        }
                        m15={data.m15}
                        h1={data.h1}
                        h4={data.h4}
                        adaptiveMinScore={data.performance.adaptiveMinScore}
                        onAlertCreated={handleAlertCreated}
                      />
                    </div>
                  </div>

                  <IndicatorMatrix
                    m15={data.m15}
                    h1={data.h1}
                    h4={data.h4}
                    hardFilter={data.hardFilter}
                  />
                </>
              )}

              {activeNav === 'indicators' && (
                <div className="space-y-6">
                  <IndicatorMatrix
                    m15={data.m15}
                    h1={data.h1}
                    h4={data.h4}
                    hardFilter={data.hardFilter}
                  />
                  <ZecChartSuite
                    snapshot={activeSnapshot}
                    activeTimeframe={timeframe}
                    onTimeframeChange={setTimeframe}
                    selectedAlert={selectedAlert}
                    onClearAlert={() => setSelectedAlert(null)}
                  />
                </div>
              )}

              {activeNav === 'alerts' && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  <div className="xl:col-span-5">
                    <AlertsPanel
                      alerts={data.alerts}
                      selectedAlertId={selectedAlert?.id ?? null}
                      onSelectAlert={(alert) =>
                        setSelectedAlert((curr) => (curr?.id === alert.id ? null : alert))
                      }
                      m15={data.m15}
                      h1={data.h1}
                      h4={data.h4}
                      adaptiveMinScore={data.performance.adaptiveMinScore}
                      onAlertCreated={handleAlertCreated}
                    />
                  </div>
                  <div className="xl:col-span-7">
                    <ZecChartSuite
                      snapshot={activeSnapshot}
                      activeTimeframe={timeframe}
                      onTimeframeChange={setTimeframe}
                      selectedAlert={selectedAlert}
                      onClearAlert={() => setSelectedAlert(null)}
                    />
                  </div>
                </div>
              )}

              {activeNav === 'webhook' && <BotWebhookView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
