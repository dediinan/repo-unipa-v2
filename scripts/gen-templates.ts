// Menghasilkan berkas template statis di templates/ dari spesifikasi yang sama dengan aplikasi.
// Jalankan: npx tsx scripts/gen-templates.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { DATASETS, templateCsv, templateXlsx, templateFileName } from '../src/lib/importer';
import type { DatasetKey } from '../src/lib/types';

mkdirSync('templates', { recursive: true });
for (const k of Object.keys(DATASETS) as DatasetKey[]) {
  writeFileSync(`templates/${templateFileName(k, 'csv')}`, templateCsv(k));
  writeFileSync(`templates/${templateFileName(k, 'xlsx')}`, templateXlsx(k, 'id'));
}
console.log('selesai');
