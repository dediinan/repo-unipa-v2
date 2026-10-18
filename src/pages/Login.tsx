import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { useMode } from '../lib/mode';
import { DemoBadge, ErrorBox, Field } from '../components/ui';
import { setLang } from '../lib/i18n';
import type { Role } from '../lib/types';

const DEMO_USERS: { id: string; role: Role }[] = [
  { id: 'u-admin', role: 'admin' }, { id: 'u-pimpinan', role: 'pimpinan' }, { id: 'u-dekan', role: 'dekan' },
  { id: 'u-kaprodi', role: 'kaprodi' }, { id: 'u-dosen', role: 'dosen' },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { t, i18n } = useTranslation();
  const { user, authAvailable, signIn, sendReset, loading } = useStore();
  const { enterDemo } = useMode();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setInfo('');
    if (!EMAIL_RE.test(email.trim())) { setErr(t('auth.emailInvalid')); return; }
    if (!pw) { setErr(t('auth.pwRequired')); return; }
    setBusy(true);
    const m = await signIn(email, pw);
    setBusy(false);
    if (m) setErr(m); else nav('/');
  };
  const forgot = async () => {
    setErr(''); setInfo('');
    if (!EMAIL_RE.test(email.trim())) { setErr(t('auth.resetNeedEmail')); return; }
    setBusy(true);
    const m = await sendReset(email);
    setBusy(false);
    if (m) setErr(m); else setInfo(t('auth.resetSent'));
  };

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
        {!authAvailable
          ? <p role="note" className="mb-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">{t('login.prodDisabled')}</p>
          : <p role="note" className="mb-3 rounded border border-green-300 bg-green-50 p-2 text-sm text-green-900">{t('auth.prodReady')}</p>}
        <form onSubmit={(e) => void submit(e)} noValidate>
          <Field label={t('login.email')} htmlFor="email"><input id="email" className="input" type="email" autoComplete="username" disabled={!authAvailable || busy} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label={t('login.password')} htmlFor="pw"><input id="pw" className="input" type="password" autoComplete="current-password" disabled={!authAvailable || busy} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {err && <div className="mb-3"><ErrorBox message={err} /></div>}
          {info && <p role="status" className="mb-3 rounded border border-green-300 bg-green-50 p-2 text-sm text-green-900">{info}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" type="submit" disabled={!authAvailable || busy || loading} title={!authAvailable ? t('login.prodDisabled') : undefined}>{busy ? t('auth.signingIn') : t('login.submit')}</button>
            <button type="button" className="text-sm underline disabled:opacity-50" disabled={!authAvailable || busy} onClick={() => void forgot()}>{t('auth.forgot')}</button>
          </div>
        </form>
      </section>

      <section className="card" aria-labelledby="demo">
        <div className="mb-2 flex items-center gap-2"><h2 id="demo" className="text-lg font-semibold">{t('login.demoTitle')}</h2><DemoBadge always /></div>
        <p className="mb-3 text-sm text-slate-600">{t('login.demoBody')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {DEMO_USERS.map((u) => (
            <button key={u.id} className="btn btn-secondary justify-start" onClick={() => { enterDemo(u.id); nav('/'); }}>
              {t('login.enterAs', { role: t(`roles.${u.role}`) })}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
