import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { AlertTriangle, ArrowDown, CalendarDays, ArrowUp, CheckCircle2, Circle, Loader2, XCircle, Clock, X } from 'lucide-react';
import clsx from 'clsx';
import type { ValidityStatus } from '../lib/types';
import { useStore } from '../lib/store';
import { formatDMY, maskDMY, parseDMY } from '../lib/accreditation';

/* ---------- Status badges: teks + ikon + warna (warna bukan satu-satunya pembeda) ---------- */
const STATUS_STYLE: Record<ValidityStatus, { cls: string; Icon: typeof Circle }> = {
  active: { cls: 'bg-green-100 text-green-800 border-green-300', Icon: CheckCircle2 },
  expiring: { cls: 'bg-amber-100 text-amber-900 border-amber-300', Icon: Clock },
  expired: { cls: 'bg-red-100 text-red-800 border-red-300', Icon: XCircle },
  incomplete: { cls: 'bg-slate-100 text-slate-700 border-slate-300', Icon: Circle },
};
export function StatusBadge({ status }: { status: ValidityStatus }) {
  const { t } = useTranslation();
  const { cls, Icon } = STATUS_STYLE[status];
  return (
    <span data-testid={`status-${status}`} className={clsx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', cls)}>
      <Icon className="h-3 w-3" aria-hidden /> {t(`status.${status}`)}
    </span>
  );
}
export function RenewalBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 whitespace-nowrap">{t(`renewal.${status}`)}</span>;
}
export const DemoBadge = ({ always = false }: { always?: boolean }) => {
  const { t } = useTranslation();
  const { isDemo } = useStore();
  if (!isDemo && !always) return null;
  return <span className="rounded border border-violet-300 bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">{t('app.demo')}</span>;
};

/* ---------- State boxes ---------- */
export function Loading() {
  const { t } = useTranslation();
  return <div role="status" className="flex items-center gap-2 p-6 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('common.loading')}</div>;
}
export function Empty({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  return <div className="p-6 text-center text-sm text-slate-600">{children ?? t('common.empty')}</div>;
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="flex-1"><strong>{t('common.error')}:</strong> {message}</div>
      {onRetry && <button className="btn btn-secondary" onClick={onRetry}>{t('common.retry')}</button>}
    </div>
  );
}
export function NoPermission() {
  const { t } = useTranslation();
  return (
    <div role="alert" data-testid="no-permission" className="mx-auto mt-10 max-w-md card text-center">
      <h2 className="text-lg font-semibold">{t('noPermission.title')}</h2>
      <p className="mt-2 text-sm text-slate-600">{t('noPermission.body')}</p>
      <a className="btn btn-primary mt-4" href="/">{t('noPermission.back')}</a>
    </div>
  );
}
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">{title}</h1><div className="flex flex-wrap items-center gap-2">{children}</div></div>;
}

/* ---------- Toasts (aria-live) ---------- */
interface Toast { id: number; kind: 'success' | 'error'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 6000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} role={i.kind === 'error' ? 'alert' : 'status'} className={clsx('flex items-start gap-2 rounded-md border px-3 py-2 text-sm shadow-lg', i.kind === 'success' ? 'border-green-300 bg-green-50 text-green-900' : 'border-red-300 bg-red-50 text-red-900')}>
            {i.kind === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4" aria-hidden /> : <XCircle className="mt-0.5 h-4 w-4" aria-hidden />}
            <span>{i.text}</span>
            <button aria-label="Tutup" className="ml-2" onClick={() => setItems((x) => x.filter((k) => k.id !== i.id))}><X className="h-3 w-3" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Dialog (native <dialog>: fokus terjebak, Esc menutup) ---------- */
export function Dialog({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    if (!open && d.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
  }, [open]);
  const titleId = useRef(`dlg-${Math.random().toString(36).slice(2)}`).current;
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }} className="w-[calc(100vw-2rem)] max-w-lg rounded-lg p-0 shadow-xl backdrop:bg-black/40">
      {open && (
        <div className="max-h-[85vh] overflow-y-auto p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            <button className="rounded p-1 hover:bg-slate-100" aria-label={t('common.close')} onClick={onClose}><X className="h-4 w-4" /></button>
          </div>
          <div>{children}</div>
          {footer && <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, danger, onConfirm, onClose }: { open: boolean; title: string; body: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} title={title} onClose={onClose} footer={<>
      <button className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
      <button className={clsx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm}>{confirmLabel ?? t('common.confirm')}</button>
    </>}>
      <p className="text-sm text-slate-700">{body}</p>
    </Dialog>
  );
}

/* ---------- Field ---------- */
export function Field({ label, error, children, htmlFor }: { label: string; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="mb-3">
      <label htmlFor={htmlFor} className="label">{label}</label>
      {children}
      {error && <p id={`${htmlFor}-err`} role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/* ---------- DateField: tampil DD/MM/YYYY, dipilih lewat kalender atau diketik; nilai disimpan sebagai YYYY-MM-DD ---------- */
export function DateField({ id, value, onChange, invalid, pickLabel }: { id: string; value: string; onChange: (iso: string) => void; invalid?: boolean; pickLabel: string }) {
  const [text, setText] = useState(formatDMY(value));
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => { setText((cur) => (parseDMY(cur) === value || (value === '' && cur === '') ? cur : formatDMY(value))); }, [value]);
  const type = (raw: string) => {
    const m = maskDMY(raw);
    setText(m);
    if (m === '') onChange('');
    else onChange(parseDMY(m) ?? m); // belum lengkap/tidak valid: kirim teksnya agar validasi menolak dengan pesan jelas
  };
  const open = () => { const el = picker.current; if (!el) return; try { el.showPicker(); } catch { /* peramban lama: pakai ketikan */ } };
  return (
    <div className="relative flex gap-2">
      <div className="relative min-w-0 flex-1">
        <input id={id} className="input" inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" maxLength={10} value={text}
          aria-invalid={invalid || undefined} onChange={(e) => type(e.target.value)} onClick={open} />
        {/* input tanggal bawaan: tak terlihat, tepat di bawah kolom agar kalender muncul di dekatnya */}
        <input ref={picker} type="date" tabIndex={-1} aria-hidden="true" data-testid={`${id}-native`} className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
          value={parseDMY(text) ?? ''} onChange={(e) => { setText(formatDMY(e.target.value)); onChange(e.target.value); }} />
      </div>
      <button type="button" className="btn btn-secondary shrink-0" aria-label={pickLabel} title={pickLabel} onClick={() => { open(); }}>
        <CalendarDays size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/* ---------- DataTable: pencarian, sorting, pagination ---------- */
export function DataTable<T>({ data, columns, pageSize = 10, searchLabel, toolbar, emptyText, caption, onRowClick }: {
  data: T[]; columns: ColumnDef<T, unknown>[]; pageSize?: number; searchLabel?: string; toolbar?: ReactNode; emptyText?: string; caption: string; onRowClick?: (row: T) => void;
}) {
  const { t } = useTranslation();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [filter, setFilter] = useState('');
  const table = useReactTable({
    data, columns, state: { sorting, globalFilter: filter },
    onSortingChange: setSorting, onGlobalFilterChange: setFilter,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    globalFilterFn: (row, _id, value: string) => {
      const q = value.toLowerCase();
      return row.getAllCells().some((c) => { const v = c.getValue(); return (typeof v === 'string' || typeof v === 'number') && String(v).toLowerCase().includes(q); });
    },
  });
  const pages = Math.max(1, table.getPageCount());
  const idx = table.getState().pagination.pageIndex;
  const rows = table.getRowModel().rows;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[12rem] flex-1">
          <label className="label" htmlFor={`search-${caption}`}>{searchLabel ?? t('common.search')}</label>
          <input id={`search-${caption}`} className="input" type="search" value={filter} onChange={(e) => { setFilter(e.target.value); table.setPageIndex(0); }} placeholder={t('common.search')} />
        </div>
        {toolbar}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-max border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b bg-slate-50">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const s = h.column.getIsSorted();
                  return (
                    <th key={h.id} scope="col" className="th" aria-sort={s === 'asc' ? 'ascending' : s === 'desc' ? 'descending' : 'none'}>
                      {h.column.getCanSort() ? (
                        <button className="inline-flex items-center gap-1 uppercase" onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {s === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden /> : s === 'desc' ? <ArrowDown className="h-3 w-3" aria-hidden /> : null}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className={clsx(onRowClick && 'cursor-pointer hover:bg-slate-50')} onClick={onRowClick ? () => onRowClick(r.original) : undefined}>
                {r.getVisibleCells().map((c) => <td key={c.id} className="td">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>{emptyText}</Empty>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{t('common.rows', { count: table.getFilteredRowModel().rows.length })} · {t('common.page', { page: idx + 1, pages })}</span>
        <div className="flex gap-2">
          <button className="btn btn-secondary" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>{t('common.prev')}</button>
          <button className="btn btn-secondary" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>{t('common.next')}</button>
        </div>
      </div>
    </div>
  );
}

export function SelectField({ id, label, value, onChange, options, all = true }: { id: string; label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-[9rem]">
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {all && <option value="">{t('common.all')}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
