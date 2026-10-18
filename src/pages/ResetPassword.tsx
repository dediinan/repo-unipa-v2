import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { ErrorBox, Field, useToast } from '../components/ui';

export default function ResetPassword() {
  const { t } = useTranslation();
  const { recovery, setNewPassword } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!recovery) return (
    <div className="mx-auto mt-16 max-w-md card"><p role="alert" className="mb-3 text-sm">{t('auth.resetInvalid')}</p><Link className="btn btn-secondary" to="/masuk">{t('auth.backToLogin')}</Link></div>
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (pw.length < 10) { setErr(t('auth.pwShort')); return; }
    if (pw !== pw2) { setErr(t('auth.pwMismatch')); return; }
    setBusy(true);
    const m = await setNewPassword(pw);
    setBusy(false);
    if (m) setErr(m); else { toast('success', t('auth.pwSaved')); nav('/'); }
  };
  return (
    <div className="mx-auto mt-16 max-w-md card">
      <h1 className="mb-3 text-lg font-semibold">{t('auth.resetTitle')}</h1>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <Field label={t('auth.newPw')} htmlFor="np"><input id="np" className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label={t('auth.confirmPw')} htmlFor="np2"><input id="np2" className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        {err && <div className="mb-3"><ErrorBox message={err} /></div>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{t('auth.saveNewPw')}</button>
      </form>
    </div>
  );
}
