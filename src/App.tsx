import { Navigate, Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import LedPage from './pages/LedPage'
import OpsPage from './pages/OpsPage'
import TapPage from './pages/TapPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/tap" element={<TapPage />} />
      <Route path="/ops" element={<OpsPage />} />
      <Route path="/led" element={<LedPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
