import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { AlertCenterProvider } from './contexts/AlertCenterContext';
import { HomePage } from './pages/HomePage';
import { DashboardPage } from './pages/DashboardPage';
import { ChatRoomPage } from './pages/ChatRoomPage';
import { ScanCarPage } from './pages/ScanCarPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { PricingPage } from './pages/PricingPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AlertCenterProvider>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/admin" element={<AdminPortalPage />} />
            <Route path="/admin-portal-qr" element={<AdminPortalPage />} />
            <Route path="/chat/:chatId" element={<ChatRoomPage />} />
            <Route path="/:clubId" element={<ScanCarPage />} />
          </Routes>
        </AlertCenterProvider>
      </BrowserRouter>
    </AuthProvider>
  );
}
