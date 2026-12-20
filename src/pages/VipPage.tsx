import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Clock, Crown, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  computeVipPriceUsd,
  formatRemainingCountdown,
  VIP_PLANS,
  type VipPlanId,
} from '../lib/validation';
import type { AppRoute } from './PublicLayout';

interface VipPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const VipPage: React.FC<VipPageProps> = ({ onNavigate }) => {
  const { user, profile, siteSettings, access } = useAuth();
  const [durationDays, setDurationDays] = useState<30 | 90 | 365>(30);
  const [submittingPlan, setSubmittingPlan] = useState<VipPlanId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const walletBalance = profile?.walletBalanceUsd ?? 0;

  const handleSubscribe = async (planId: VipPlanId) => {
    setError(null);
    setNotice(null);

    if (!user) {
      onNavigate('auth');
      return;
    }

    const priceUsd = computeVipPriceUsd(planId, durationDays, siteSettings);
    const paymentSource = walletBalance >= priceUsd ? 'WALLET_BALANCE' : 'DIRECT_DEPOSIT';

    setSubmittingPlan(planId);
    try {
      await addDoc(collection(db, 'vipRequests'), {
        uid: user.uid,
        email: user.email || '',
        userName: (profile?.displayName || user.displayName || 'Trader').slice(0, 100),
        planId,
        durationDays,
        priceUsd,
        paymentSource,
        reference:
          paymentSource === 'WALLET_BALANCE'
            ? `WALLET-${Date.now()}`
            : 'PENDING-DEPOSIT',
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (paymentSource === 'WALLET_BALANCE') {
        setNotice(
          `تم إرسال طلب تفعيل ${VIP_PLANS.find((p) => p.id === planId)?.nameAr} من رصيد المحفظة ($${priceUsd}). سيقوم الأدمن بالتفعيل فوراً.`
        );
      } else {
        setNotice(
          `تم تسجيل طلب اشتراك ${VIP_PLANS.find((p) => p.id === planId)?.nameAr} بقيمة $${priceUsd}. يرجى إتمام الإيداع لإسراع التفعيل.`
        );
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'vipRequests');
      } catch {
        setError('تعذّر تسجيل طلب الاشتراك حالياً. يرجى المحاولة لاحقاً.');
      }
    } finally {
      setSubmittingPlan(null);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      {/* Header + 24h Trial Status Banner */}
      <header className="space-y-4">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs text-slate-400">عضوية VIP · ZecPulse</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-50">
            اشتراكات VIP للوصول الكامل المستمر
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            يحصل كل عضو جديد على أول <strong className="text-slate-200">{siteSettings.trialHours} ساعة مجاناً</strong>{' '}
            بصلاحيات كاملة. بعد انتهاء الفترة المجانية يلزم تفعيل إحدى باقات VIP للاستمرار في استخدام
            لوحة التداول الحية.
          </p>
        </div>

        {/* Live Trial / VIP Banner */}
        <div
          className={`rounded-lg p-5 border flex flex-wrap items-center justify-between gap-4 ${
            access.mode === 'EXPIRED'
              ? 'bg-rose-500/10 border-rose-500/35'
              : access.mode === 'VIP' || access.mode === 'ADMIN'
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-[#111723] border-slate-800/90'
          }`}
        >
          <div className="flex items-center gap-3">
            {access.mode === 'VIP' || access.mode === 'ADMIN' ? (
              <Crown className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <Clock className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-slate-100">
                {access.mode === 'GUEST' && 'سجّل الآن واحصل على 24 ساعة تجربة مجانية فوراً'}
                {access.mode === 'TRIAL' && 'أنت حالياً ضمن الفترة التجريبية المجانية (24 ساعة)'}
                {access.mode === 'VIP' && `عضوية VIP نشطة (${VIP_PLANS.find((p) => p.id === access.vipPlan)?.nameAr})`}
                {access.mode === 'ADMIN' && 'حساب مدير المنصة — وصول كامل مفتوح'}
                {access.mode === 'EXPIRED' && 'انتهت الفترة المجانية (24 ساعة) — فعّل باقة VIP للمتابعة'}
                {access.mode === 'BANNED' && 'تم إيقاف هذا الحساب مؤقتاً. تواصل مع الدعم الفني.'}
              </div>
              {user && (
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <Wallet className="w-3.5 h-3.5" />
                  <span>رصيد المحفظة المتاح: ${walletBalance.toFixed(2)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {(access.mode === 'TRIAL' || access.mode === 'VIP') && (
              <div dir="ltr" className="font-mono tabular-nums text-lg font-bold text-amber-300">
                {formatRemainingCountdown(access.remainingMs)}
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate(user ? 'deposit' : 'auth')}
              className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {user ? 'إيداع رصيد' : 'إنشاء حساب مجاني'}
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="px-4 py-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-md bg-emerald-500/10 border border-emerald-500/35 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Duration Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-slate-100">اختر مدة الاشتراك</h2>
        <div className="inline-flex items-center p-1 bg-[#111723] border border-slate-800 rounded-md text-xs">
          {[
            { days: 30 as const, label: '30 يوم' },
            { days: 90 as const, label: '90 يوم (-10%)' },
            { days: 365 as const, label: 'سنة (-20%)' },
          ].map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => setDurationDays(opt.days)}
              className={`px-3.5 py-1.5 rounded font-medium cursor-pointer transition-colors whitespace-nowrap ${
                durationDays === opt.days
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* VIP Tier Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {VIP_PLANS.map((plan) => {
          const price = computeVipPriceUsd(plan.id, durationDays, siteSettings);
          const hasBalance = walletBalance >= price;
          const isCurrentActive = access.mode === 'VIP' && access.vipPlan === plan.id;

          return (
            <div
              key={plan.id}
              className={`bg-[#111723] rounded-lg p-6 flex flex-col justify-between gap-6 border ${
                plan.recommended ? 'border-amber-500/60' : 'border-slate-800/90'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    {plan.nameEn}
                    {plan.recommended ? ' · الأكثر طلباً' : ''}
                    {isCurrentActive ? ' · مفعّلة حالياً' : ''}
                  </div>
                  <h3 className="text-xl font-bold text-slate-50">{plan.nameAr}</h3>
                </div>

                <div dir="ltr" className="flex items-baseline gap-1.5 font-mono tabular-nums justify-end">
                  <span className="text-3xl font-bold text-slate-50">${price}</span>
                  <span className="text-xs text-slate-400">/ {durationDays} يوم</span>
                </div>

                <p className="text-sm text-slate-400 leading-relaxed">{plan.summaryAr}</p>

                <ul className="space-y-2.5 pt-3 border-t border-slate-800/80 text-sm text-slate-300">
                  {plan.featuresAr.map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={submittingPlan === plan.id}
                  onClick={() => handleSubscribe(plan.id)}
                  className={`w-full py-2.5 px-4 rounded-md text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    plan.recommended
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                  }`}
                >
                  {submittingPlan === plan.id
                    ? 'جارٍ إرسال الطلب...'
                    : !user
                      ? 'سجّل الدخول للاشتراك'
                      : hasBalance
                        ? `طلب تفعيل من المحفظة ($${price})`
                        : `طلب اشتراك ($${price})`}
                </button>
                {user && !hasBalance && (
                  <button
                    type="button"
                    onClick={() => onNavigate('deposit')}
                    className="w-full py-2 text-xs text-slate-400 hover:text-amber-300 cursor-pointer"
                  >
                    الرصيد غير كافٍ — انتقل لصفحة الإيداع
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
