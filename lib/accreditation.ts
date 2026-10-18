import type { ValidityStatus } from './types';

export const EXPIRING_WINDOW_DAYS = 180;
export const TIME_ZONE = 'Asia/Jayapura';

/** Tanggal kalender hari ini (YYYY-MM-DD) pada zona waktu Asia/Jayapura. */
export function todayJayapura(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Parse tanggal kalender ketat YYYY-MM-DD; mengembalikan null bila tidak valid. */
/** YYYY-MM-DD -> DD/MM/YYYY (tampilan). Nilai kosong/tidak valid dikembalikan apa adanya ('' bila kosong). */
export function formatDMY(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
/** Ketikan DD/MM/YYYY -> YYYY-MM-DD, atau null bila tidak lengkap / bukan tanggal kalender yang valid. */
export function parseDMY(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return parseCalendarDate(iso) === null ? null : iso;
}
/** Sisipkan garis miring otomatis saat mengetik: 18102026 -> 18/10/2026. */
export function maskDMY(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return d.length <= 2 ? d : d.length <= 4 ? `${d.slice(0, 2)}/${d.slice(2)}` : `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function parseCalendarDate(s: string | null | undefined): number | null {
  if (!s || typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return t;
}

/** Sisa hari kalender dari `today` ke `end` (negatif bila sudah lewat); null bila tidak valid. */
export function daysUntil(end: string | null | undefined, today: string): number | null {
  const e = parseCalendarDate(end);
  const t = parseCalendarDate(today);
  if (e === null || t === null) return null;
  return Math.round((e - t) / 86_400_000);
}

export function validityStatus(end: string | null | undefined, today: string): ValidityStatus {
  const days = daysUntil(end, today);
  if (days === null) return 'incomplete';
  if (days < 0) return 'expired';
  if (days <= EXPIRING_WINDOW_DAYS) return 'expiring';
  return 'active';
}

export function addDays(date: string, n: number): string {
  const t = parseCalendarDate(date)!;
  return new Date(t + n * 86_400_000).toISOString().slice(0, 10);
}

/** Rentang waktu menuju tanggal akhir (untuk grafik). */
export type Bucket = 'expired' | 'd0_90' | 'd91_180' | 'd181_365' | 'd365_plus' | 'incomplete';
export function bucketOf(end: string | null | undefined, today: string): Bucket {
  const d = daysUntil(end, today);
  if (d === null) return 'incomplete';
  if (d < 0) return 'expired';
  if (d <= 90) return 'd0_90';
  if (d <= 180) return 'd91_180';
  if (d <= 365) return 'd181_365';
  return 'd365_plus';
}
