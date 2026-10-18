import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { ErrorBox } from '../components/ui';
import { setLang } from '../lib/i18n';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { t, i18n } = useTranslation();
  const { user, authAvailable, signIn, sendReset, loading } = useStore();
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
    <main className="auth-shell">
      <span className="auth-blob auth-blob-a" aria-hidden="true" />
      <span className="auth-blob auth-blob-b" aria-hidden="true" />
      <section className="auth-card" aria-labelledby="prod">
        <div className="auth-top">
          <div className="auth-brand">
            <span className="auth-mark" aria-hidden="true">U</span>
            <h1 className="auth-title">{t('app.title')}</h1>
          </div>
          <div className="auth-lang">
            <select aria-label={t('common.language')} value={i18n.language} onChange={(e) => setLang(e.target.value as 'id' | 'en')}>
              <option value="id">Indonesia</option><option value="en">English</option>
            </select>
          </div>
        </div>
        <h2 id="prod" className="auth-heading">{t('login.prodTitle')}</h2>
        <p className="auth-sub">{t('login.tagline')}</p>
        {!authAvailable
          ? <p role="note" className="auth-note auth-note-warn">{t('login.prodDisabled')}</p>
          : <p role="note" className="auth-note"><span className="auth-dot" aria-hidden="true" />{t('auth.prodReady')}</p>}
        <form onSubmit={(e) => void submit(e)} noValidate>
          <label className="auth-label" htmlFor="email">{t('login.email')}</label>
          <input id="email" className="auth-input" type="email" autoComplete="username" disabled={!authAvailable || busy} value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="auth-label" htmlFor="pw">{t('login.password')}</label>
          <input id="pw" className="auth-input" type="password" autoComplete="current-password" disabled={!authAvailable || busy} value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <div className="mt-4"><ErrorBox message={err} /></div>}
          {info && <p role="status" className="auth-note">{info}</p>}
          <button className="auth-submit" type="submit" disabled={!authAvailable || busy || loading} title={!authAvailable ? t('login.prodDisabled') : undefined}>{busy ? t('auth.signingIn') : t('login.submit')}</button>
          <button type="button" className="auth-link" disabled={!authAvailable || busy} onClick={() => void forgot()}>{t('auth.forgot')}</button>
        </form>
      </section>
    </main>
  );
}
