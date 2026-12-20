import React, { useCallback, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { Check, CheckCircle2, Copy, Send, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEPOSIT_METHOD_LABELS,
  LIMITS,
  validateDepositForm,
  type DepositMethod,
} from '../lib/validation';
import type { AppRoute } from './PublicLayout';

interface DepositPageProps {
  onNavigate: (route: AppRoute) => void;
}

interface DepositRecord {
  id: string;
  amountUsd: number;
  method: DepositMethod;
  reference: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  createdAt?: Timestamp;
}

const STATUS_STYLE: Record<'PENDING' | 'APPROVED' | 'REJECTED', { ar: string; cls: string }> = {
  PENDING: { ar: 'قيد المراجعة', cls: 'text-amber-300' },
  APPROVED: { ar: 'تم الاعتماد وإضافة الرصيد', cls: 'text-emerald-400' },
  REJECTED: { ar: 'مرفوض', cls: 'text-rose-400' },
};

export const DepositPage: React.FC<DepositPageProps> = ({ onNavigate }) => {
  const { user, profile, siteSettings, authReady } = useAuth();
  const [method, setMethod] = useState<DepositMethod>('USDT_TRC20');
  const [amount, setAmount] = useState('29');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<DepositRecord[]>([]);

  const loadMyDeposits = useCallback(async () => {
    if (!user) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'deposits'), where('uid', '==', user.uid), limit(25))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DepositRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setHistory(list);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'deposits');
      } catch {
        // ignore quietly after logging
      }
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      void loadMyDeposits();
    }
  }, [authReady, user, loadMyDeposits]);

  const paymentDetails = [
    { key: 'USDT_TRC20' as DepositMethod, label: 'USDT (TRC20)', value: siteSettings.usdtTrc20Address },
    { key: 'USDT_BEP20' as DepositMethod, label: 'USDT (BEP20)', value: siteSettings.usdtBep20Address },
    { key: 'VODAFONE_CASH' as DepositMethod, label: 'فودافون كاش', value: siteSettings.vodafoneCashNumber },
    { key: 'INSTAPAY' as DepositMethod, label: 'InstaPay', value: siteSettings.instaPayHandle },
  ];

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted iframes
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!user) {
      onNavigate('auth');
      return;
    }

    const amountUsd = Number(amount);
    const check = validateDepositForm({ amountUsd, reference, notes });
    if (!check.valid) {
      setError(check.errorAr);
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: user.email || '',
        userName: (profile?.displayName || user.displayName || 'Trader').slice(0, 100),
        amountUsd: Number(amountUsd.toFixed(2)),
        method,
        reference: reference.trim(),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (notes.trim()) {
        payload.notes = notes.trim();
      }
      await addDoc(collection(db, 'deposits'), payload);
      setNotice('تم إرسال طلب الإيداع بنجاح. سيقوم الأدمن بمراجعته وإضافة الرصيد لمحفظتك.');
      setReference('');
      setNotes('');
      await loadMyDeposits();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'deposits');
      } catch {
        setError('تعذّر إرسال طلب الإيداع حالياً. تأكد من صحة البيانات والمحاولة لاحقاً.');
      }
    } finally {
      setSubmitting(false);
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
        <Wallet className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="text-2xl font-bold text-slate-50">سجّل دخولك لشحن المحفظة</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          لعرض بيانات الإيداع الرسمية وتسجيل رقم العملية وربطها بحسابك تلقائياً، يرجى تسجيل الدخول
          أولاً.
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

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-400">إيداع رصيد · المحفظة</p>
          <h1 className="text-3xl font-bold text-slate-50">شحن المحفظة وتأكيد التحويل</h1>
          <p className="text-sm text-slate-400">
            حوّل المبلغ عبر إحدى الطرق المعتمدة بالأسفل ثم أرسل رقم العملية لإضافة الرصيد وتفعيل
            VIP.
          </p>
        </div>
        <div className="bg-[#111723] border border-slate-800/90 rounded-lg px-5 py-3 text-left">
          <div className="text-[11px] text-slate-400">رصيدك الحالي</div>
          <div dir="ltr" className="font-mono tabular-nums text-2xl font-bold text-emerald-400">
            ${(profile?.walletBalanceUsd ?? 0).toFixed(2)}
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Payment Methods Directory */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">بيانات التحويل المعتمدة</h2>
          <div className="space-y-3">
            {paymentDetails.map((item) => (
              <div
                key={item.key}
                className={`bg-[#111723] rounded-lg p-4 border space-y-2 ${
                  method === item.key ? 'border-amber-500/60' : 'border-slate-800/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setMethod(item.key)}
                    className="text-xs font-semibold text-slate-200 hover:text-amber-300 cursor-pointer"
                  >
                    {item.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.key, item.value)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    {copiedKey === item.key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        تم النسخ
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        نسخ
                      </>
                    )}
                  </button>
                </div>
                <div
                  dir="ltr"
                  className="font-mono text-xs text-amber-300 bg-[#0B0F17] border border-slate-800 rounded px-3 py-2 break-all text-left"
                >
                  {item.value}
                </div>
              </div>
            ))}

            {siteSettings.bankInstructions && (
              <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-4 space-y-1.5">
                <div className="text-xs font-semibold text-slate-200">تعليمات التحويل البنكي</div>
                <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line">
                  {siteSettings.bankInstructions}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Deposit Submission Form */}
        <div className="lg:col-span-7 bg-[#111723] border border-slate-800/90 rounded-lg p-6 sm:p-8 space-y-5">
          <h2 className="text-base font-semibold text-slate-100">تأكيد عملية الإيداع</h2>

          {error && (
            <div className="px-3.5 py-2.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="px-3.5 py-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="dep-method" className="block text-xs font-medium text-slate-300">
                  وسيلة الدفع
                </label>
                <select
                  id="dep-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as DepositMethod)}
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100"
                >
                  {(Object.keys(DEPOSIT_METHOD_LABELS) as DepositMethod[]).map((k) => (
                    <option key={k} value={k}>
                      {DEPOSIT_METHOD_LABELS[k].ar}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="dep-amount" className="block text-xs font-medium text-slate-300">
                  المبلغ بالدولار (USD)
                </label>
                <input
                  id="dep-amount"
                  type="number"
                  min={LIMITS.DEPOSIT_MIN_USD}
                  max={LIMITS.DEPOSIT_MAX_USD}
                  step="0.01"
                  dir="ltr"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm font-mono text-slate-100 text-left"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dep-ref" className="block text-xs font-medium text-slate-300">
                رقم العملية / TX Hash / رقم المحفظة المرسلة
              </label>
              <input
                id="dep-ref"
                type="text"
                required
                dir="ltr"
                maxLength={LIMITS.DEPOSIT_REF_MAX}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="TXID / 010xxxxxxxx / InstaPay ref"
                className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm font-mono text-slate-100 text-left placeholder:text-slate-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dep-notes" className="block text-xs font-medium text-slate-300">
                ملاحظات إضافية (اختياري)
              </label>
              <textarea
                id="dep-notes"
                rows={3}
                maxLength={LIMITS.DEPOSIT_NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: لتفعيل باقة VIP الذهبية..."
                className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'جارٍ الإرسال...' : 'إرسال طلب الإيداع'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* User Deposit History */}
      <section className="bg-[#111723] border border-slate-800/90 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">سجل إيداعاتك</h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">لم تقم بأي طلب إيداع بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs font-mono tabular-nums border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 font-sans text-[11px]">
                  <th className="py-2 text-right font-medium">المبلغ</th>
                  <th className="py-2 text-right font-medium">الطريقة</th>
                  <th className="py-2 text-right font-medium">رقم العملية</th>
                  <th className="py-2 text-right font-medium">الحالة</th>
                  <th className="py-2 text-right font-medium">ملاحظة الإدارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {history.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 text-slate-100 font-semibold">${row.amountUsd.toFixed(2)}</td>
                    <td className="py-3 text-slate-300 font-sans">{DEPOSIT_METHOD_LABELS[row.method]?.ar}</td>
                    <td className="py-3 text-slate-400 break-all max-w-[180px]" dir="ltr">{row.reference}</td>
                    <td className={`py-3 font-sans font-medium ${STATUS_STYLE[row.status].cls}`}>
                      {STATUS_STYLE[row.status].ar}
                    </td>
                    <td className="py-3 text-slate-400 font-sans">{row.adminNote || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
