import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppRoute =
  | 'index'
  | 'about'
  | 'auth'
  | 'profile'
  | 'vip'
  | 'deposit'
  | 'admin'
  | 'privacy'
  | 'contact'
  | 'dashboard';

interface PublicLayoutProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

const NAV_LINKS: { id: AppRoute; label: string }[] = [
  { id: 'index', label: 'الرئيسية' },
  { id: 'vip', label: 'باقات VIP' },
  { id: 'deposit', label: 'الإيداع' },
  { id: 'about', label: 'عن المنصة' },
  { id: 'contact', label: 'تواصل معنا' },
];

const EXTRA_LINKS: { id: AppRoute; label: string }[] = [
  { id: 'profile', label: 'الملف الشخصي' },
  { id: 'privacy', label: 'الخصوصية' },
  { id: 'dashboard', label: 'لوحة التداول' },
  { id: 'admin', label: 'الأدمن' },
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  currentRoute,
  onNavigate,
  children,
}) => {
  const { user, siteSettings } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (route: AppRoute) => {
    onNavigate(route);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B0F17]/95 backdrop-blur-sm border-b border-slate-800/80">
        <div className="max-w-[1240px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('index')}
            dir="ltr"
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer hover:text-amber-300 transition-colors"
          >
            ZecPulse
          </button>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
          >
            {NAV_LINKS.map((link) => {
              const active = currentRoute === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavClick(link.id)}
                  className={`py-1 border-b transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-slate-100 border-amber-400'
                      : 'border-transparent hover:text-slate-100 hover:border-slate-600'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick(user ? 'profile' : 'auth')}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'الملف الشخصي' : 'دخول / اشتراك'}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="فتح القائمة"
              className="md:hidden p-2 text-slate-300 hover:text-slate-50 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <nav
            aria-label="قائمة الجوال"
            className="md:hidden bg-[#0E131D] border-b border-slate-800 px-4 py-3 space-y-1"
          >
            {NAV_LINKS.map((link) => {
              const active = currentRoute === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavClick(link.id)}
                  className={`w-full text-right px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800/80 text-amber-300'
                      : 'text-slate-300 hover:bg-slate-800/40'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-800/80 space-y-1">
              {EXTRA_LINKS.map((link) => {
                const active = currentRoute === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => handleNavClick(link.id)}
                    className={`w-full text-right px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800/80 text-amber-300'
                        : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {siteSettings.maintenanceMode && currentRoute !== 'admin' && (
        <div className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 text-center text-xs text-amber-200">
          المنصة في وضع الصيانة المؤقتة حالياً. قد تكون بعض الخدمات محدودة مؤقتاً.
        </div>
      )}

      <main className="flex-1">{children}</main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 bg-[#0E131D]">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-1.5">
              <div
                dir="ltr"
                className="font-[family-name:var(--font-display)] text-base font-bold text-slate-100 w-fit"
              >
                ZecPulse
              </div>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                منصة تحليل ومراقبة سوق ZEC/USDT عبر بيانات Binance الفورية والآجلة مع تقييم وصفي
                موضوعي لإدارة المخاطر. لا تمثل المحتويات نصيحة استثمارية مباشرة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavClick(link.id)}
                  className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
              {EXTRA_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavClick(link.id)}
                  className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    link.id === 'dashboard'
                      ? 'hover:text-amber-300 text-slate-300'
                      : 'hover:text-slate-100'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} ZecPulse. جميع الحقوق محفوظة.</span>
            <span>تحليل كمي ومراقبة لحظية · ZEC/USDT</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
