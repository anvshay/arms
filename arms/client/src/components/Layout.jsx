import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Plane, Search, Ticket, Users, Award, ClipboardList, Armchair, Luggage,
  RotateCcw, Radio, Calendar, BarChart3, Building2, Wrench, Tags, UserCog,
  ShieldCheck, LogOut, LogIn, UserPlus
} from 'lucide-react';
import { useAuth } from '../AuthContext';

const ROLE_LINKS = {
  customer: [
    { to: '/', label: 'Flight Search', icon: Search, end: true },
    { to: '/customer/bookings', label: 'My Bookings', icon: Ticket },
    { to: '/customer/passengers', label: 'Saved Passengers', icon: Users },
    { to: '/customer/profile', label: 'Profile & Loyalty', icon: Award },
  ],
  staff: [
    { to: '/staff/lookup', label: 'Booking Lookup', icon: ClipboardList },
    { to: '/staff/checkin', label: 'Check-In & Seats', icon: Armchair },
    { to: '/staff/baggage', label: 'Baggage', icon: Luggage },
    { to: '/staff/refunds', label: 'Refund Queue', icon: RotateCcw },
    { to: '/staff/flights', label: 'Flight Ops Board', icon: Radio },
  ],
  crew: [
    { to: '/crew/roster', label: 'My Crew Roster', icon: Calendar },
  ],
  admin: [
    { to: '/admin', label: 'Reports & KPIs', icon: BarChart3, end: true },
    { to: '/admin/flights', label: 'Flights', icon: Plane },
    { to: '/admin/crew', label: 'Crew Assignment', icon: Users },
    { to: '/admin/airports', label: 'Airports', icon: Building2 },
    { to: '/admin/fleet', label: 'Fleet & Types', icon: Armchair },
    { to: '/admin/maintenance', label: 'Maintenance', icon: Wrench },
    { to: '/admin/fares', label: 'Fares & Policies', icon: Tags },
    { to: '/admin/users', label: 'Users', icon: UserCog },
    { to: '/admin/refunds', label: 'Refund Oversight', icon: ShieldCheck },
  ],
};

export function StatusBadge({ status }) {
  const map = {
    scheduled: 'bg-sky-100 text-sky-800',
    delayed: 'bg-amber-100 text-amber-800',
    boarding: 'bg-indigo-100 text-indigo-800',
    departed: 'bg-purple-100 text-purple-800',
    arrived: 'bg-emerald-100 text-emerald-800',
    cancelled: 'bg-rose-100 text-rose-800',
    pending: 'bg-amber-100 text-amber-800',
    partially_paid: 'bg-blue-100 text-blue-800',
    fully_paid: 'bg-emerald-100 text-emerald-800',
    active: 'bg-emerald-100 text-emerald-800',
    used: 'bg-slate-200 text-slate-700',
    refunded: 'bg-teal-100 text-teal-800',
    requested: 'bg-amber-100 text-amber-800',
    approved: 'bg-sky-100 text-sky-800',
    processed: 'bg-emerald-100 text-emerald-800',
    rejected: 'bg-rose-100 text-rose-800',
    completed: 'bg-emerald-100 text-emerald-800',
    failed: 'bg-rose-100 text-rose-800',
    maintenance: 'bg-amber-100 text-amber-800',
    retired: 'bg-slate-200 text-slate-700',
    checked_in: 'bg-emerald-100 text-emerald-800',
    not_checked_in: 'bg-slate-100 text-slate-600',
    boarded: 'bg-indigo-100 text-indigo-800',
    not_boarded: 'bg-slate-100 text-slate-600',
    loaded: 'bg-sky-100 text-sky-800',
    collected: 'bg-emerald-100 text-emerald-800',
    lost: 'bg-rose-100 text-rose-800',
  };
  const cls = map[status] || 'bg-slate-100 text-slate-700';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {String(status || '').replace(/_/g, ' ')}
    </span>
  );
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const links = user ? ROLE_LINKS[user.user_role] || [] : [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-15 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
            <span className="bg-sky-500 p-1.5 rounded-lg">
              <Plane className="w-5 h-5 text-white" />
            </span>
            <span>ARMS</span>
            <span className="hidden sm:inline text-xs font-normal text-slate-400 border-l border-slate-700 pl-2.5">
              Airline Reservation & Management
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <div className="text-right hidden sm:block">
                  <div className="text-sm font-medium leading-tight">
                    {user.first_name} {user.last_name}
                  </div>
                  <div className="text-xs text-sky-400 uppercase tracking-wider font-semibold">
                    {user.user_role}
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-slate-200 transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-slate-200 hover:bg-slate-800 transition"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Login</span>
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-sky-600 hover:bg-sky-500 text-white font-medium transition"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Register</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        {links.length > 0 && (
          <nav className="bg-slate-800/80 border-t border-slate-700/70">
            <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto py-1.5">
              {links.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition ${
                        isActive
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                      }`
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
