import React from 'react';
import type { AppRoute } from './PublicLayout';

interface PrivacyPageProps {
  onNavigate: (route: AppRoute) => void;
}

const SECTIONS = [
  {
    num: '01',
    title: 'البيانات التي نجمعها',
    paragraphs: [
      'عند إنشاء حساب أو تسجيل الدخول عبر Google أو البريد الإلكتروني، نحتفظ بالمعلومات الأساسية اللازمة لإدارة حسابك داخل Firebase Authentication وقاعدة بيانات Cloud Firestore، وتشمل: المعرّف الفريد (UID)، البريد الإلكتروني، الاسم الظاهر، والصورة الشخصية إن وجدت من مزوّد الدخول.',
      'عند اختيار باقة اشتراك أو تعديل تفضيلات التداول، يتم حفظ معرّف الباقة ودورة الفوترة وتفضيل الوضع (FAST / STRICT) ومعرّف Telegram الاختياري. وعند إرسال رسالة عبر صفحة "تواصل معنا"، يتم حفظ الاسم والبريد الإلكتروني وموضوع الرسالة ونصها.',
    ],
  },
  {
    num: '02',
    title: 'كيف نستخدم هذه البيانات',
    paragraphs: [
      'تُستخدم البيانات حصرياً للمصادقة الآمنة، حفظ تفضيلات حسابك وباقة الاشتراك المختارة، والرد على استفسارات الدعم الفني المرسلة عبر نموذج التواصل.',
      'نحن لا نبيع بيانات المستخدمين الشخصية ولا نشاركها مع جهات إعلانية أو أطراف ثالثة خارج البنية التحتية السحابية اللازمة لتشغيل Firebase.',
    ],
  },
  {
    num: '03',
    title: 'الأمان وعزل بيانات المستخدمين',
    paragraphs: [
      'تُطبّق قواعد أمان صارمة في Firestore Rules تضمن أن كل مستخدم يستطيع قراءة وتعديل ملفه الشخصي وسجل اشتراكه فقط، دون أي صلاحية لقراءة بيانات مستخدمين آخرين أو استعراض قوائم الحسابات.',
      'رسائل صفحة "تواصل معنا" محمية كسجلات كتابة فقط (Write-only) للزوار، ولا يمكن لأي مستخدم عادي استعراض رسائل الآخرين.',
    ],
  },
  {
    num: '04',
    title: 'التخزين المؤقت وتفضيلات المتصفح',
    paragraphs: [
      'تستخدم الواجهة حالات الجلسة الأساسية وتخزين المتصفح المحدود للحفاظ على تجربة الاستخدام السلسة. لا نستخدم ملفات تتبع إعلانية عبر المواقع.',
    ],
  },
  {
    num: '05',
    title: 'حقوق المستخدم وحذف البيانات',
    paragraphs: [
      'يحق لك في أي وقت طلب الوصول إلى بياناتك أو تعديلها أو حذف حسابك وسجلاتك المرتبطة عبر إرسال طلب من صفحة "تواصل معنا" باستخدام نفس البريد الإلكتروني المسجّل.',
    ],
  },
  {
    num: '06',
    title: 'التحديثات على سياسة الخصوصية',
    paragraphs: [
      'قد نقوم بتحديث هذه السياسة مستقبلاً لتعكس التحسينات الفنية أو المتطلبات التنظيمية، وسيتم نشر تاريخ آخر تحديث أعلى الصفحة.',
    ],
  },
];

export const PrivacyPage: React.FC<PrivacyPageProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-[860px] mx-auto px-4 sm:px-6 py-14 space-y-10">
      <header className="space-y-3 border-b border-slate-800/80 pb-8">
        <p className="text-xs text-slate-400">سياسة الخصوصية · آخر تحديث: ديسمبر 2026</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-50">سياسة الخصوصية وحماية البيانات</h1>
        <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
          توضح هذه الصفحة كيفية جمع وحماية واستخدام بياناتك الشخصية عند استخدام منصة ZecPulse
          والخدمات المرتبطة بـ Firebase.
        </p>
      </header>

      <div className="divide-y divide-slate-800/80">
        {SECTIONS.map((sec) => (
          <section key={sec.num} className="py-7 space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">
              <span dir="ltr" className="font-mono text-sm text-amber-400 ml-2">
                {sec.num}.
              </span>
              {sec.title}
            </h2>
            {sec.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm text-slate-400 leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>

      <div className="bg-[#111723] border border-slate-800/90 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-100">لديك استفسار حول خصوصية بياناتك؟</h3>
          <p className="text-xs text-slate-400">
            تواصل معنا مباشرة لإرسال طلب تصحيح أو حذف أو استفسار تقني.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('contact')}
          className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          الانتقال إلى تواصل معنا
        </button>
      </div>
    </div>
  );
};
