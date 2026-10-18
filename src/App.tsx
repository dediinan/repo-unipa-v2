import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from './lib/store';
import { SupabaseProvider } from './lib/supabaseStore';
import { ModeProvider, useMode, demoEnabled } from './lib/mode';
import { canAccessPage, type PageKey } from './lib/permissions';
import { ToastProvider, NoPermission, Loading, ErrorBox } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Accreditation from './pages/Accreditation';
import Academic from './pages/Academic';
import ImportWizard from './pages/ImportWizard';
import Documents from './pages/Documents';
import Reports from './pages/Reports';
import UsersPage from './pages/Users';
import History from './pages/History';
import SettingsPage from './pages/Settings';

function NoAccessScreen() {
  const { t } = useTranslation();
  const { noAccess, logout } = useStore();
  return (
    <div role="alert" data-testid="no-access" className="mx-auto mt-16 max-w-md card text-center">
      <h1 className="text-lg font-semibold">{t(noAccess === 'inactive' ? 'auth.inactiveTitle' : 'auth.noRoleTitle')}</h1>
      <p className="mt-2 text-sm text-slate-600">{t(noAccess === 'inactive' ? 'auth.inactiveBody' : 'auth.noRoleBody')}</p>
      <button className="btn btn-secondary mt-4" onClick={() => void logout()}>{t('common.logout')}</button>
    </div>
  );
}

function Gate({ page, children }: { page?: PageKey; children: ReactNode }) {
  const { t } = useTranslation();
  const { user, loading, noAccess, loadError, recovery, reload, logout } = useStore();
  if (recovery) return <Navigate to="/atur-ulang-sandi" replace />;
  if (loading) return <Loading />;
  if (noAccess) return <NoAccessScreen />;
  if (!user) {
    return loadError
      ? <div className="mx-auto mt-16 max-w-md card"><h1 className="mb-2 font-semibold">{t('auth.loadFailTitle')}</h1><ErrorBox message={loadError} onRetry={() => void reload()} /><button className="btn btn-secondary mt-3" onClick={() => void logout()}>{t('common.logout')}</button></div>
      : <Navigate to="/masuk" replace />;
  }
  if (page && !canAccessPage(user.role, page)) return <NoPermission />;
  return <>{children}</>;
}

// Hanya ada pada build uji (VITE_ENABLE_DEMO=true); pada build produksi cabang ini dibuang sehingga data demo tidak ikut terkirim.
const DemoProvider = import.meta.env.VITE_ENABLE_DEMO === 'true'
  ? lazy(() => import('./lib/demoProvider'))
  : null;

function Providers({ today, children }: { today?: string; children: ReactNode }) {
  const { mode } = useMode();
  return DemoProvider && demoEnabled() && mode === 'demo'
    ? <Suspense fallback={<Loading />}><DemoProvider key="demo" today={today}>{children}</DemoProvider></Suspense>
    : <SupabaseProvider key="prod" today={today}>{children}</SupabaseProvider>;
}

export default function App({ today }: { today?: string }) {
  return (
    <BrowserRouter>
      <ModeProvider>
        <ToastProvider>
          <Providers today={today}>
            <Routes>
              <Route path="/masuk" element={<Login />} />
              <Route path="/atur-ulang-sandi" element={<ResetPassword />} />
              <Route element={<Gate><Layout /></Gate>}>
                <Route index element={<Gate page="dashboard"><Dashboard /></Gate>} />
                <Route path="akreditasi" element={<Gate page="accreditation"><Accreditation /></Gate>} />
                <Route path="akademik" element={<Gate page="academic"><Academic /></Gate>} />
                <Route path="impor" element={<Gate page="import"><ImportWizard /></Gate>} />
                <Route path="dokumen" element={<Gate page="documents"><Documents /></Gate>} />
                <Route path="laporan" element={<Gate page="reports"><Reports /></Gate>} />
                <Route path="pengguna" element={<Gate page="users"><UsersPage /></Gate>} />
                <Route path="riwayat-impor" element={<Gate page="history"><History /></Gate>} />
                <Route path="pengaturan" element={<Gate page="settings"><SettingsPage /></Gate>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Providers>
        </ToastProvider>
      </ModeProvider>
    </BrowserRouter>
  );
}
