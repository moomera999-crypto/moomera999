import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { Crown, LogOut, RefreshCw, Save, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEPOSIT_METHOD_LABELS,
  formatRemainingCountdown,
  LIMITS,
  VIP_PLANS,
  type DepositMethod,
  type VipPlanId,
} from '../lib/validation';
import type { TradeMode } from '../types/trading';
import type { AppRoute } from './PublicLayout';

interface ProfilePageProps {
  onNavigate: (route: AppRoute) => void;
}

interface DepositRow {
  id: string;
  amountUsd: number;
  method: DepositMethod;
  reference: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  createdAt?: Timestamp;
}

interface VipReqRow {
  id: string;
  planId: VipPlanId;
  durationDays: number;
  priceUsd: number;
  paymentSource: 'WALLET_BALANCE' | 'DIRECT_DEPOSIT';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  createdAt?: Timestamp;
}

const STATUS_AR: Record<'PENDING' | 'APPROVED' | 'REJECTED', { label: string; cls: string }> = {
  PENDING: { label: 'قيد المراجعة', cls: 'text-amber-300' },
  APPROVED: { label: 'مقبول', cls: 'text-emerald-400' },
  REJECTED: { label: 'مرفوض', cls: 'text-rose-400' },
};

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const {
    user,
    profile,
    access,
    authReady,
    updatePreferences,
    refreshAccountDocs,
    logout,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [preferredMode, setPreferredMode] = useState<TradeMode>('FAST');
  const [telegramHandle, setTelegramHandle] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [vipRequests, setVipRequests] = useState<VipReqRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setPreferredMode(profile.preferredMode || 'FAST');
      setTelegramHandle(profile.telegramHandle || '');
    } else if (user) {
      setDisplayName(user.displayName || '');
    }
  }, [profile, user]);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setHistoryLoading(true);
    try {
      const [depSnap, vipSnap] = await Promise.all([
        getDocs(query(collection(db, 'deposits'), where('uid', '==', user.uid), limit(15))),
        getDocs(query(collection(db, 'vipRequests'), where('uid', '==', user.uid), limit(15))),
      ]);
      const depList = depSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DepositRow, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      const vipList = vipSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<VipReqRow, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setDeposits(depList);
      setVipRequests(vipList);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'deposits');
      } catch {
        // surfaced cleanly without crashing page
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      void loadHistory();
    }
  }, [authReady, user, loadHistory]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await updatePreferences({ displayName, preferredMode, telegramHandle });
      setNotice('تم تحديث الملف الشخصي بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر حفظ التعديلات.');
    } finally {
      setSaving(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-20 text-center text-sm text-slate-400">
        جارٍ التحقق من الحساب...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-[640px] mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <h1 className="text-2xl font-bold text-slate-50">سجّل دخولك لعرض الملف الشخصي</h1>
        <p className="text-sm text-slate-400">
          يعرض الملف الشخصي رصيد المحفظة، الوقت المتبقي من الفترة المجانية (24 ساعة)، حالة اشتراك
          VIP، وسجل الإيداعات.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-6 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer"
        >
          تسجيل الدخول / إنشاء حساب
        </button>
      </div>
    );
  }

  const walletBalance = profile?.walletBalanceUsd ?? 0;
  const activePlanName =
    access.mode === 'ADMIN'
      ? 'مدير المنصة (صلاحية كاملة)'
      : access.mode === 'VIP'
        ? VIP_PLANS.find((p) => p.id === access.vipPlan)?.nameAr || 'VIP'
        : access.mode === 'TRIAL'
          ? 'فترة تجريبية مجانية (24 ساعة)'
          : access.mode === 'BANNED'
            ? 'حساب موقوف'
            : 'انتهت الفترة المجانية';

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div className="space-y-1">
          <p className="text-xs text-slate-400">الملف الشخصي · ZecPulse</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">
            {profile?.displayName || user.displayName || 'حسابي'}
          </h1>
          <p dir="ltr" className="text-xs font-mono text-slate-400 text-right">
            {user.email}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              void refreshAccountDocs();
              void loadHistory();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-700 hover:border-slate-500 text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => void logout().then(() => onNavigate('index'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-700 hover:border-rose-500/50 text-xs text-slate-300 hover:text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            تسجيل الخروج
          </button>
        </div>
      </header>

      {/* Top Account Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>رصيد المحفظة</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div dir="ltr" className="font-mono tabular-nums text-3xl font-bold text-slate-50 text-right">
            ${walletBalance.toFixed(2)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('deposit')}
            className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
          >
            إيداع رصيد جديد ←
          </button>
        </div>

        <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>حالة الاشتراك</span>
            <Crown className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-slate-50">{activePlanName}</div>
          <button
            type="button"
            onClick={() => onNavigate('vip')}
            className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
          >
            عرض باقات VIP ←
          </button>
        </div>

        <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-5 space-y-2">
          <div className="text-xs text-slate-400">
            {access.mode === 'VIP'
              ? 'الوقت المتبقي في VIP'
              : access.mode === 'TRIAL'
                ? 'الوقت المتبقي من 24 ساعة مجانية'
                : access.mode === 'ADMIN'
                  ? 'صلاحية الإدارة'
                  : 'حالة الدخول'}
          </div>
          <div
            dir="ltr"
            className={`font-mono tabular-nums text-3xl font-bold text-right ${
              access.mode === 'EXPIRED' || access.mode === 'BANNED'
                ? 'text-rose-400'
                : access.mode === 'VIP' || access.mode === 'ADMIN'
                  ? 'text-emerald-400'
                  : 'text-amber-300'
            }`}
          >
            {access.mode === 'ADMIN'
              ? 'UNLIMITED'
              : access.mode === 'EXPIRED'
                ? 'EXPIRED'
                : access.mode === 'BANNED'
                  ? 'LOCKED'
                  : formatRemainingCountdown(access.remainingMs)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate(access.hasAccess ? 'dashboard' : 'vip')}
            className="text-xs font-medium text-slate-300 hover:text-amber-300 cursor-pointer"
          >
            {access.hasAccess ? 'الدخول للوحة التداول ←' : 'فعّل VIP لفتح لوحة التداول ←'}
          </button>
        </div>
      </div>

      {/* Main Split: Edit Profile + Recent History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-[#111723] border border-slate-800/90 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-100">تعديل البيانات والتفضيلات</h2>

          {error && (
            <div className="px-3 py-2 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="px-3 py-2 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
              {notice}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-xs font-medium text-slate-300">
              الاسم الظاهر
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">وضع التداول المفضل</span>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
              {(['FAST', 'STRICT'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPreferredMode(m)}
                  className={`py-2 text-xs font-mono font-semibold rounded cursor-pointer transition-colors ${
                    preferredMode === m
                      ? m === 'FAST'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'FAST' ? 'FAST SCALP' : 'STRICT 88+'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-tg" className="block text-xs font-medium text-slate-300">
              معرّف Telegram
            </label>
            <input
              id="profile-tg"
              type="text"
              dir="ltr"
              maxLength={LIMITS.TELEGRAM_HANDLE_MAX}
              value={telegramHandle}
              onChange={(e) => setTelegramHandle(e.target.value)}
              placeholder="@username"
              className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 text-left placeholder:text-slate-600"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {/* Deposit History */}
          <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">سجل طلبات الإيداع</h2>
              <button
                type="button"
                onClick={() => onNavigate('deposit')}
                className="text-xs text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                + إيداع جديد
              </button>
            </div>
            {historyLoading ? (
              <p className="text-xs text-slate-500">جارٍ التحميل...</p>
            ) : deposits.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد طلبات إيداع بعد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-xs font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500 font-sans text-[11px]">
                      <th className="py-2 text-right font-medium">المبلغ</th>
                      <th className="py-2 text-right font-medium">الطريقة</th>
                      <th className="py-2 text-right font-medium">المرجع</th>
                      <th className="py-2 text-right font-medium">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5 text-slate-100 font-semibold">${d.amountUsd.toFixed(2)}</td>
                        <td className="py-2.5 text-slate-300 font-sans">{DEPOSIT_METHOD_LABELS[d.method]?.ar || d.method}</td>
                        <td className="py-2.5 text-slate-400 truncate max-w-[160px]" dir="ltr">{d.reference}</td>
                        <td className={`py-2.5 font-sans font-medium ${STATUS_AR[d.status].cls}`}>
                          {STATUS_AR[d.status].label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* VIP Orders History */}
          <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">سجل طلبات VIP</h2>
              <button
                type="button"
                onClick={() => onNavigate('vip')}
                className="text-xs text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                + اشتراك VIP
              </button>
            </div>
            {vipRequests.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد طلبات اشتراك VIP بعد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-xs font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500 font-sans text-[11px]">
                      <th className="py-2 text-right font-medium">الباقة</th>
                      <th className="py-2 text-right font-medium">المدة</th>
                      <th className="py-2 text-right font-medium">السعر</th>
                      <th className="py-2 text-right font-medium">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {vipRequests.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2.5 text-slate-100 font-sans">
                          {VIP_PLANS.find((p) => p.id === v.planId)?.nameAr || v.planId}
                        </td>
                        <td className="py-2.5 text-slate-300">{v.durationDays} يوم</td>
                        <td className="py-2.5 text-slate-100">${v.priceUsd}</td>
                        <td className={`py-2.5 font-sans font-medium ${STATUS_AR[v.status].cls}`}>
                          {STATUS_AR[v.status].label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
