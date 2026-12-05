/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/components/Layout.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Site chrome for Rotavo Motors.
//     - Skip-to-content link for keyboard and screen-reader users
//     - Graphite header with the Rotavo logo, main navigation,
//       a mobile menu, a notifications bell with unread count and
//       an account menu (security, my data, messages, seller
//       verification, offers, notifications, sign out)
//     - The page area is wrapped in an error boundary (a crash in one
//       page never blanks the whole site) and a Suspense placeholder
//       for lazy-loaded pages
//     - Banner asking new users to verify their email
//     - Banner warning administrators who must set up two-factor
//       authentication
//     - Graphite footer (including a link to the finance calculator).
//       Contact details are read from environment
//       variables (VITE_CONTACT_EMAIL, VITE_CONTACT_PHONE,
//       VITE_CONTACT_ADDRESS) and only shown when set, so no
//       placeholder phone number or address is ever published.
// =============================================================

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authApi, notificationApi } from '../services/api';
import Logo from './Logo';
import ErrorBoundary from './ErrorBoundary';

const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || '';
const CONTACT_PHONE = import.meta.env.VITE_CONTACT_PHONE || '';
const CONTACT_ADDRESS = import.meta.env.VITE_CONTACT_ADDRESS || '';

const navLinkClass = ({ isActive }) =>
  `text-sm font-medium transition-colors py-2 ${
    isActive ? 'text-white border-b-2 border-vermilion' : 'text-zinc-300 hover:text-white border-b-2 border-transparent'
  }`;

const mobileLinkClass = ({ isActive }) =>
  `block rounded-lg px-3 py-3 text-base font-medium ${
    isActive ? 'bg-graphite-800 text-white' : 'text-zinc-300 hover:bg-graphite-800 hover:text-white'
  }`;

export default function Layout() {
  const { user, security, logout, isSeller, isAdmin, adminNeedsMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [verifyState, setVerifyState] = useState('idle'); // idle | sending | sent | error
  const accountRef = useRef(null);

  // Close menus whenever the page changes.
  useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  // Close the account menu on outside click or Escape.
  useEffect(() => {
    if (!accountOpen) return undefined;
    function onClick(e) {
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setAccountOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen]);

  // Unread notification count: on sign-in, on page change, then every minute.
  const loadUnread = useCallback(async () => {
    try {
      const res = await notificationApi.unreadCount();
      setUnread(res.count || 0);
    } catch {
      /* the bell is a convenience; never block the page */
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }
    loadUnread();
    const timer = setInterval(loadUnread, 60_000);
    return () => clearInterval(timer);
  }, [user, loadUnread, location.pathname]);

  async function handleLogout() {
    setAccountOpen(false);
    await logout();
    navigate('/');
  }

  async function resendVerification() {
    setVerifyState('sending');
    try {
      await authApi.resendVerification();
      setVerifyState('sent');
    } catch {
      setVerifyState('error');
    }
  }

  const showVerifyBanner = user && security && !security.emailVerified;

  return (
    <div className="min-h-screen flex flex-col bg-ivory text-graphite-900">
      <a href="#main" className="skip-link">Skip to main content</a>

      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-30 bg-graphite-900 on-dark border-b border-graphite-700">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <Link to="/" className="shrink-0" aria-label="Rotavo Motors home">
            <Logo tone="light" />
          </Link>

          <nav className="hidden md:flex items-center gap-7" aria-label="Main">
            <NavLink to="/vehicles" className={navLinkClass}>Browse</NavLink>
            <NavLink to="/auctions" className={navLinkClass}>Auctions</NavLink>
            {user && <NavLink to="/favorites" className={navLinkClass}>Saved</NavLink>}
            {user && <NavLink to="/viewings" className={navLinkClass}>My viewings</NavLink>}
            {isSeller && <NavLink to="/seller" className={navLinkClass}>Dashboard</NavLink>}
            {isAdmin && <NavLink to="/admin" className={navLinkClass}>Admin</NavLink>}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            {!user && (
              <>
                <NavLink to="/signin" className="hidden sm:block text-sm font-medium text-zinc-300 hover:text-white px-2">
                  Sign in
                </NavLink>
                <NavLink to="/signup" className="btn btn-primary !py-2.5">
                  Sell a car
                </NavLink>
              </>
            )}

            {user && (
              <>
                <Link
                  to="/notifications"
                  className="relative p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-graphite-800"
                  aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                  </svg>
                  {unread > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-vermilion text-white text-[10px] font-bold flex items-center justify-center">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </Link>

                <div className="relative" ref={accountRef}>
                  <button
                    type="button"
                    onClick={() => setAccountOpen((v) => !v)}
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-zinc-200 hover:bg-graphite-800"
                  >
                    <span className="w-8 h-8 rounded-full bg-champagne text-graphite-950 text-sm font-bold flex items-center justify-center" aria-hidden="true">
                      {(user.name || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="hidden lg:block text-sm font-medium max-w-[9rem] truncate">{user.name}</span>
                  </button>

                  {accountOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-60 rounded-xl bg-white text-graphite-900 shadow-xl border border-ivory-200 py-2"
                    >
                      <div className="px-4 py-2 border-b border-ivory-200">
                        <p className="text-sm font-semibold truncate">{user.name}</p>
                        <p className="text-xs text-slate truncate">{user.email}</p>
                      </div>
                      <Link role="menuitem" to="/account/security" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        Account security
                      </Link>
                      <Link role="menuitem" to="/account" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        My data and account
                      </Link>
                      <Link role="menuitem" to="/messages" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        Messages
                      </Link>
                      {isSeller && (
                        <Link role="menuitem" to="/seller/verification" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          Seller verification
                        </Link>
                      )}
                      {isSeller && (
                        <Link role="menuitem" to="/seller/profile" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          Profile and dealer page
                        </Link>
                      )}
                      {isSeller && (
                        <Link role="menuitem" to="/seller/import" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          Import listings (CSV)
                        </Link>
                      )}
                      <Link role="menuitem" to="/offers" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        My offers
                      </Link>
                      {isSeller && (
                        <Link role="menuitem" to="/seller/offers" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          Offers on my cars
                        </Link>
                      )}
                      <Link role="menuitem" to="/notifications" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        Notifications
                      </Link>
                      <Link role="menuitem" to="/saved-searches" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        Saved searches
                      </Link>
                      <button
                        role="menuitem"
                        type="button"
                        onClick={handleLogout}
                        className="block w-full text-left px-4 py-2.5 text-sm text-brand-500 font-semibold hover:bg-ivory border-t border-ivory-200"
                      >
                        Sign out
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              className="md:hidden p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-graphite-800"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {menuOpen ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav id="mobile-menu" className="md:hidden border-t border-graphite-700 px-4 py-3 space-y-1" aria-label="Mobile">
            <NavLink to="/vehicles" className={mobileLinkClass}>Browse</NavLink>
            <NavLink to="/auctions" className={mobileLinkClass}>Auctions</NavLink>
            {user && <NavLink to="/favorites" className={mobileLinkClass}>Saved</NavLink>}
            {user && <NavLink to="/viewings" className={mobileLinkClass}>My viewings</NavLink>}
            {isSeller && <NavLink to="/seller" className={mobileLinkClass}>Dashboard</NavLink>}
            {isAdmin && <NavLink to="/admin" className={mobileLinkClass}>Admin</NavLink>}
            {!user && <NavLink to="/signin" className={mobileLinkClass}>Sign in</NavLink>}
          </nav>
        )}
      </header>

      {/* ---------- Security banners ---------- */}
      {adminNeedsMfa && (
        <div className="bg-brand-700 text-white text-sm">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold">Two-factor authentication is required for administrators.</span>
            <Link to="/account/security" className="underline font-semibold">Set it up now</Link>
          </div>
        </div>
      )}

      {showVerifyBanner && (
        <div className="bg-champagne/20 border-b border-champagne/40 text-graphite-900 text-sm">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Please verify your email address to keep your account secure.</span>
            {verifyState === 'sent' ? (
              <span className="font-semibold text-success">Verification email sent. Check your inbox.</span>
            ) : (
              <button
                type="button"
                onClick={resendVerification}
                disabled={verifyState === 'sending'}
                className="underline font-semibold disabled:opacity-60"
              >
                {verifyState === 'sending' ? 'Sending…' : 'Resend email'}
              </button>
            )}
            {verifyState === 'error' && <span className="text-danger">Could not send. Try again later.</span>}
          </div>
        </div>
      )}

      <main id="main" className="flex-1" tabIndex={-1}>
        <ErrorBoundary key={location.pathname}>
          <Suspense
            fallback={
              <div className="mx-auto max-w-3xl px-6 py-24" role="status" aria-live="polite">
                <div className="skeleton h-8 w-48" />
                <span className="sr-only">Loading…</span>
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* ---------- Footer ---------- */}
      <footer className="bg-graphite-900 text-zinc-400 on-dark">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
            <div>
              <Logo tone="light" />
              <p className="mt-5 text-sm leading-relaxed max-w-xs">
                Find the right car. Buy with confidence. Rotavo Motors connects buyers with dealers and private sellers across Kenya.
              </p>
              {(CONTACT_EMAIL || CONTACT_PHONE || CONTACT_ADDRESS) && (
                <ul className="mt-5 space-y-2 text-sm">
                  {CONTACT_ADDRESS && <li>{CONTACT_ADDRESS}</li>}
                  {CONTACT_PHONE && (
                    <li><a className="hover:text-white" href={`tel:${CONTACT_PHONE.replace(/\s+/g, '')}`}>{CONTACT_PHONE}</a></li>
                  )}
                  {CONTACT_EMAIL && (
                    <li><a className="hover:text-white" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></li>
                  )}
                </ul>
              )}
            </div>

            <div>
              <h4 className="text-white mb-5">Browse</h4>
              <ul className="space-y-3 text-sm">
                <li><Link to="/vehicles" className="hover:text-white">All vehicles</Link></li>
                <li><Link to="/auctions" className="hover:text-white">Live auctions</Link></li>
                <li><Link to="/finance" className="hover:text-white">Finance calculator</Link></li>
                <li><Link to="/vehicles?bodyType=suv" className="hover:text-white">SUVs</Link></li>
                <li><Link to="/vehicles?bodyType=sedan" className="hover:text-white">Sedans</Link></li>
                <li><Link to="/vehicles?bodyType=pickup" className="hover:text-white">Pickups</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="text-white mb-5">Sell</h4>
              <ul className="space-y-3 text-sm">
                <li><Link to="/signup" className="hover:text-white">List a vehicle</Link></li>
                <li><Link to="/seller/auctions/new" className="hover:text-white">Submit for auction</Link></li>
                <li><Link to="/seller" className="hover:text-white">Seller dashboard</Link></li>
                <li><Link to="/help" className="hover:text-white">Selling guide</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="text-white mb-5">Company</h4>
              <ul className="space-y-3 text-sm">
                <li><Link to="/about" className="hover:text-white">About Rotavo Motors</Link></li>
                <li><Link to="/help" className="hover:text-white">Help and safety</Link></li>
                <li><Link to="/terms" className="hover:text-white">Terms</Link></li>
                <li><Link to="/privacy" className="hover:text-white">Privacy</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-graphite-700 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
            <span>© {new Date().getFullYear()} Rotavo Motors</span>
            <span>Never pay a deposit before you have seen the car and the paperwork.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/Layout.jsx
// PROJECT: Rotavo Motors
// =============================================================
