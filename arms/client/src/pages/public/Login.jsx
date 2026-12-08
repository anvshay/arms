import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, Plane } from 'lucide-react';
import { getHomeRouteForRole, useAuth } from '../../AuthContext';
import { useToast } from '../../components/ToastContext';

const DEMO_ACCOUNTS = [
  { label: 'Customer (Anushay)', username: 'anushay', password: 'Password123!' },
  { label: 'Staff (Hasnain)', username: 'hasnain', password: 'Password123!' },
  { label: 'Crew (Capt. Tariq)', username: 'capt_tariq', password: 'Password123!' },
  { label: 'Admin (Nabiha)', username: 'nabiha', password: 'Password123!' },
];

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const submitLogin = async (u, p) => {
    setSubmitting(true);
    try {
      const user = await login(u, p);
      toast.success(`Welcome back, ${user.first_name}!`);
      const redirectTo = location.state?.redirectTo;
      if (redirectTo && user.user_role === 'customer') {
        navigate(redirectTo, { state: location.state });
      } else {
        navigate(getHomeRouteForRole(user.user_role));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitLogin(username, password);
  };

  return (
    <div className="max-w-md mx-auto mt-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
      <div className="flex items-center gap-2.5 mb-6">
        <div className="bg-sky-600 text-white p-2 rounded-xl">
          <Plane className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Sign in to ARMS</h1>
          <p className="text-xs text-slate-500">Access customer, staff, crew, or admin tools</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. anushay"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-100">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
          Quick Demo Sign-In (Password123!)
        </p>
        <div className="grid grid-cols-2 gap-2">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.username}
              type="button"
              onClick={() => {
                setUsername(acc.username);
                setPassword(acc.password);
                submitLogin(acc.username, acc.password);
              }}
              className="text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-sky-400 hover:bg-sky-50 text-xs font-medium text-slate-700 transition cursor-pointer"
            >
              {acc.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-5 text-center text-sm text-slate-600">
        New passenger?{' '}
        <Link to="/register" className="text-sky-600 hover:underline font-medium">
          Create a customer account
        </Link>
      </p>
    </div>
  );
}
