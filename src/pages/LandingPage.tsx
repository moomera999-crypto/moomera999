import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import heroImage from '../assets/images/hero_zecpulse_terminal_1797801665101.jpg';
import { useAuth } from '../context/AuthContext';
import { SUBSCRIPTION_PLANS, type PlanId } from '../lib/validation';
import type { DashboardPayload } from '../types/trading';
import type { AppRoute } from './PublicLayout';

interface LandingPageProps {
  onNavigate: (route: AppRoute, options?: { plan?: PlanId }) => void;
}

const CAPABILITIES = [
  {
    num: '01',
    title: 'رادار التقاطع بين Spot و Futures',
    body: 'مقارنة لحظية لتدفقات السيولة الفورية مع العقود المفتوحة Open Interest ومعدلات التمويل لكشف التجميع أو التوزيع قبل الحركة السعرية.',
  },
  {
    num: '02',
    title: 'مصفوفة مؤشرات SMC متعددة الفريمات',
    body: 'تحليل متكامل لفريمات 15m و 1H و 4H و 1D يشمل مناطق Order Blocks و FVG وسحب السيولة ومؤشرات ADX و RSI و VWAP.',
  },
  {
    num: '03',
    title: 'وضع السكالب السريع مع ضبط شفاف',
    body: 'تحكم مباشر في الحد الأدنى للنقاط ونسبة المخاطرة لكل صفقة، مع فحص يدوي فوري وقائمة عوائق توضح المسافة الفعلية لمنطقة الدخول.',
  },
  {
    num: '04',
    title: 'مختبر تقييم وصفي مستقل (Shadow Quality)',
    body: 'تتبع منضبط لأداء الملاحظات الخفية في الذاكرة مع فصل كامل بين صفقات Spot و Futures وعرض فجوات البيانات وتأثير العمولات والانزلاق.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [live, setLive] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/dashboard')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: DashboardPayload | null) => {
        if (mounted && json) setLive(json);
      })
      .catch(() => {
        // Public landing works gracefully even if telemetry fetch is temporarily delayed
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="border-b border-slate-800/80">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-12 pb-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-slate-400">
                تحليل مؤسسي لزوج ZEC/USDT · Spot &amp; Futures
              </p>
              <h1 className="text-[clamp(2.1rem,4vw,3.4rem)] font-bold leading-[1.2] tracking-tight text-slate-50 [text-wrap:balance]">
                اقرأ هيكل السوق قبل اتخاذ قرار الدخول
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                تجمع ZecPulse بيانات Binance الفورية والآجلة ومناطق السيولة في لوحة واحدة دقيقة،
                مع إدارة مخاطرة واضحة وتنبيهات Telegram وتقييم وصفي مستمر لجودة الإعدادات.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{user ? 'افتح لوحة التداول' : 'ابدأ الآن مجاناً'}</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-5 py-3 rounded-md border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  استعراض اللوحة الحية
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[260px] lg:h-full rounded-lg overflow-hidden border border-slate-800/90 bg-gradient-to-br from-[#111723] via-[#0E131D] to-[#0B0F17]">
                <img
                  src={heroImage}
                  alt="تصور معماري لسيولة السوق والشموع السعرية في منصة ZecPulse"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17]/70 via-transparent to-transparent pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Adjacent Live Telemetry Proof Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border border-slate-800/90 rounded-lg divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-800/80 bg-[#111723]">
            <div className="p-4 sm:p-5 space-y-1">
              <div className="text-xs text-slate-400">سعر ZEC/USDT الفوري</div>
              <div dir="ltr" className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-50 text-right">
                {live ? `$${live.ticker.lastPrice.toFixed(2)}` : '—'}
              </div>
              <div
                dir="ltr"
                className={`text-xs font-mono tabular-nums text-right ${
                  !live
                    ? 'text-slate-500'
                    : live.ticker.priceChangePercent >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                }`}
              >
                {live
                  ? `${live.ticker.priceChangePercent >= 0 ? '+' : ''}${live.ticker.priceChangePercent.toFixed(2)}% (24h)`
                  : 'قيد التحديث'}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-1">
              <div className="text-xs text-slate-400">حالة الرادار الحالية</div>
              <div dir="ltr" className="font-mono text-xl sm:text-2xl font-bold text-amber-300 text-right">
                {live ? live.zecRadar.opportunityState : '—'}
              </div>
              <div className="text-xs text-slate-400">
                {live ? live.behaviorIntelligence.regime.replace(/_/g, ' ') : 'مراقبة لحظية'}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-1">
              <div className="text-xs text-slate-400">الاتجاه العام 4H / 1D</div>
              <div dir="ltr" className="font-mono text-lg sm:text-xl font-bold text-slate-100 text-right">
                {live ? `${live.h4.trendBias.slice(0, 4)} / ${live.d1.trendBias.slice(0, 4)}` : '—'}
              </div>
              <div className="text-xs text-slate-400">
                {live ? `BTC 1H: ${live.marketIntelligence.btcTrend1h}` : 'تحقق متعدد الفريمات'}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-1">
              <div className="text-xs text-slate-400">عتبة الفلتر النشطة</div>
              <div dir="ltr" className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-50 text-right">
                {live ? `${live.performance.adaptiveMinScore}/100` : '70/100'}
              </div>
              <div className="text-xs text-slate-400">
                {live
                  ? `وضع ${live.botStatus.tradeMode ?? 'FAST'} · مخاطرة ${live.performance.effectiveRiskPct.toFixed(2)}%`
                  : 'تكيّف تلقائي مع التذبذب'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities — Asymmetric Editorial Grid */}
      <section className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 [text-wrap:balance]">
              أدوات مصممة للانضباط التحليلي وليس للتخمين
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              تعتمد المنصة على بيانات فعلية من السوق الفوري والعقود الآجلة مع فصل واضح بين
              الملاحظات الوصفية وشروط التنفيذ الصارمة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="text-sm font-medium text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
          >
            تعرّف على منهجية المنصة ←
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {CAPABILITIES.map((cap, idx) => (
            <div
              key={cap.num}
              className={`bg-[#111723] border border-slate-800/90 rounded-lg p-6 sm:p-7 space-y-3 ${
                idx === 0 || idx === 3 ? 'md:col-span-7' : 'md:col-span-5'
              }`}
            >
              <div dir="ltr" className="text-xs font-mono text-amber-400 w-fit">
                {cap.num}.
              </div>
              <h3 className="text-lg font-semibold text-slate-100">{cap.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{cap.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Subscription Plans Preview */}
      <section className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-10">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 [text-wrap:balance]">
            باقات الاشتراك
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            أنشئ حسابك واحفظ خطتك وإعدادات التداول مباشرة في قاعدة بيانات Firebase. يمكنك التبديل
            بين الباقات في أي وقت.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {SUBSCRIPTION_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`bg-[#111723] rounded-lg p-6 flex flex-col justify-between gap-6 border ${
                plan.recommended ? 'border-amber-500/50' : 'border-slate-800/90'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    {plan.nameEn}
                    {plan.recommended ? ' · الأكثر اختياراً' : ''}
                  </div>
                  <h3 className="text-xl font-bold text-slate-50">{plan.nameAr}</h3>
                </div>

                <div dir="ltr" className="flex items-baseline gap-1.5 font-mono tabular-nums justify-end">
                  <span className="text-3xl font-bold text-slate-50">${plan.monthlyPriceUsd}</span>
                  <span className="text-xs text-slate-400">/ شهر</span>
                </div>

                <p className="text-sm text-slate-400 leading-relaxed">{plan.summaryAr}</p>

                <ul className="space-y-2.5 pt-2 border-t border-slate-800/80 text-sm text-slate-300">
                  {plan.featuresAr.map((feat) => (
                    <li key={feat} className="leading-snug">
                      • {feat}
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('auth', { plan: plan.id })}
                className={`w-full py-2.5 px-4 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
                  plan.recommended
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                {plan.monthlyPriceUsd === 0 ? 'إنشاء حساب مجاني' : `اختر باقة ${plan.nameAr}`}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-8 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-bold text-slate-50">جاهز لمراقبة ZEC/USDT بوضوح أكبر؟</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              سجّل دخولك عبر Google أو البريد الإلكتروني لحفظ تفضيلات الوضع السريع والباقة المختارة
              داخل حسابك الآمن.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-6 py-3 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              تسجيل الدخول أو الاشتراك
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="px-5 py-3 rounded-md border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              تواصل معنا
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
