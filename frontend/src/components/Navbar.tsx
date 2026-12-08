import { FileText, LogIn } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { getEmail } from '../lib/api';
import AccountMenu from './AccountMenu';

interface Props {
  authed: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const links = [
  { to: '/tailor', label: 'Tailor Resume' },
  { to: '/career-bank', label: 'Career Bank' },
  { to: '/jobs', label: 'History' },
];

export default function Navbar({ authed, onSignIn, onSignOut }: Props) {
  const navigate = useNavigate();
  const email = getEmail() ?? '';

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 text-sm transition-colors ${isActive ? 'text-amber-400' : 'text-slate-400 hover:text-amber-400'}`;

  // `sticky` only works if no parent wraps this element, so App renders <Navbar> directly.
  return (
    <nav className="print:hidden w-full sticky top-0 z-50 bg-slate-900/95 backdrop-blur text-slate-200 border-b border-slate-800 pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <button onClick={() => navigate('/')} className="flex items-center gap-2" aria-label="ResumeTailor home">
          <div className="p-2 rounded-lg bg-slate-800 text-amber-400">
            <FileText size={20} />
          </div>
          <span className="font-semibold text-white text-lg">
            Resume<span className="text-amber-400">Tailor</span>
          </span>
        </button>

        {!authed ? (
          <button
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-amber-500 text-slate-900 font-semibold hover:bg-amber-600 active:scale-95 transition"
          >
            <LogIn size={16} /> Sign in
          </button>
        ) : (
          <div className="flex items-center gap-3">
            {/* Phone: the pages are in the bottom tab bar, so the top bar only needs the profile. */}
            <div className="hidden md:flex items-center gap-3">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} className={linkClass}>
                  {l.label}
                </NavLink>
              ))}
            </div>
            <AccountMenu email={email} onSignOut={onSignOut} />
          </div>
        )}
      </div>
    </nav>
  );
}
