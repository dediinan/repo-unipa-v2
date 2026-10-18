import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { useStore } from '../lib/store';
import type { ImportJob } from '../lib/types';
import { DataTable, Dialog, Empty, PageHeader } from '../components/ui';

export default function History() {
  const { t } = useTranslation();
  const { data } = useStore();
  const [sel, setSel] = useState<ImportJob | null>(null);
  const columns: ColumnDef<ImportJob, unknown>[] = [
    { header: t('hist.file'), accessorKey: 'file_name' },
    { header: t('hist.dataset'), accessorKey: 'dataset' },
    { header: t('hist.by'), accessorKey: 'uploaded_by' },
    { id: 'at', header: t('hist.at'), accessorFn: (j) => j.created_at, cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
    { id: 'status', header: t('hist.status'), accessorFn: (j) => t(`hist.${j.status}`), cell: ({ row }) => <span className={row.original.status === 'success' ? 'text-green-800' : 'text-red-800'}>{row.original.status === 'success' ? '✔ ' : '✖ '}{t(`hist.${row.original.status}`)}</span> },
    { header: t('hist.ok'), accessorKey: 'rows_ok' }, { header: t('hist.rejected'), accessorKey: 'rows_rejected' },
    { header: t('hist.added'), accessorKey: 'rows_added' }, { header: t('hist.updated'), accessorKey: 'rows_updated' },
    { id: 'act', header: '', enableSorting: false, cell: ({ row }) => <button className="btn btn-secondary" onClick={() => setSel(row.original)}>{t('common.detail')}</button> },
  ];
  return (
    <div>
      <PageHeader title={t('hist.title')} />
      {data.importJobs.length === 0 ? <div className="card"><Empty>{t('hist.none')}</Empty></div> : <DataTable data={data.importJobs} columns={columns} caption="history" />}
      <Dialog open={!!sel} title={t('hist.detail')} onClose={() => setSel(null)} footer={<button className="btn btn-secondary" onClick={() => setSel(null)}>{t('common.close')}</button>}>
        {sel && (
          <div className="text-sm">
            <p>{sel.file_name} · {sel.dataset} · {t(`hist.${sel.status}`)}</p>
            {sel.failure_reason && <p role="alert" className="my-2 text-red-800">{sel.failure_reason}</p>}
            <h3 className="mb-1 mt-3 font-semibold">{t('hist.errors')}</h3>
            {sel.errors.length === 0 ? <p>{t('hist.noErrors')}</p> : (
              <div className="max-h-64 overflow-auto rounded border"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">{t('imp.row')}</th><th className="th">{t('imp.column')}</th><th className="th">{t('imp.message')}</th></tr></thead>
                <tbody className="divide-y">{sel.errors.map((e, i) => <tr key={i}><td className="td">{e.row}</td><td className="td">{e.column}</td><td className="td">{e.severity === 'warning' ? '⚠ ' : '✖ '}{e.message}</td></tr>)}</tbody></table></div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
