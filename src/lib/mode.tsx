import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** Mode demo HANYA untuk pengujian otomatis: aktif jika build memakai VITE_ENABLE_DEMO=true. Build produksi tidak memuat atau menampilkannya. */
export const demoEnabled = (): boolean => import.meta.env.VITE_ENABLE_DEMO === 'true';

export type Mode = 'demo' | 'prod';
const MODE_KEY = 'unipa.mode';
export const DEMO_USER_KEY = 'unipa.demoUser';

function read(k: string): string | null { try { return sessionStorage.getItem(k); } catch { return null; } }
function write(k: string, v: string | null) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } }

interface ModeApi { mode: Mode; enterDemo: (userId: string) => void; leaveDemo: () => void }
const Ctx = createContext<ModeApi | null>(null);

/** Mode demo (data simulasi) dan produksi (Supabase) benar-benar terpisah: provider data berbeda, tidak pernah dicampur. */
export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(() => (demoEnabled() && read(MODE_KEY) === 'demo' && read(DEMO_USER_KEY) ? 'demo' : 'prod'));
  const enterDemo = useCallback((userId: string) => { write(DEMO_USER_KEY, userId); write(MODE_KEY, 'demo'); setMode('demo'); }, []);
  const leaveDemo = useCallback(() => { write(DEMO_USER_KEY, null); write(MODE_KEY, null); setMode('prod'); }, []);
  const value = useMemo(() => ({ mode, enterDemo, leaveDemo }), [mode, enterDemo, leaveDemo]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useMode(): ModeApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('ModeProvider missing');
  return c;
}
export const readDemoUser = () => read(DEMO_USER_KEY);
