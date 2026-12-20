import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, LogOut, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  EMAIL_PATTERN,
  LIMITS,
  SUBSCRIPTION_PLANS,
  type BillingCycle,
  type PlanId,
} from '../lib/validation';
import type { TradeMode } from '../types/trading';
import type { AppRoute } from './PublicLayout';

interface AuthSubscriptionPageProps {
  initialPlan?: PlanId;
  onNavigate: (route: AppRoute) => void;
}

function mapAuthErrorToArabic(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل بعد في Firebase Console. استخدم تسجيل الدخول عبر Google الآن أو فعّل Email/Password من Authentication → Sign-in method.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'هذا البريد الإلكتروني مسجّل بالفعل. يمكنك التبديل إلى تبويب تسجيل الدخول.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'كلمة المرور ضعيفة. يرجى استخدام 6 أحرف على الأقل.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'تم إجراء محاولات كثيرة. يرجى الانتظار قليلاً ثم إعادة المحاولة.';
  }
  return 'تعذّر إتمام العملية حالياً. يرجى التحقق من البيانات والمحاولة مجدداً.';
}

export const AuthSubscriptionPage: React.FC<AuthSubscriptionPageProps> = ({
  initialPlan,
  onNavigate,
}) => {
  const {
    user,
    profile,
    subscription,
    authReady,
    dataLoading,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    logout,
    saveSubscription,
    updatePreferences,
  } = useAuth();

  const [tab, setTab] = useState<'signup' | 'login'>(initialPlan ? 'signup' : 'login');
  const [selectedPlan, setSelectedPlan] = useState<PlanId>(initialPlan ?? 'VIP_SILVER');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('MONTHLY');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Authenticated profile editor state
  const [prefName, setPrefName] = useState('');
  const [prefMode, setPrefMode] = useState<TradeMode>('FAST');
  const [prefTelegram, setPrefTelegram] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  useEffect(() => {
    if (initialPlan) {
      setSelectedPlan(initialPlan);
      setTab('signup');
    }
  }, [initialPlan]);

  useEffect(() => {
    if (subscription) {
      setSelectedPlan(subscription.planId);
      setBillingCycle(subscription.billingCycle);
    }
  }, [subscription]);

  useEffect(() => {
    if (profile) {
      setPrefName(profile.displayName || '');
      setPrefMode(profile.preferredMode || 'FAST');
      setPrefTelegram(profile.telegramHandle || '');
    } else if (user) {
      setPrefName(user.displayName || '');
    }
  }, [profile, user]);

  const handleGoogleAuth = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      setNotice('تم تسجيل الدخول بنجاح وحفظ ملفك في Firebase.');
    } catch (err) {
      setError(mapAuthErrorToArabic(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!EMAIL_PATTERN.test(cleanEmail) || cleanEmail.length > LIMITS.EMAIL_MAX) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (tab === 'signup' && displayName.trim().length < LIMITS.DISPLAY_NAME_MIN) {
      setError('يرجى إدخال الاسم الظاهر.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'signup') {
        await signUpWithEmail({
          email: cleanEmail,
          password,
          displayName: displayName.trim(),
          planId: selectedPlan,
          billingCycle,
        });
        setNotice('تم إنشاء الحساب وتسجيل الباقة المختارة في قاعدة بيانات Firebase.');
      } else {
        await signInWithEmail(cleanEmail, password);
        setNotice('تم تسجيل الدخول بنجاح.');
      }
      setPassword('');
    } catch (err) {
      setError(mapAuthErrorToArabic(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSubscription = async (planId: PlanId) => {
    setError(null);
    setNotice(null);
    setSavingPlan(true);
    try {
      setSelectedPlan(planId);
      await saveSubscription(planId, billingCycle);
      setNotice('تم تحديث خطة الاشتراك وحفظها في Firestore بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر حفظ الخطة.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingPrefs(true);
    try {
      await updatePreferences({
        displayName: prefName,
        preferredMode: prefMode,
        telegramHandle: prefTelegram,
      });
      setNotice('تم حفظ تفضيلات حسابك بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر حفظ التفضيلات.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setNotice('تم تسجيل الخروج بنجاح.');
    setError(null);
  };

  if (!authReady) {
    return (
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-20 text-center text-sm text-slate-400">
        جارٍ التحقق من حالة الحساب...
      </div>
    );
  }

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <header className="space-y-2 max-w-2xl">
        <p className="text-xs text-slate-400">
          {user ? 'إدارة الحساب والاشتراك' : 'حساب جديد · تسجيل الدخول · اختيار الباقة'}
        </p>
        <h1 className="text-3xl font-bold text-slate-50">
          {user ? `مرحباً، ${profile?.displayName || user.displayName || 'متداول'}` : 'الدخول والاشتراك في ZecPulse'}
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          {user
            ? 'يمكنك تعديل خطتك أو حفظ تفضيلات التداول ومعرّف Telegram مباشرة في قاعدة بيانات Firebase.'
            : 'اختر باقتك وسجّل دخولك عبر Google أو البريد الإلكتروني لحفظ إعداداتك في قاعدة بيانات Firebase.'}
        </p>
      </header>

      {error && (
        <div className="px-4 py-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200 leading-relaxed">
          {error}
        </div>
      )}

      {notice && (
        <div className="px-4 py-3 rounded-md bg-emerald-500/10 border border-emerald-500/35 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {user ? (
        /* Authenticated Account & Subscription Management */
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Account Summary & Preferences */}
            <form
              onSubmit={handleSavePreferences}
              className="lg:col-span-5 bg-[#111723] border border-slate-800/90 rounded-lg p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {profile?.displayName || user.displayName || 'حساب مسجّل'}
                  </div>
                  <div dir="ltr" className="text-xs font-mono text-slate-400 truncate text-right">
                    {user.email}
                  </div>
                  <div className="text-xs text-amber-300 pt-0.5">
                    الخطة الحالية:{' '}
                    {SUBSCRIPTION_PLANS.find((p) => p.id === (subscription?.planId ?? 'FREE'))?.nameAr}
                    {subscription ? ` · ${subscription.status}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-700 hover:border-rose-500/50 text-xs text-slate-300 hover:text-rose-200 transition-colors shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  خروج
                </button>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="pref-name" className="block text-xs font-medium text-slate-300">
                    الاسم الظاهر
                  </label>
                  <input
                    id="pref-name"
                    type="text"
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={prefName}
                    onChange={(e) => setPrefName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-300">وضع التداول المفضّل</span>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
                    {(['FAST', 'STRICT'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPrefMode(m)}
                        className={`py-2 text-xs font-mono font-semibold rounded transition-colors cursor-pointer ${
                          prefMode === m
                            ? m === 'FAST'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m === 'FAST' ? 'FAST SCALP' : 'STRICT (88+)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pref-tg" className="block text-xs font-medium text-slate-300">
                    معرّف Telegram (اختياري)
                  </label>
                  <input
                    id="pref-tg"
                    type="text"
                    dir="ltr"
                    maxLength={LIMITS.TELEGRAM_HANDLE_MAX}
                    value={prefTelegram}
                    onChange={(e) => setPrefTelegram(e.target.value)}
                    placeholder="@username"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 text-left"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingPrefs || dataLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPrefs ? 'جارٍ الحفظ...' : 'حفظ التفضيلات'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-4 py-2.5 rounded-md border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  الانتقال للوحة التداول
                </button>
              </div>
            </form>

            {/* Subscription Plans Switcher */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-slate-100">خطة الاشتراك في Firebase</h2>
                <div className="inline-flex items-center p-1 bg-[#111723] border border-slate-800 rounded-md text-xs">
                  {(['MONTHLY', 'ANNUAL'] as const).map((cycle) => (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => setBillingCycle(cycle)}
                      className={`px-3 py-1.5 rounded font-medium cursor-pointer transition-colors ${
                        billingCycle === cycle
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cycle === 'MONTHLY' ? 'شهري' : 'سنوي (خصم)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {SUBSCRIPTION_PLANS.map((plan) => {
                  const isCurrent = (subscription?.planId ?? 'FREE') === plan.id;
                  const price =
                    billingCycle === 'ANNUAL' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
                  return (
                    <div
                      key={plan.id}
                      className={`bg-[#111723] rounded-lg p-5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
                        isCurrent ? 'border-amber-500/60' : 'border-slate-800/90'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-100">{plan.nameAr}</h3>
                          <span className="text-xs text-slate-500">{plan.nameEn}</span>
                        </div>
                        <p className="text-xs text-slate-400">{plan.summaryAr}</p>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div dir="ltr" className="font-mono tabular-nums text-left">
                          <span className="text-xl font-bold text-slate-50">${price}</span>
                          <span className="text-[11px] text-slate-500">/mo</span>
                        </div>
                        <button
                          type="button"
                          disabled={savingPlan || isCurrent}
                          onClick={() => handleSaveSubscription(plan.id)}
                          className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                            isCurrent
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                              : 'bg-slate-800 hover:bg-amber-500 text-slate-100 hover:text-slate-950'
                          }`}
                        >
                          {isCurrent ? 'الخطة النشطة' : 'تفعيل الخطة'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                ملاحظة: يتم تسجيل طلب الخطة وحالة التجربة داخل Firestore حالياً بدون خصم بنكي تلقائي.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* Unauthenticated Login / Signup + Plan Selection */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Auth Form Column */}
          <div className="lg:col-span-5 bg-[#111723] border border-slate-800/90 rounded-lg p-6 sm:p-7 space-y-6">
            <div className="grid grid-cols-2 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  tab === 'login' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  tab === 'signup' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                إنشاء حساب جديد
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-slate-100 hover:bg-white text-slate-950 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              المتابعة باستخدام Google
            </button>

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-slate-800" />
              <span className="px-3 text-[11px] text-slate-500">أو عبر البريد الإلكتروني</span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
              {tab === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                    الاسم الكامل
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="مثال: كريم علي"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                  البريد الإلكتروني
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  dir="ltr"
                  maxLength={LIMITS.EMAIL_MAX}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 text-left"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                  كلمة المرور
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  dir="ltr"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 text-left"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'جارٍ المعالجة...'
                  : tab === 'signup'
                    ? `إنشاء حساب (${SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlan)?.nameAr})`
                    : 'تسجيل الدخول'}
              </button>
            </form>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              بالمتابعة فإنك توافق على{' '}
              <button
                type="button"
                onClick={() => onNavigate('privacy')}
                className="text-slate-300 underline hover:text-amber-300 cursor-pointer"
              >
                سياسة الخصوصية
              </button>
              .
            </p>
          </div>

          {/* Subscription Plan Picker Column */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-100">اختر باقة الاشتراك</h2>
              <div className="inline-flex items-center p-1 bg-[#111723] border border-slate-800 rounded-md text-xs">
                {(['MONTHLY', 'ANNUAL'] as const).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    onClick={() => setBillingCycle(cycle)}
                    className={`px-3 py-1.5 rounded font-medium cursor-pointer transition-colors ${
                      billingCycle === cycle
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cycle === 'MONTHLY' ? 'شهري' : 'سنوي'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {SUBSCRIPTION_PLANS.map((plan) => {
                const isSelected = selectedPlan === plan.id;
                const price =
                  billingCycle === 'ANNUAL' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlan(plan.id);
                      setTab('signup');
                    }}
                    className={`w-full text-right bg-[#111723] rounded-lg p-5 border transition-colors cursor-pointer ${
                      isSelected ? 'border-amber-500/70' : 'border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                              : 'border-slate-600'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-slate-100">
                            {plan.nameAr}
                            <span className="text-xs font-normal text-slate-500 mr-2">
                              {plan.nameEn}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">{plan.summaryAr}</div>
                        </div>
                      </div>
                      <div dir="ltr" className="font-mono tabular-nums text-left shrink-0">
                        <span className="text-xl font-bold text-slate-50">${price}</span>
                        <span className="text-[11px] text-slate-500">/mo</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
