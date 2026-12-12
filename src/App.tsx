import { Navigate, Route, Routes } from 'react-router-dom'
import AdminPage from './pages/AdminPage'
import HomePage from './pages/HomePage'
import LedPage from './pages/LedPage'
import OpsPage from './pages/OpsPage'
import PartnerPage from './pages/PartnerPage'
import ProfilePage from './pages/ProfilePage'
import TapPage from './pages/TapPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/tap" element={<TapPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/ops" element={<OpsPage />} />
      <Route path="/led" element={<LedPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/partner" element={<PartnerPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
