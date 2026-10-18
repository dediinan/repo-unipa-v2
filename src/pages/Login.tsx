import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore, SUPABASE_CONFIGURED } from '../lib/store';
import { DemoBadge } from '../components/ui';
import { setLang } from '../lib/i18n';
import type { Role } from '../lib/types';

const DEMO_USERS: { id: string; role: Role }[] = [
  { id: 'u-admin', role: 'admin' }, { id: 'u-pimpinan', role: 'pimpinan' }, { id: 'u-dekan', role: 'dekan' },
  { id: 'u-kaprodi', role: 'kaprodi' }, { id: 'u-dosen', role: 'dosen' },
];

export default function Login() {
  const { t, i18n } = useTranslation();
  const { user, loginDemo } = useStore();
  const nav = useNavigate();
  if (user) return <Navigate to="/" replace />;
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('app.title')}</h1>
        <select aria-label={t('common.language')} className="input !w-auto" value={i18n.language} onChange={(e) => setLang(e.target.value as 'id' | 'en')}>
          <option value="id">Indonesia</option><option value="en">English</option>
        </select>
      </div>

      <section className="card" aria-labelledby="prod">
        <h2 id="prod" className="mb-2 text-lg font-semibold">{t('login.prodTitle')}</h2>
        <p role="note" className="mb-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          {SUPABASE_CONFIGURED ? 'Supabase terdeteksi, namun adaptor autentikasi/data produksi belum diimplementasikan pada build ini (lihat README).' : t('login.prodDisabled')}
        </p>
        <form onSubmit={(e) => e.preventDefault()} aria-disabled="true">
          <label className="label" htmlFor="email">{t('login.email')}</label>
          <input id="email" className="input mb-2" type="email" disabled autoComplete="username" />
          <label className="label" htmlFor="pw">{t('login.password')}</label>
          <input id="pw" className="input mb-3" type="password" disabled autoComplete="current-password" />
          <button className="btn btn-primary" disabled type="submit" title={t('login.prodDisabled')}>{t('login.submit')}</button>
        </form>
      </section>

      <section className="card" aria-labelledby="demo">
        <div className="mb-2 flex items-center gap-2"><h2 id="demo" className="text-lg font-semibold">{t('login.demoTitle')}</h2><DemoBadge /></div>
        <p className="mb-3 text-sm text-slate-600">{t('login.demoBody')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {DEMO_USERS.map((u) => (
            <button key={u.id} className="btn btn-secondary justify-start" onClick={() => { loginDemo(u.id); nav('/'); }}>
              {t('login.enterAs', { role: t(`roles.${u.role}`) })}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
