import { CAT, CAT_ALT, categorize } from '../components/charts';

describe('palet grafik', () => {
  it('jenjang memakai palet berbeda dari fakultas sehingga empat warna pertama tidak ada yang sama', () => {
    const fac = categorize([{ name: 'A', value: 3 }, { name: 'B', value: 2 }, { name: 'C', value: 1 }, { name: 'D', value: 1 }], 'Lainnya').map((d) => d.color);
    const lvl = categorize([{ name: 'S1', value: 5 }, { name: 'D3', value: 1 }, { name: 'S2', value: 1 }, { name: 'S3', value: 1 }], 'Lainnya', 6, CAT_ALT).map((d) => d.color);
    expect(fac).toEqual(CAT.slice(0, 4));
    expect(lvl.filter((c) => fac.includes(c))).toEqual([]);
  });
  it('lebih dari batas dilipat ke "Lainnya" berwarna abu-abu', () => {
    const r = categorize(Array.from({ length: 10 }, (_, i) => ({ name: `K${i}`, value: 10 - i })), 'Lainnya');
    expect(r).toHaveLength(8); expect(r[7]).toMatchObject({ name: 'Lainnya', value: 3 + 2 + 1, color: '#94a3b8' });
  });
});

describe('urutan kode', () => {
  it('urut alami: angka kecil ke besar, kode campuran ikut', () => {
    const a = ['PS-101', '10', '2', '1', '3'];
    expect([...a].sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }))).toEqual(['1', '2', '3', '10', 'PS-101']);
  });
});

import { formatDMY, maskDMY, parseDMY } from './accreditation';
describe('tanggal DD/MM/YYYY', () => {
  it('format, parse, dan topeng ketikan', () => {
    expect(formatDMY('2026-10-18')).toBe('18/10/2026'); expect(formatDMY(null)).toBe(''); expect(formatDMY('')).toBe('');
    expect(parseDMY('18/10/2026')).toBe('2026-10-18');
    expect(parseDMY('31/02/2026')).toBeNull(); expect(parseDMY('18/10/26')).toBeNull(); expect(parseDMY('2026-10-18')).toBeNull();
    expect(maskDMY('18102026')).toBe('18/10/2026'); expect(maskDMY('181')).toBe('18/1'); expect(maskDMY('18/10/20xx26')).toBe('18/10/2026');
  });
});
