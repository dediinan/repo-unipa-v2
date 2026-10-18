import { addDays, bucketOf, daysUntil, parseCalendarDate, todayJayapura, validityStatus } from './accreditation';

const TODAY = '2026-10-18';
describe('status masa berlaku (batas wajib)', () => {
  it.each([
    [181, 'active'], [180, 'expiring'], [1, 'expiring'], [0, 'expiring'], [-1, 'expired'],
  ] as const)('%i hari -> %s', (off, expected) => {
    expect(validityStatus(addDays(TODAY, off), TODAY)).toBe(expected);
    expect(daysUntil(addDays(TODAY, off), TODAY)).toBe(off);
  });
  it('tanggal kosong/tidak valid -> data belum lengkap (bukan aktif)', () => {
    for (const v of [null, undefined, '', '   ', 'abc', '2026-02-30', '2026-13-01', '18/10/2026', '2026-1-1']) expect(validityStatus(v as string, TODAY)).toBe('incomplete');
  });
  it('lintas akhir bulan/tahun/kabisat', () => {
    expect(daysUntil('2027-03-01', '2027-02-28')).toBe(1);
    expect(daysUntil('2028-03-01', '2028-02-28')).toBe(2);
    expect(validityStatus('2027-04-16', '2026-10-18')).toBe('expiring'); // tepat 180 hari
    expect(validityStatus('2027-04-17', '2026-10-18')).toBe('active');
  });
  it('parseCalendarDate ketat', () => { expect(parseCalendarDate('2024-02-29')).not.toBeNull(); expect(parseCalendarDate('2023-02-29')).toBeNull(); });
  it('rentang waktu', () => {
    expect(bucketOf(addDays(TODAY, -1), TODAY)).toBe('expired');
    expect(bucketOf(addDays(TODAY, 90), TODAY)).toBe('d0_90');
    expect(bucketOf(addDays(TODAY, 91), TODAY)).toBe('d91_180');
    expect(bucketOf(addDays(TODAY, 181), TODAY)).toBe('d181_365');
    expect(bucketOf(addDays(TODAY, 366), TODAY)).toBe('d365_plus');
    expect(bucketOf(null, TODAY)).toBe('incomplete');
  });
});
describe('tanggal acuan Asia/Jayapura (UTC+9)', () => {
  it('UTC 15:00 sudah hari berikutnya di Jayapura', () => {
    expect(todayJayapura(new Date('2026-10-17T15:00:00Z'))).toBe('2026-10-18');
    expect(todayJayapura(new Date('2026-10-17T14:59:00Z'))).toBe('2026-10-17');
  });
});
