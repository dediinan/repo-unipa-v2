import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { useScoped } from '../lib/selectors';
import type { Role, UserRow } from '../lib/types';
import { Dialog, ConfirmDialog, Field, PageHeader, useToast } from '../components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES: Role[] = ['admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen'];

export default function UsersPage() {
  const { t } = useTranslation();
  const { user, data, setUserRole, setUserActive, addUser, removeInvite } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [edit, setEdit] = useState<{ u: UserRow; role: Role | ''; faculty: string; program: string } | null>(null);
  const [confirmRole, setConfirmRole] = useState(false);
  const [active, setActive] = useState<{ u: UserRow; active: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState<{ email: string; name: string; role: Role | ''; faculty: string; program: string } | null>(null);
  const [rmInvite, setRmInvite] = useState<{ id: string; email: string } | null>(null);
  const addNeedFaculty = add?.role === 'dekan';
  const addNeedProgram = add?.role === 'kaprodi' || add?.role === 'dosen';
  const addInvalid = !add || !EMAIL_RE.test(add.email.trim()) || !add.role || (addNeedFaculty && !add.faculty) || (addNeedProgram && !add.program);
  const submitAdd = async () => {
    if (!add || !add.role || addInvalid) return;
    const a = add; setBusy(true);
    try {
      const r = await addUser({ email: a.email, name: a.name, role: a.role as Role, faculty_id: a.role === 'dekan' ? a.faculty : null, program_id: a.role === 'kaprodi' || a.role === 'dosen' ? a.program : null });
      toast('success', t(r === 'assigned' ? 'usersAdd.assigned' : 'usersAdd.pending')); setAdd(null);
    } catch (e) { toast('error', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const roleLabel = (r: Role | null) => (r ? t(`roles.${r}`) : t('usersEdit.noRole'));
  const scopeText = (u: UserRow) => !u.role ? '—' : u.role === 'admin' || u.role === 'pimpinan' ? t('users.scopeUniv') : u.role === 'dekan' ? `${t('users.scopeFaculty')}: ${s.facMap.get(u.faculty_id ?? '')?.name ?? '—'}` : `${t('users.scopeProgram')}: ${s.progMap.get(u.program_id ?? '')?.name ?? '—'}`;
  const needFaculty = edit?.role === 'dekan';
  const needProgram = edit?.role === 'kaprodi' || edit?.role === 'dosen';
  const scopeMissing = !edit?.role || (needFaculty && !edit.faculty) || (needProgram && !edit?.program);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); toast('success', t('users.saved')); } catch (e) { toast('error', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title={t('users.title')}><button className="btn btn-primary" data-testid="add-user" onClick={() => setAdd({ email: '', name: '', role: '', faculty: '', program: '' })}>{t('usersAdd.button')}</button></PageHeader>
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
                  <td className="td">{roleLabel(u.role)}</td>
                  <td className="td">{scopeText(u)}</td>
                  <td className="td">{u.active ? t('users.accountActive') : t('users.accountInactive')}</td>
                  <td className="td">
                    <div className="flex gap-2">
                      <button className="btn btn-secondary" disabled={self} title={self ? t('users.self') : undefined} onClick={() => setEdit({ u, role: u.role ?? '', faculty: u.faculty_id ?? '', program: u.program_id ?? '' })}>{t('users.change')}<span className="sr-only">: {u.name}</span></button>
                      <button className="btn btn-secondary" disabled={self} title={self ? t('users.self') : undefined} onClick={() => setActive({ u, active: !u.active })}>{u.active ? t('users.deactivate') : t('users.activate')}<span className="sr-only">: {u.name}</span></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="card mt-4" aria-labelledby="pending-h" data-testid="pending-invites">
        <h2 id="pending-h" className="mb-2 font-semibold">{t('usersAdd.pendingTitle')}</h2>
        {data.invites.length === 0 ? <p className="text-sm text-slate-600">{t('usersAdd.pendingNone')}</p> : (
          <ul className="divide-y text-sm">{data.invites.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><strong>{i.email}</strong>{i.name ? ` (${i.name})` : ''} · {t(`roles.${i.role}`)} · {i.role === 'dekan' ? s.facMap.get(i.faculty_id ?? '')?.name ?? '—' : i.role === 'kaprodi' || i.role === 'dosen' ? s.progMap.get(i.program_id ?? '')?.name ?? '—' : t('users.scopeUniv')}</span>
              <button className="btn btn-secondary" onClick={() => setRmInvite({ id: i.id, email: i.email })}>{t('usersAdd.remove')}<span className="sr-only">: {i.email}</span></button>
            </li>))}
          </ul>
        )}
      </section>

      <section className="card mt-4">
        <h2 className="mb-2 font-semibold">{t('users.audit')}</h2>
        {data.audit.length === 0 ? <p className="text-sm text-slate-600">{t('common.none')}</p> : (
          <ul className="max-h-72 divide-y overflow-auto text-sm">{data.audit.slice(0, 30).map((a) => <li key={a.id} className="py-1"><span className="text-xs text-slate-500">{new Date(a.at).toLocaleString()}</span> · <strong>{a.actor}</strong> · {a.action} · {a.entity} · {a.detail}</li>)}</ul>
        )}
      </section>

      <Dialog open={!!add} title={t('usersAdd.title')} onClose={() => setAdd(null)}
        footer={<><button className="btn btn-secondary" onClick={() => setAdd(null)}>{t('common.cancel')}</button><button className="btn btn-primary" disabled={addInvalid || busy} title={addInvalid ? t('usersEdit.needScope') : undefined} onClick={() => void submitAdd()}>{t('usersAdd.save')}</button></>}>
        {add && (<>
          <p className="mb-3 text-sm text-slate-600">{t('usersAdd.hint')}</p>
          <Field label={t('usersAdd.email')} htmlFor="ua-email"><input id="ua-email" className="input" type="email" autoComplete="off" value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} /></Field>
          {add.email && !EMAIL_RE.test(add.email.trim()) && <p role="alert" className="mb-2 text-sm text-red-700">{t('usersAdd.emailInvalid')}</p>}
          <Field label={t('usersAdd.name')} htmlFor="ua-name"><input id="ua-name" className="input" autoComplete="off" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
          <Field label={t('usersEdit.role')} htmlFor="ua-role">
            <select id="ua-role" className="input" value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value as Role | '' })}>
              <option value="">{t('usersEdit.pick')}</option>{ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
          </Field>
          {addNeedFaculty && <Field label={t('usersEdit.faculty')} htmlFor="ua-fac"><select id="ua-fac" className="input" value={add.faculty} onChange={(e) => setAdd({ ...add, faculty: e.target.value })}><option value="">{t('usersEdit.pick')}</option>{data.faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
          {addNeedProgram && <Field label={t('usersEdit.program')} htmlFor="ua-prog"><select id="ua-prog" className="input" value={add.program} onChange={(e) => setAdd({ ...add, program: e.target.value })}><option value="">{t('usersEdit.pick')}</option>{data.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        </>)}
      </Dialog>
      <ConfirmDialog open={!!rmInvite} title={t('common.confirm')} body={rmInvite ? t('usersAdd.confirmRemove', { email: rmInvite.email }) : ''}
        onClose={() => setRmInvite(null)} onConfirm={() => { if (!rmInvite) return; const r = rmInvite; setRmInvite(null); void run(() => removeInvite(r.id)); }} />
      <Dialog open={!!edit && !confirmRole} title={edit ? t('usersEdit.title', { name: edit.u.name }) : ''} onClose={() => setEdit(null)}
        footer={<><button className="btn btn-secondary" onClick={() => setEdit(null)}>{t('common.cancel')}</button><button className="btn btn-primary" disabled={scopeMissing} title={scopeMissing ? t('usersEdit.needScope') : undefined} onClick={() => setConfirmRole(true)}>{t('usersEdit.apply')}</button></>}>
        {edit && (<>
          <Field label={t('usersEdit.role')} htmlFor="ue-role">
            <select id="ue-role" className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role | '' })}>
              <option value="">{t('usersEdit.pick')}</option>{ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
          </Field>
          {needFaculty && <Field label={t('usersEdit.faculty')} htmlFor="ue-fac"><select id="ue-fac" className="input" value={edit.faculty} onChange={(e) => setEdit({ ...edit, faculty: e.target.value })}><option value="">{t('usersEdit.pick')}</option>{data.faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
          {needProgram && <Field label={t('usersEdit.program')} htmlFor="ue-prog"><select id="ue-prog" className="input" value={edit.program} onChange={(e) => setEdit({ ...edit, program: e.target.value })}><option value="">{t('usersEdit.pick')}</option>{data.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        </>)}
      </Dialog>
      <ConfirmDialog open={confirmRole && !!edit} title={t('common.confirm')} body={edit?.role ? t('users.confirmRole', { name: edit.u.name, role: roleLabel(edit.role) }) : ''}
        onClose={() => setConfirmRole(false)}
        onConfirm={() => { if (!edit || !edit.role) return; const e = edit; setConfirmRole(false); setEdit(null); void run(() => setUserRole(e.u.id, e.role as Role, { faculty_id: e.role === 'dekan' ? e.faculty : null, program_id: e.role === 'kaprodi' || e.role === 'dosen' ? e.program : null })); }} />
      <ConfirmDialog open={!!active} title={t('common.confirm')} body={active ? t('users.confirmActive', { action: active.active ? t('users.activate') : t('users.deactivate'), name: active.u.name }) : ''}
        onClose={() => setActive(null)} onConfirm={() => { if (!active) return; const a = active; setActive(null); void run(() => setUserActive(a.u.id, a.active)); }} />
      {busy && <span className="sr-only" role="status">{t('common.loading')}</span>}
    </div>
  );
}
