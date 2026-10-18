import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setLang } from '../lib/i18n';
import { Field, PageHeader, useToast } from '../components/ui';

function get(k: string, d: string) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }
function put(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [density, setDensity] = useState(get('unipa.density', 'comfortable'));
  const [collapsed, setCollapsed] = useState(get('unipa.sidebarCollapsed', '0') === '1');
  const apply = (d: string) => { document.documentElement.dataset.density = d; };
  return (
    <div>
      <PageHeader title={t('set.title')} />
      <div className="card max-w-md">
        <Field label={t('set.language')} htmlFor="s-lang">
          <select id="s-lang" className="input" value={i18n.language} onChange={(e) => { setLang(e.target.value as 'id' | 'en'); toast('success', t('set.saved')); }}>
            <option value="id">Bahasa Indonesia</option><option value="en">English</option>
          </select>
        </Field>
        <Field label={t('set.density')} htmlFor="s-dens">
          <select id="s-dens" className="input" value={density} onChange={(e) => { setDensity(e.target.value); put('unipa.density', e.target.value); apply(e.target.value); toast('success', t('set.saved')); }}>
            <option value="comfortable">{t('set.comfortable')}</option><option value="compact">{t('set.compact')}</option>
          </select>
        </Field>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={collapsed} onChange={(e) => { setCollapsed(e.target.checked); put('unipa.sidebarCollapsed', e.target.checked ? '1' : '0'); toast('success', t('set.saved')); }} />{t('set.sidebar')}</label>
        <p className="text-xs text-slate-600">{t('set.note')}</p>
      </div>
    </div>
  );
}
