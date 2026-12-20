import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Mail, MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { LIMITS, validateContactForm } from '../lib/validation';
import type { AppRoute } from './PublicLayout';

interface ContactPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({ onNavigate }) => {
  const { user, profile } = useAuth();
  const [name, setName] = useState(profile?.displayName || user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validation = validateContactForm({ name, email, subject, message });
    if (!validation.valid) {
      setError(validation.errorAr);
      return;
    }

    setSubmitting(true);
    const colPath = 'contactMessages';
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
        status: 'NEW',
        createdAt: serverTimestamp(),
      };
      if (user?.uid) {
        payload.uid = user.uid;
      }

      const docRef = await addDoc(collection(db, colPath), payload);
      setSubmittedId(docRef.id);
      setSubject('');
      setMessage('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, colPath);
      } catch {
        setError('تعذّر إرسال الرسالة حالياً. يرجى المحاولة مرة أخرى بعد قليل.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Right Info Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2.5">
            <p className="text-xs text-slate-400">تواصل معنا · الدعم والاستفسارات</p>
            <h1 className="text-3xl font-bold text-slate-50 leading-tight">
              أرسل سؤالك أو طلب التفعيل مباشرة
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              تُحفظ جميع الرسائل بأمان داخل قاعدة بيانات Firebase مع حماية كاملة لخصوصية بريدك
              الإلكتروني. نراجع الاستفسارات الفنية وطلبات الباقات وربط بوت التليجرام يومياً.
            </p>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-800/80 text-sm">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-amber-400 mt-1 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">الدعم الفني والاشتراكات</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  متاح للاستفسارات حول تفعيل الباقات، إعدادات الوضع السريع، وحذف البيانات.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="w-4 h-4 text-sky-400 mt-1 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">ربط Telegram و Webhook</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  هل تحتاج مساعدة في ربط التنبيهات؟ راجع أيضاً قسم Bot Integration داخل لوحة التداول.
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="text-xs font-medium text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            اطلع على سياسة الخصوصية وحماية البيانات ←
          </button>
        </div>

        {/* Left Form Column */}
        <div className="lg:col-span-7 bg-[#111723] border border-slate-800/90 rounded-lg p-6 sm:p-8">
          {submittedId ? (
            <div className="py-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h2 className="text-xl font-bold text-slate-50">تم استلام رسالتك بنجاح</h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                تم تسجيل استفسارك بأمان في قاعدة البيانات وسيتم التواصل معك عبر البريد الإلكتروني
                المدخل.
              </p>
              <div dir="ltr" className="text-xs font-mono text-slate-500">
                Reference ID: {submittedId}
              </div>
              <div className="pt-2 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubmittedId(null)}
                  className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
                >
                  إرسال رسالة أخرى
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('index')}
                  className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  العودة للرئيسية
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="contact-name" className="block text-xs font-medium text-slate-300">
                    الاسم الكامل
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    maxLength={LIMITS.CONTACT_NAME_MAX}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: أحمد محمد"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-email" className="block text-xs font-medium text-slate-300">
                    البريد الإلكتروني
                  </label>
                  <input
                    id="contact-email"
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
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-subject" className="block text-xs font-medium text-slate-300">
                  موضوع الرسالة
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  maxLength={LIMITS.CONTACT_SUBJECT_MAX}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="مثال: استفسار حول باقة السكالب السريع"
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="contact-message" className="block text-xs font-medium text-slate-300">
                    نص الرسالة
                  </label>
                  <span dir="ltr" className="text-[11px] font-mono text-slate-500">
                    {message.length}/{LIMITS.CONTACT_MESSAGE_MAX}
                  </span>
                </div>
                <textarea
                  id="contact-message"
                  rows={5}
                  required
                  maxLength={LIMITS.CONTACT_MESSAGE_MAX}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="اكتب تفاصيل سؤالك أو اقتراحك هنا..."
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 resize-y"
                />
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'جارٍ الإرسال...' : 'إرسال الرسالة'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
