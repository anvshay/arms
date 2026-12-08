import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, getHomeRouteForRole, useAuth } from './AuthContext';
import { ToastProvider } from './components/ToastContext';
import Layout from './components/Layout';

import HomeSearch from './pages/public/HomeSearch';
import Login from './pages/public/Login';
import Register from './pages/public/Register';

import BookFlightWizard from './pages/customer/BookFlightWizard';
import MyBookings from './pages/customer/MyBookings';
import BookingDetail from './pages/customer/BookingDetail';
import SavedPassengers from './pages/customer/SavedPassengers';
import ProfileLoyalty from './pages/customer/ProfileLoyalty';

import BookingLookup from './pages/staff/BookingLookup';
import CheckIn from './pages/staff/CheckIn';
import Baggage from './pages/staff/Baggage';
import RefundQueue from './pages/staff/RefundQueue';
import FlightOpsBoard from './pages/staff/FlightOpsBoard';

import CrewRoster from './pages/crew/CrewRoster';

import AdminDashboard from './pages/admin/AdminDashboard';
import AdminAirports from './pages/admin/AdminAirports';
import AdminFleet from './pages/admin/AdminFleet';
import AdminFlights from './pages/admin/AdminFlights';
import AdminCrew from './pages/admin/AdminCrew';
import AdminMaintenance from './pages/admin/AdminMaintenance';
import AdminFares from './pages/admin/AdminFares';
import AdminUsers from './pages/admin/AdminUsers';
import AdminRefunds from './pages/admin/AdminRefunds';

function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-slate-500">Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.user_role)) return <Navigate to={getHomeRouteForRole(user.user_role)} replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Layout>
            <Routes>
              {/* Public (S1-S3) */}
              <Route path="/" element={<HomeSearch />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />

              {/* Customer (S4-S9) */}
              <Route path="/customer/book/:flightId" element={<RequireRole roles={['customer']}><BookFlightWizard /></RequireRole>} />
              <Route path="/customer/bookings" element={<RequireRole roles={['customer']}><MyBookings /></RequireRole>} />
              <Route path="/customer/bookings/:id" element={<RequireRole roles={['customer']}><BookingDetail /></RequireRole>} />
              <Route path="/customer/passengers" element={<RequireRole roles={['customer']}><SavedPassengers /></RequireRole>} />
              <Route path="/customer/profile" element={<RequireRole roles={['customer']}><ProfileLoyalty /></RequireRole>} />

              {/* Staff (S10-S14) */}
              <Route path="/staff/lookup" element={<RequireRole roles={['staff', 'admin']}><BookingLookup /></RequireRole>} />
              <Route path="/staff/checkin" element={<RequireRole roles={['staff', 'admin']}><CheckIn /></RequireRole>} />
              <Route path="/staff/baggage" element={<RequireRole roles={['staff', 'admin']}><Baggage /></RequireRole>} />
              <Route path="/staff/refunds" element={<RequireRole roles={['staff', 'admin']}><RefundQueue /></RequireRole>} />
              <Route path="/staff/flights" element={<RequireRole roles={['staff', 'admin']}><FlightOpsBoard /></RequireRole>} />

              {/* Crew (S15) */}
              <Route path="/crew/roster" element={<RequireRole roles={['crew', 'admin']}><CrewRoster /></RequireRole>} />

              {/* Admin (S16-S24) */}
              <Route path="/admin" element={<RequireRole roles={['admin']}><AdminDashboard /></RequireRole>} />
              <Route path="/admin/airports" element={<RequireRole roles={['admin']}><AdminAirports /></RequireRole>} />
              <Route path="/admin/fleet" element={<RequireRole roles={['admin']}><AdminFleet /></RequireRole>} />
              <Route path="/admin/flights" element={<RequireRole roles={['admin']}><AdminFlights /></RequireRole>} />
              <Route path="/admin/crew" element={<RequireRole roles={['admin']}><AdminCrew /></RequireRole>} />
              <Route path="/admin/maintenance" element={<RequireRole roles={['admin']}><AdminMaintenance /></RequireRole>} />
              <Route path="/admin/fares" element={<RequireRole roles={['admin']}><AdminFares /></RequireRole>} />
              <Route path="/admin/users" element={<RequireRole roles={['admin']}><AdminUsers /></RequireRole>} />
              <Route path="/admin/refunds" element={<RequireRole roles={['admin']}><AdminRefunds /></RequireRole>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
