import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { StoreProvider, useStore } from './lib/store';
import { canAccessPage, type PageKey } from './lib/permissions';
import { ToastProvider, NoPermission } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Accreditation from './pages/Accreditation';
import Academic from './pages/Academic';
import ImportWizard from './pages/ImportWizard';
import Documents from './pages/Documents';
import Reports from './pages/Reports';
import UsersPage from './pages/Users';
import History from './pages/History';
import SettingsPage from './pages/Settings';

function Guard({ page, children }: { page: PageKey; children: ReactNode }) {
  const { user } = useStore();
  if (!user) return <Navigate to="/masuk" replace />;
  if (!canAccessPage(user.role, page)) return <NoPermission />;
  return <>{children}</>;
}
function Protected() {
  const { user } = useStore();
  if (!user) return <Navigate to="/masuk" replace />;
  return <Layout />;
}

export default function App({ today }: { today?: string }) {
  return (
    <StoreProvider today={today}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/masuk" element={<Login />} />
            <Route element={<Protected />}>
              <Route index element={<Guard page="dashboard"><Dashboard /></Guard>} />
              <Route path="akreditasi" element={<Guard page="accreditation"><Accreditation /></Guard>} />
              <Route path="akademik" element={<Guard page="academic"><Academic /></Guard>} />
              <Route path="impor" element={<Guard page="import"><ImportWizard /></Guard>} />
              <Route path="dokumen" element={<Guard page="documents"><Documents /></Guard>} />
              <Route path="laporan" element={<Guard page="reports"><Reports /></Guard>} />
              <Route path="pengguna" element={<Guard page="users"><UsersPage /></Guard>} />
              <Route path="riwayat-impor" element={<Guard page="history"><History /></Guard>} />
              <Route path="pengaturan" element={<Guard page="settings"><SettingsPage /></Guard>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </StoreProvider>
  );
}
