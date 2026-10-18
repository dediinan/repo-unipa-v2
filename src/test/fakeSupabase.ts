/* Klien Supabase palsu di memori untuk menguji SupabaseProvider (kontrak PostgREST/Auth/Storage yang dipakai aplikasi).
   BUKAN pengganti uji pada Supabase sungguhan: RLS diuji terpisah di PGlite. */
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, unknown>;
type Res = { data: unknown; error: { message: string; code?: string; name?: string } | null };

export interface FakeOpts {
  tables?: Record<string, Row[]>;
  users?: Record<string, { id: string; password: string }>;
  rpc?: Record<string, (args: Record<string, unknown>) => Res | Promise<Res>>;
  denyUpdate?: string[];
  failInsert?: Record<string, { message: string; code?: string }>;
  uploadError?: string;
  signedUrlError?: boolean;
  resetError?: { message: string; status?: number; code?: string };
  session?: { user: { id: string; email: string } } | null;
}

export function createFake(opts: FakeOpts = {}) {
  const tables: Record<string, Row[]> = Object.fromEntries(Object.entries(opts.tables ?? {}).map(([k, v]) => [k, v.map((r) => ({ ...r }))]));
  const log = { selects: [] as string[], rpc: [] as { name: string; args: Record<string, unknown> }[], upserts: [] as { table: string; payload: unknown; opts: unknown }[], inserts: [] as { table: string; payload: unknown }[], removed: [] as string[][], uploads: [] as string[], signedOut: 0, resets: [] as { email: string; o: unknown }[] };
  let session = opts.session ?? null;
  let authCb: ((e: string, s: unknown) => void) | null = null;

  class Q implements PromiseLike<Res> {
    private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    private filters: ((r: Row) => boolean)[] = [];
    private payload: unknown; private conflict = ''; private returning = false;
    private rng: [number, number] | null = null; private lim: number | null = null; private ord: { col: string; asc: boolean } | null = null; private single = false;
    constructor(private table: string) {}
    select() { if (this.op !== 'select') this.returning = true; else log.selects.push(this.table); return this; }
    insert(p: unknown) { this.op = 'insert'; this.payload = p; return this; }
    update(p: unknown) { this.op = 'update'; this.payload = p; return this; }
    upsert(p: unknown, o?: { onConflict?: string }) { this.op = 'upsert'; this.payload = p; this.conflict = o?.onConflict ?? 'id'; log.upserts.push({ table: this.table, payload: p, opts: o }); return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
    order(c: string, o?: { ascending?: boolean }) { this.ord = { col: c, asc: o?.ascending !== false }; return this; }
    range(a: number, b: number) { this.rng = [a, b]; return this; }
    limit(n: number) { this.lim = n; return this; }
    maybeSingle() { this.single = true; return this; }
    then<A, B>(f?: ((v: Res) => A | PromiseLike<A>) | null, r?: ((e: unknown) => B | PromiseLike<B>) | null) { return Promise.resolve(this.exec()).then(f, r); }
    private exec(): Res {
      const rows = tables[this.table] ?? (tables[this.table] = []);
      const match = rows.filter((x) => this.filters.every((f) => f(x)));
      if (this.op === 'select') {
        let out = [...match];
        if (this.ord) { const { col, asc } = this.ord; out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1)); }
        if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
        if (this.lim != null) out = out.slice(0, this.lim);
        return { data: this.single ? (out[0] ?? null) : out, error: null };
      }
      if (this.op === 'insert') {
        log.inserts.push({ table: this.table, payload: this.payload });
        const f = opts.failInsert?.[this.table];
        if (f) return { data: null, error: f };
        const arr = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
        arr.forEach((p) => rows.push({ ...p }));
        return { data: this.returning ? arr : null, error: null };
      }
      if (this.op === 'update') {
        if (opts.denyUpdate?.includes(this.table)) return { data: [], error: null }; // seperti RLS: 0 baris terpengaruh, tanpa error
        match.forEach((x) => Object.assign(x, this.payload));
        return { data: this.returning ? match : null, error: null };
      }
      if (this.op === 'upsert') {
        const p = this.payload as Row; const ex = rows.find((x) => x[this.conflict] === p[this.conflict]);
        if (ex) Object.assign(ex, p); else rows.push({ ...p });
        return { data: this.returning ? [p] : null, error: null };
      }
      match.forEach((x) => rows.splice(rows.indexOf(x), 1));
      return { data: this.returning ? match : null, error: null };
    }
  }

  const client = {
    from: (t: string) => new Q(t),
    rpc: async (name: string, args: Record<string, unknown>) => { log.rpc.push({ name, args }); const h = opts.rpc?.[name]; return h ? h(args) : { data: null, error: null }; },
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => { authCb = cb; return { data: { subscription: { unsubscribe: () => { authCb = null; } } } }; },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        const u = opts.users?.[email];
        if (!u || u.password !== password) return { data: { session: null }, error: { name: 'AuthApiError', message: 'Invalid login credentials' } };
        session = { user: { id: u.id, email } }; authCb?.('SIGNED_IN', session);
        return { data: { session }, error: null };
      },
      signOut: async () => { log.signedOut++; session = null; authCb?.('SIGNED_OUT', null); return { error: null }; },
      resetPasswordForEmail: async (email: string, o?: unknown) => { log.resets.push({ email, o }); return { data: {}, error: opts.resetError ?? null }; },
      updateUser: async () => ({ data: {}, error: null }),
    },
    storage: { from: () => ({
      upload: async (path: string) => { log.uploads.push(path); return opts.uploadError ? { data: null, error: { message: opts.uploadError } } : { data: { path }, error: null }; },
      remove: async (paths: string[]) => { log.removed.push(paths); return { data: [], error: null }; },
      createSignedUrl: async (path: string) => (opts.signedUrlError ? { data: null, error: { message: 'denied' } } : { data: { signedUrl: `https://signed.test/${path}?token=x` }, error: null }),
    }) },
  };
  return { client: client as unknown as SupabaseClient, tables, log, emit: (e: string, s: unknown) => authCb?.(e, s) };
}
