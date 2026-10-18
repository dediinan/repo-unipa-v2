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
