import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { useScoped } from '../lib/selectors';
import type { AppUser, Role } from '../lib/types';
import { ConfirmDialog, PageHeader, useToast } from '../components/ui';

const ROLES: Role[] = ['admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen'];

export default function UsersPage() {
  const { t } = useTranslation();
  const { user, data, setUserRole, setUserActive } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [pending, setPending] = useState<{ kind: 'role'; u: AppUser; role: Role } | { kind: 'active'; u: AppUser; active: boolean } | null>(null);

  const scopeText = (u: AppUser) => u.role === 'admin' || u.role === 'pimpinan' ? t('users.scopeUniv') : u.role === 'dekan' ? `${t('users.scopeFaculty')}: ${s.facMap.get(u.faculty_id ?? '')?.name ?? '—'}` : `${t('users.scopeProgram')}: ${s.progMap.get(u.program_id ?? '')?.name ?? '—'}`;

  const apply = () => {
    if (!pending) return;
    try {
      if (pending.kind === 'role') setUserRole(pending.u.id, pending.role); else setUserActive(pending.u.id, pending.active);
      toast('success', t('users.saved'));
    } catch (e) { toast('error', e instanceof Error ? e.message : String(e)); }
    setPending(null);
  };
  const body = !pending ? '' : pending.kind === 'role'
    ? t('users.confirmRole', { name: pending.u.name, role: t(`roles.${pending.role}`) })
    : t('users.confirmActive', { action: pending.active ? t('users.activate') : t('users.deactivate'), name: pending.u.name });

  return (
    <div>
      <PageHeader title={t('users.title')} />
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full min-w-max">
          <caption className="sr-only">{t('users.title')}</caption>
          <thead className="border-b bg-slate-50"><tr>{['name', 'email', 'role', 'scope', 'account'].map((k) => <th key={k} scope="col" className="th">{t(`users.${k}`)}</th>)}<th className="th" /></tr></thead>
          <tbody className="divide-y">
            {data.users.map((u) => {
              const self = u.id === user?.id;
              return (
                <tr key={u.id}>
                  <td className="td">{u.name}</td><td className="td">{u.email}</td>
                  <td className="td">
                    <label className="sr-only" htmlFor={`role-${u.id}`}>{t('users.change')}: {u.name}</label>
                    <select id={`role-${u.id}`} className="input !w-auto" value={u.role} disabled={self} title={self ? t('users.self') : undefined} onChange={(e) => setPending({ kind: 'role', u, role: e.target.value as Role })}>
                      {ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
                    </select>
                  </td>
                  <td className="td">{scopeText(u)}</td>
                  <td className="td">{u.active ? t('users.accountActive') : t('users.accountInactive')}</td>
                  <td className="td"><button className="btn btn-secondary" disabled={self} title={self ? t('users.self') : undefined} onClick={() => setPending({ kind: 'active', u, active: !u.active })}>{u.active ? t('users.deactivate') : t('users.activate')}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="card mt-4">
        <h2 className="mb-2 font-semibold">{t('users.audit')}</h2>
        {data.audit.length === 0 ? <p className="text-sm text-slate-600">{t('common.none')}</p> : (
          <ul className="max-h-72 divide-y overflow-auto text-sm">{data.audit.slice(0, 30).map((a) => <li key={a.id} className="py-1"><span className="text-xs text-slate-500">{new Date(a.at).toLocaleString()}</span> · <strong>{a.actor}</strong> · {a.action} · {a.entity} · {a.detail}</li>)}</ul>
        )}
      </section>
      <ConfirmDialog open={!!pending} title={t('common.confirm')} body={body} onConfirm={apply} onClose={() => setPending(null)} />
    </div>
  );
}
