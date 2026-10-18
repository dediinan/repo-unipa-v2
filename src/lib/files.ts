export const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED: Record<string, string[]> = {
  pdf: ['application/pdf'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  png: ['image/png'],
  jpg: ['image/jpeg'], jpeg: ['image/jpeg'],
};

export function safeFileName(name: string): string {
  return name.replace(/[\\/\0]/g, '_').replace(/[^\w.\- ()À-ɏ]/g, '_').slice(0, 150);
}

/** Cek magic bytes: tidak mempercayai MIME/ekstensi dari browser saja. */
export function sniff(bytes: Uint8Array): string | null {
  const h = (...b: number[]) => b.every((x, i) => bytes[i] === x);
  if (h(0x25, 0x50, 0x44, 0x46)) return 'pdf';
  if (h(0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (h(0xff, 0xd8, 0xff)) return 'jpg';
  if (h(0x50, 0x4b, 0x03, 0x04)) return 'zip'; // docx/xlsx
  return null;
}

export function validateDocument(name: string, mime: string, size: number, head: Uint8Array): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED[ext]) return `Ekstensi ".${ext}" tidak diizinkan.`;
  if (size === 0) return 'File kosong.';
  if (size > MAX_DOC_BYTES) return 'Ukuran file melebihi 10 MB.';
  if (!ALLOWED[ext].includes(mime)) return `Tipe MIME "${mime || 'kosong'}" tidak sesuai ekstensi.`;
  const real = sniff(head);
  const expect = ext === 'docx' || ext === 'xlsx' ? 'zip' : ext === 'jpeg' ? 'jpg' : ext;
  if (real !== expect) return 'Isi file tidak sesuai ekstensi/tipe yang diklaim.';
  return null;
}
