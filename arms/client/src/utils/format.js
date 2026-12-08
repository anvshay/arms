export function formatMoney(value, currency = 'PKR') {
  if (value === null || value === undefined || value === '') return `${currency} 0.00`;
  const str = String(value).trim();
  const neg = str.startsWith('-');
  const clean = neg ? str.slice(1) : str;
  const [intPartRaw = '0', decPartRaw = ''] = clean.split('.');
  const intFormatted = intPartRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decFormatted = (decPartRaw + '00').slice(0, 2);
  return `${neg ? '-' : ''}${currency} ${intFormatted}.${decFormatted}`;
}

export function formatFlightTime(isoString, timeZone = 'UTC') {
  if (!isoString) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).format(new Date(isoString));
  } catch {
    return new Date(isoString).toLocaleString();
  }
}

export function formatDateOnly(dateString) {
  if (!dateString) return '—';
  return String(dateString).slice(0, 10);
}

export const STATUS_COLORS = {
  scheduled: 'bg-sky-100 text-sky-800 border-sky-200',
  delayed: 'bg-amber-100 text-amber-800 border-amber-200',
  boarding: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  departed: 'bg-purple-100 text-purple-800 border-purple-200',
  arrived: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  cancelled: 'bg-rose-100 text-rose-800 border-rose-200',
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  partially_paid: 'bg-blue-100 text-blue-800 border-blue-200',
  fully_paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  used: 'bg-slate-200 text-slate-700 border-slate-300',
  refunded: 'bg-teal-100 text-teal-800 border-teal-200',
  requested: 'bg-amber-100 text-amber-800 border-amber-200',
  approved: 'bg-sky-100 text-sky-800 border-sky-200',
  processed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-100 text-rose-800 border-rose-200',
  completed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  failed: 'bg-rose-100 text-rose-800 border-rose-200',
  maintenance: 'bg-amber-100 text-amber-800 border-amber-200',
  retired: 'bg-slate-200 text-slate-700 border-slate-300',
  checked_in: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  not_checked_in: 'bg-slate-100 text-slate-600 border-slate-200',
  boarded: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  not_boarded: 'bg-slate-100 text-slate-600 border-slate-200',
};
