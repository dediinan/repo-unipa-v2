import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Urutan hue kategorikal tetap (palet acuan tervalidasi). Warna mengikuti entitas, tidak pernah diputar ulang: lebih dari 8 -> "Lainnya". */
export const CAT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
/** Palet kedua untuk dimensi lain (mis. jenjang) agar warnanya tidak sama dengan warna fakultas pada halaman yang sama. */
export const CAT_ALT = ['#6250d6', '#e87ba4', '#008300', '#e34948', '#1baf7a', '#eda100'];
export const OTHER = '#94a3b8';
/** Warna status dicadangkan untuk makna keadaan (sama dengan Dashboard). */
export const STATUS_COLOR = { active: '#16a34a', expiring: '#d97706', expired: '#dc2626', incomplete: '#64748b' } as const;
const INK = '#475569'; // teks tetap memakai warna teks, bukan warna seri
const GRID = '#e2e8f0';

export interface Datum { name: string; value: number; color?: string }

/** Urutkan menurun, beri warna kategorikal tetap, lipat sisanya ke "Lainnya". */
export function categorize(rows: Datum[], other: string, max = CAT.length, palette: string[] = CAT): Datum[] {
  const sorted = [...rows].filter((r) => r.value > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  if (sorted.length <= max) return sorted.map((r, i) => ({ ...r, color: r.color ?? palette[i % palette.length] }));
  const head = sorted.slice(0, max - 1).map((r, i) => ({ ...r, color: r.color ?? palette[i % palette.length] }));
  return [...head, { name: other, value: sorted.slice(max - 1).reduce((s, r) => s + r.value, 0), color: OTHER }];
}
export const countBy = <T,>(items: T[], key: (x: T) => string): Datum[] => {
  const m = new Map<string, number>();
  for (const x of items) { const k = key(x) || '—'; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([name, value]) => ({ name, value }));
};

/** Kartu grafik: judul, grafik, dan tampilan tabel setara (aksesibilitas; warna bukan satu-satunya penanda). */
export function ChartCard({ title, testId, rows, children, empty }: { title: string; testId: string; rows: Datum[]; children: ReactNode; empty?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const [table, setTable] = useState(false);
  return (
    <section className="card" aria-labelledby={`${id}-h`} data-testid={testId}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <h2 id={`${id}-h`} className="text-sm font-semibold text-slate-800">{title}</h2>
        {!empty && <button type="button" className="text-xs text-slate-600 underline" aria-pressed={table} onClick={() => setTable((v) => !v)}>{table ? t('charts.viewChart') : t('charts.viewTable')}</button>}
      </div>
      {empty ? <p className="py-8 text-center text-sm text-slate-500">{t('charts.empty')}</p> : table ? (
        <table className="w-full text-sm"><caption className="sr-only">{title}</caption>
          <thead><tr><th scope="col" className="th">{t('charts.category')}</th><th scope="col" className="th text-right">{t('charts.count')}</th></tr></thead>
          <tbody className="divide-y">{rows.map((r) => <tr key={r.name}><td className="td">{r.name}</td><td className="td text-right tabular-nums">{r.value}</td></tr>)}</tbody>
        </table>
      ) : children}
    </section>
  );
}

const tip = { contentStyle: { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }, cursor: { fill: 'rgba(100,116,139,0.08)' } };

/** Batang tunggal. horizontal untuk nama panjang; vertikal untuk urutan (mis. tahun). */
export function BarCard({ title, testId, data, horizontal, single, unit }: { title: string; testId: string; data: Datum[]; horizontal?: boolean; single?: boolean; unit: string }) {
  const h = horizontal ? Math.max(180, data.length * 34 + 30) : 220;
  return (
    <ChartCard title={title} testId={testId} rows={data} empty={data.length === 0}>
      <div role="img" aria-label={`${title}: ${data.map((d) => `${d.name} ${d.value}`).join(', ')}`} style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 16, right: 28, left: 0, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" horizontal={!horizontal} vertical={!!horizontal} />
            {horizontal
              ? <><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} /></>
              : <><XAxis dataKey="name" tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} width={32} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} /></>}
            <Tooltip {...tip} formatter={(v) => [`${v} ${unit}`, '']} separator="" />
            <Bar dataKey="value" radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
              {data.map((d, i) => <Cell key={d.name} fill={single ? CAT[0] : d.color ?? CAT[i % CAT.length]} />)}
              <LabelList dataKey="value" position={horizontal ? 'right' : 'top'} style={{ fontSize: 11, fill: INK }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

/** Donat untuk bagian-dari-keseluruhan (<= 6 bagian) dengan legenda berisi jumlah dan persen. */
export function DonutCard({ title, testId, data, totalLabel }: { title: string; testId: string; data: Datum[]; totalLabel: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const shown = data.filter((d) => d.value > 0);
  return (
    <ChartCard title={title} testId={testId} rows={data} empty={total === 0}>
      <div className="flex flex-wrap items-center gap-4">
        <div role="img" aria-label={`${title}: ${shown.map((d) => `${d.name} ${d.value}`).join(', ')}`} className="relative h-44 w-44 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={shown} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={shown.length > 1 ? 2 : 0} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
                {shown.map((d, i) => <Cell key={d.name} fill={d.color ?? CAT[i % CAT.length]} />)}
              </Pie>
              <Tooltip {...tip} formatter={(v, n) => [`${v} (${Math.round((Number(v) / total) * 100)}%)`, n]} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div><div className="text-2xl font-bold text-slate-800 tabular-nums">{total}</div><div className="text-[11px] text-slate-500">{totalLabel}</div></div></div>
        </div>
        <ul className="min-w-[8rem] flex-1 space-y-1.5 text-sm">
          {shown.map((d, i) => (
            <li key={d.name} className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.color ?? CAT[i % CAT.length] }} /><span className="flex-1 text-slate-700">{d.name}</span><span className="tabular-nums text-slate-900">{d.value}</span><span className="w-10 text-right text-xs tabular-nums text-slate-500">{Math.round((d.value / total) * 100)}%</span></li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

/** Batang bertumpuk horizontal (mis. status akreditasi per fakultas); jeda 2px antar segmen. */
export function StackedCard({ title, testId, rows, series, unit }: { title: string; testId: string; rows: Record<string, string | number>[]; series: { key: string; label: string; color: string }[]; unit: string }) {
  const flat: Datum[] = rows.map((r) => ({ name: String(r.name), value: series.reduce((s, x) => s + Number(r[x.key] ?? 0), 0) }));
  const h = Math.max(200, rows.length * 38 + 70);
  return (
    <ChartCard title={title} testId={testId} rows={flat} empty={rows.length === 0}>
      <div role="img" aria-label={`${title}: ${rows.map((r) => `${r.name} ${series.map((x) => `${x.label} ${r[x.key] ?? 0}`).join(' ')}`).join('; ')}`} style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }} barCategoryGap="24%">
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} />
            <Tooltip {...tip} formatter={(v, n) => [`${v} ${unit}`, n]} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: INK }}>{v}</span>} />
            {series.map((x, i) => <Bar key={x.key} dataKey={x.key} name={x.label} stackId="a" fill={x.color} stroke="#fff" strokeWidth={2} maxBarSize={26} radius={i === series.length - 1 ? [0, 4, 4, 0] : 0} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export const ChartGrid = ({ children }: { children: ReactNode }) => <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="chart-grid">{children}</div>;
