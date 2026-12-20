import React from 'react';
import aboutImage from '../assets/images/about_cross_market_1797801665753.jpg';
import type { AppRoute } from './PublicLayout';

interface AboutPageProps {
  onNavigate: (route: AppRoute) => void;
}

const PILLARS = [
  {
    num: '01',
    title: 'تكامل بيانات السوق الفوري والآجل',
    desc: 'تقوم المنصة بقراءة أسعار ZEC/USDT وبيانات العقود المفتوحة Open Interest والتمويل ومؤشر BTC القائد لضمان عدم بناء إشارة على بيانات معزولة أو منقطعة.',
  },
  {
    num: '02',
    title: 'حماية صارمة لسلامة البيانات قبل الإشارة',
    desc: 'لا يُسمح بأي إشارة تداول عند تقادم البيانات أو تعارض ترتيب وقف الخسارة والأهداف، كما يمنع تداخل الإشارات على نفس الشمعة أو فتح صفقة مزدوجة.',
  },
  {
    num: '03',
    title: 'مرونة محسوبة بين السكالب السريع والوضع المؤسسي',
    desc: 'يمكن للمتداول ضبط سرعة الفرص في وضع Fast Scalp مع الاحتفاظ بحدود المخاطرة التكيفية عند تتابع الخسائر أو التذبذب الحاد.',
  },
  {
    num: '04',
    title: 'شفافية تقييم الأداء (Shadow Quality)',
    desc: 'تعرض المنصة نتائج وصفية للنافذة المحتفظ بها في الذاكرة فقط، مع إبراز عدد الصفقات المحسومة ونسبة الربح وصافي R وتكاليف الاحتكاك بشكل منفصل لكل سوق وفئة.',
  },
];

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-14 space-y-16">
      {/* Intro Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
          <p className="text-xs font-medium text-slate-400">تعريف بالمنصة · ZecPulse</p>
          <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-slate-50 [text-wrap:balance]">
            بيئة تحليل رقمية مخصصة لفهم حركة ZEC/USDT بدقة وانضباط
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            طُوّرت ZecPulse لتقليل التشتت بين عشرات المؤشرات والمنصات. بدلاً من إشارات عشوائية،
            تقدم المنصة إطاراً منظماً يجمع سلوك السعر، تدفقات السيولة، الفريمات الكبرى، وإدارة
            المخاطر في واجهة واحدة سريعة وواضحة على الحاسوب والجوال.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
            >
              إنشاء حساب والبدء
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="px-5 py-2.5 rounded-md border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
            >
              تحدث مع الفريق
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 flex">
          <div className="w-full min-h-[260px] lg:h-full rounded-lg overflow-hidden border border-slate-800/90 bg-gradient-to-br from-[#111723] to-[#0B0F17]">
            <img
              src={aboutImage}
              alt="مزامنة بيانات السوق الفوري والعقود الآجلة في منصة ZecPulse"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Architectural Pillars */}
      <section className="space-y-8">
        <h2 className="text-2xl font-bold text-slate-50">كيف تعمل المنصة؟</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PILLARS.map((item) => (
            <div
              key={item.num}
              className="bg-[#111723] border border-slate-800/90 rounded-lg p-6 space-y-2.5"
            >
              <div dir="ltr" className="text-xs font-mono text-amber-400 w-fit">
                {item.num}.
              </div>
              <h3 className="text-base font-semibold text-slate-100">{item.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Risk & Transparency Notice */}
      <section className="bg-[#111723] border border-slate-800/90 rounded-lg p-6 sm:p-8 space-y-3">
        <h2 className="text-lg font-semibold text-slate-100">إخلاء المسؤولية والتحذير من المخاطر</h2>
        <p className="text-sm text-slate-400 leading-relaxed max-w-3xl">
          تُقدم ZecPulse أدوات تحليل فني وبيانات وصفية لأغراض تعليمية وتنظيمية فقط، ولا تُعد توصية
          مالية أو ضماناً لتحقيق أرباح. ينطوي تداول العملات الرقمية والعقود الآجلة على مخاطر عالية،
          ويظل قرار الدخول وإدارة رأس المال مسؤولية المستخدم بالكامل.
        </p>
      </section>
    </div>
  );
};
