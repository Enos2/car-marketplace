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
//     - English / Kiswahili switcher (i18n/); all text here comes from t()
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
import LanguageSwitcher from './LanguageSwitcher';
import useI18n from '../i18n/useI18n';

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
  const { t } = useI18n();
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
      <a href="#main" className="skip-link">{t('nav.skip')}</a>

      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-30 bg-graphite-900 on-dark border-b border-graphite-700">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <Link to="/" className="shrink-0" aria-label={t('nav.homeLabel')}>
            <Logo tone="light" compactOnPhone={!!user} />
          </Link>

          <nav className="hidden md:flex items-center gap-7" aria-label={t('nav.main')}>
            <NavLink to="/vehicles" className={navLinkClass}>{t('nav.browse')}</NavLink>
            <NavLink to="/auctions" className={navLinkClass}>{t('nav.auctions')}</NavLink>
            {user && <NavLink to="/favorites" className={navLinkClass}>{t('nav.saved')}</NavLink>}
            {user && <NavLink to="/viewings" className={navLinkClass}>{t('nav.viewings')}</NavLink>}
            {isSeller && <NavLink to="/seller" className={navLinkClass}>{t('nav.dashboard')}</NavLink>}
            {isAdmin && <NavLink to="/admin" className={navLinkClass}>{t('nav.admin')}</NavLink>}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher />
            {!user && (
              <>
                <NavLink to="/signin" className="hidden sm:block text-sm font-medium text-zinc-300 hover:text-white px-2">
                  {t('nav.signin')}
                </NavLink>
                <NavLink to="/signup" className="btn btn-primary !py-2.5">
                  {t('nav.sell')}
                </NavLink>
              </>
            )}

            {user && (
              <>
                <Link
                  to="/notifications"
                  className="relative p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-graphite-800"
                  aria-label={unread > 0 ? t('nav.notificationsUnread', { count: unread }) : t('nav.notifications')}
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
                    aria-label={t('nav.accountMenu')}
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
                        {t('menu.security')}
                      </Link>
                      <Link role="menuitem" to="/account" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        {t('menu.account')}
                      </Link>
                      <Link role="menuitem" to="/messages" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        {t('menu.messages')}
                      </Link>
                      {isSeller && (
                        <Link role="menuitem" to="/seller/verification" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          {t('menu.verification')}
                        </Link>
                      )}
                      {isSeller && (
                        <Link role="menuitem" to="/seller/profile" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          {t('menu.profile')}
                        </Link>
                      )}
                      {isSeller && (
                        <Link role="menuitem" to="/seller/import" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          {t('menu.import')}
                        </Link>
                      )}
                      <Link role="menuitem" to="/offers" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        {t('menu.offers')}
                      </Link>
                      {isSeller && (
                        <Link role="menuitem" to="/seller/offers" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                          {t('menu.offersReceived')}
                        </Link>
                      )}
                      <Link role="menuitem" to="/notifications" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        {t('nav.notifications')}
                      </Link>
                      <Link role="menuitem" to="/saved-searches" className="block px-4 py-2.5 text-sm hover:bg-ivory">
                        {t('menu.savedSearches')}
                      </Link>
                      <button
                        role="menuitem"
                        type="button"
                        onClick={handleLogout}
                        className="block w-full text-left px-4 py-2.5 text-sm text-brand-500 font-semibold hover:bg-ivory border-t border-ivory-200"
                      >
                        {t('menu.signout')}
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
              aria-label={menuOpen ? t('nav.menuClose') : t('nav.menuOpen')}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {menuOpen ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav id="mobile-menu" className="md:hidden border-t border-graphite-700 px-4 py-3 space-y-1" aria-label={t('nav.mobile')}>
            <NavLink to="/vehicles" className={mobileLinkClass}>{t('nav.browse')}</NavLink>
            <NavLink to="/auctions" className={mobileLinkClass}>{t('nav.auctions')}</NavLink>
            {user && <NavLink to="/favorites" className={mobileLinkClass}>{t('nav.saved')}</NavLink>}
            {user && <NavLink to="/viewings" className={mobileLinkClass}>{t('nav.viewings')}</NavLink>}
            {isSeller && <NavLink to="/seller" className={mobileLinkClass}>{t('nav.dashboard')}</NavLink>}
            {isAdmin && <NavLink to="/admin" className={mobileLinkClass}>{t('nav.admin')}</NavLink>}
            {!user && <NavLink to="/signin" className={mobileLinkClass}>{t('nav.signin')}</NavLink>}
          </nav>
        )}
      </header>

      {/* ---------- Security banners ---------- */}
      {adminNeedsMfa && (
        <div className="bg-brand-700 text-white text-sm">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold">{t('banner.mfa')}</span>
            <Link to="/account/security" className="underline font-semibold">{t('banner.mfaCta')}</Link>
          </div>
        </div>
      )}

      {showVerifyBanner && (
        <div className="bg-champagne/20 border-b border-champagne/40 text-graphite-900 text-sm">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{t('banner.verify')}</span>
            {verifyState === 'sent' ? (
              <span className="font-semibold text-success">{t('banner.verifySent')}</span>
            ) : (
              <button
                type="button"
                onClick={resendVerification}
                disabled={verifyState === 'sending'}
                className="underline font-semibold disabled:opacity-60"
              >
                {verifyState === 'sending' ? t('banner.verifySending') : t('banner.verifyResend')}
              </button>
            )}
            {verifyState === 'error' && <span className="text-danger">{t('banner.verifyError')}</span>}
          </div>
        </div>
      )}

      <main id="main" className="flex-1" tabIndex={-1}>
        <ErrorBoundary key={location.pathname}>
          <Suspense
            fallback={
              <div className="mx-auto max-w-3xl px-6 py-24" role="status" aria-live="polite">
                <div className="skeleton h-8 w-48" />
                <span className="sr-only">{t('common.loading')}</span>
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
                {t('footer.blurb')}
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
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-white mb-5">{t('footer.browse')}</h2>
              <ul className="space-y-3 text-sm">
                <li><Link to="/vehicles" className="hover:text-white">{t('footer.allVehicles')}</Link></li>
                <li><Link to="/auctions" className="hover:text-white">{t('footer.liveAuctions')}</Link></li>
                <li><Link to="/finance" className="hover:text-white">{t('footer.finance')}</Link></li>
                <li><Link to="/vehicles?bodyType=suv" className="hover:text-white">{t('footer.suvs')}</Link></li>
                <li><Link to="/vehicles?bodyType=sedan" className="hover:text-white">{t('footer.sedans')}</Link></li>
                <li><Link to="/vehicles?bodyType=pickup" className="hover:text-white">{t('footer.pickups')}</Link></li>
              </ul>
            </div>

            <div>
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-white mb-5">{t('footer.sell')}</h2>
              <ul className="space-y-3 text-sm">
                <li><Link to="/signup" className="hover:text-white">{t('footer.listVehicle')}</Link></li>
                <li><Link to="/seller/auctions/new" className="hover:text-white">{t('footer.submitAuction')}</Link></li>
                <li><Link to="/seller" className="hover:text-white">{t('footer.sellerDashboard')}</Link></li>
                <li><Link to="/help" className="hover:text-white">{t('footer.sellingGuide')}</Link></li>
              </ul>
            </div>

            <div>
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-white mb-5">{t('footer.company')}</h2>
              <ul className="space-y-3 text-sm">
                <li><Link to="/about" className="hover:text-white">{t('footer.about')}</Link></li>
                <li><Link to="/help" className="hover:text-white">{t('footer.help')}</Link></li>
                <li><Link to="/terms" className="hover:text-white">{t('footer.terms')}</Link></li>
                <li><Link to="/privacy" className="hover:text-white">{t('footer.privacy')}</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-graphite-700 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
            <span>© {new Date().getFullYear()} Rotavo Motors</span>
            <span>{t('footer.warning')}</span>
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