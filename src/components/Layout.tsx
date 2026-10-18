import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, ChevronLeft, ChevronRight, FileText, FolderOpen, Gauge, GraduationCap, History, LogOut, Menu, Settings, ShieldCheck, Upload, Users, X, FileSpreadsheet } from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../lib/store';
import { canAccessPage, type PageKey } from '../lib/permissions';
import { setLang } from '../lib/i18n';
import { DemoBadge, ErrorBox } from './ui';
import { useScoped } from '../lib/selectors';

export const NAV: { key: PageKey; path: string; icon: typeof Gauge }[] = [
  { key: 'dashboard', path: '/', icon: Gauge },
  { key: 'accreditation', path: '/akreditasi', icon: ShieldCheck },
  { key: 'academic', path: '/akademik', icon: GraduationCap },
  { key: 'import', path: '/impor', icon: Upload },
  { key: 'documents', path: '/dokumen', icon: FolderOpen },
  { key: 'reports', path: '/laporan', icon: FileSpreadsheet },
  { key: 'users', path: '/pengguna', icon: Users },
  { key: 'history', path: '/riwayat-impor', icon: History },
  { key: 'settings', path: '/pengaturan', icon: Settings },
];

function readCollapsed() { try { return localStorage.getItem('unipa.sidebarCollapsed') === '1'; } catch { return false; } }

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, logout, loadError, reload } = useStore();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawer, setDrawer] = useState(false);
  const [bell, setBell] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const { accreditations } = useScoped();

  useEffect(() => { setDrawer(false); setBell(false); }, [loc.pathname]);
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem('unipa.sidebarCollapsed', c ? '0' : '1'); } catch { /* ignore */ } return !c; });

  const items = NAV.filter((n) => user && canAccessPage(user.role, n.key));
  const current = NAV.find((n) => (n.path === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.path)));
  const title = current ? t(`nav.${current.key}`) : t('app.title');
  const alerts = useMemo(() => accreditations.filter((a) => a.validity === 'expiring' || a.validity === 'expired').slice(0, 8), [accreditations]);

  const sidebar = (mobile: boolean) => (
    <nav aria-label="Navigasi utama" className="flex h-full flex-col gap-1 p-2">
      <div className={clsx('mb-2 flex items-center gap-2 px-2 py-2 font-semibold text-brand-700', collapsed && !mobile && 'justify-center')}>
        <FileText className="h-5 w-5 shrink-0" aria-hidden />
        {(!collapsed || mobile) && <span className="text-sm leading-tight">{t('app.title')}</span>}
      </div>
      {items.map((n) => (
        <NavLink key={n.key} to={n.path} end={n.path === '/'} title={t(`nav.${n.key}`)}
          className={({ isActive }) => clsx('flex items-center gap-3 rounded-md px-3 py-2 text-sm', isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100', collapsed && !mobile && 'justify-center px-2')}>
          <n.icon className="h-4 w-4 shrink-0" aria-hidden />
          {(!collapsed || mobile) && <span>{t(`nav.${n.key}`)}</span>}
          {collapsed && !mobile && <span className="sr-only">{t(`nav.${n.key}`)}</span>}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">{t('common.skipToContent')}</a>
      <aside className={clsx('sticky top-0 hidden h-screen shrink-0 border-r bg-white md:block', collapsed ? 'w-16' : 'w-64')}>
        {sidebar(false)}
        <button className="absolute bottom-3 right-2 rounded p-1 text-slate-500 hover:bg-slate-100" onClick={toggle} aria-label={collapsed ? t('common.expand') : t('common.collapse')}>
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="relative h-full w-72 max-w-[85vw] bg-white shadow-xl">
            <button className="absolute right-2 top-2 rounded p-1" aria-label={t('common.close')} onClick={() => setDrawer(false)}><X className="h-4 w-4" /></button>
            {sidebar(true)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b bg-white px-3 py-2 sm:px-4">
          <button className="btn btn-secondary md:hidden" aria-label={t('common.openMenu')} onClick={() => setDrawer(true)}><Menu className="h-4 w-4" /></button>
          <div className="min-w-0 flex-1">
            <nav aria-label="Breadcrumb" className="truncate text-xs text-slate-500">UNIPA / <span aria-current="page">{title}</span></nav>
            <div className="truncate text-sm font-semibold">{title}</div>
          </div>
          <DemoBadge />
          <div>
            <label htmlFor="lang" className="sr-only">{t('common.language')}</label>
            <select id="lang" className="input !w-auto !py-1" value={i18n.language} onChange={(e) => setLang(e.target.value as 'id' | 'en')}>
              <option value="id">Indonesia</option><option value="en">English</option>
            </select>
          </div>
          <div className="relative">
            <button className="btn btn-secondary relative" aria-label={t('common.notifications')} aria-expanded={bell} onClick={() => setBell((b) => !b)}>
              <Bell className="h-4 w-4" aria-hidden />
              {alerts.length > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1 text-[10px] text-white">{alerts.length}</span>}
            </button>
            {bell && (
              <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md border bg-white p-2 shadow-lg">
                {alerts.length === 0 ? <p className="p-2 text-sm text-slate-600">{t('common.noNotifications')}</p> : (
                  <ul className="max-h-72 divide-y overflow-y-auto text-sm">
                    {alerts.map((a) => (
                      <li key={a.id} className="p-2"><div className="font-medium">{a.program_name}</div>
                        <div className="text-xs text-slate-600">{t(`status.${a.validity}`)} · {a.days !== null && (a.days < 0 ? t('acc.daysOver', { count: -a.days }) : t('acc.daysFmt', { count: a.days }))}</div></li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          {user && (
            <div className="flex items-center gap-2">
              <div className="hidden text-right text-xs sm:block"><div className="font-medium">{user.name}</div><div className="text-slate-500">{t(`roles.${user.role}`)}</div></div>
              <button className="btn btn-secondary" onClick={() => { void logout().then(() => nav('/masuk')); }}><LogOut className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">{t('common.logout')}</span><span className="sr-only sm:hidden">{t('common.logout')}</span></button>
            </div>
          )}
        </header>
        <main id="main" className="min-w-0 flex-1 p-3 sm:p-4 lg:p-6">{loadError && <div className="mb-3"><ErrorBox message={loadError} onRetry={() => void reload()} /></div>}<Outlet /></main>
      </div>
    </div>
  );
}
