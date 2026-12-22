// =============================================================
// FILE: frontend/src/App.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Route table for Rotavo Motors.
//
//   Route guards:
//     RequireAuth    must be signed in; otherwise sent to /signin and
//                    returned to the same page afterwards.
//     RequireSeller  seller or admin.
//     RequireAdmin   admin only, AND the administrator must have set up
//                    and passed two-factor authentication. Admins who
//                    have not are sent to /account/security instead.
//
//   Account routes: /account, /account/security, /notifications,
//   /messages, /forgot-password, /reset-password, /verify-email.
//   Seller routes also include /seller/verification, /seller/profile,
//   /seller/import, /seller/reviews and /seller/payments (payment history).
//   Offers: /offers (buyer) and /seller/offers (seller).
//   The 404 page is pages/NotFound.jsx (translated).
//   A "you are offline" notice is components/OfflineBanner.jsx.
//   Browser-tab titles come from components/RouteTitle.jsx; scrolling to the
//   top and moving focus on each page change is components/ScrollAndFocus.jsx.
//   Public pages include /dealers/:slug, /sellers/:id, /compare and
//   /finance (the finance calculator).
//   Notification settings live at /notifications/preferences.
//   Admin pages include /admin/verifications, /admin/reviews,
//   /admin/offers, /admin/promotions, /admin/payments, /admin/revenue,
//   /admin/ranking, /admin/security and /admin/analytics.
//   Sellers can open /seller/listings/:id/performance for one listing's numbers
//   and /seller/listings/:id/promote to promote it (paying with M-Pesa when it costs money).
//
//   All pages except Home are lazy-loaded (code splitting); the
//   Suspense placeholder and the error boundary live in Layout.jsx.
// =============================================================

import { lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import CompareBar from './components/CompareBar';
import ServerWakingBanner from './components/ServerWakingBanner';
import OfflineBanner from './components/OfflineBanner';
import RouteTitle from './components/RouteTitle';
import ScrollAndFocus from './components/ScrollAndFocus';
import { useAuth } from './context/AuthContext';
import useI18n from './i18n/useI18n';

// Every page except the home page is downloaded only when it is first opened,
// which keeps the first load small. Layout.jsx shows a placeholder meanwhile.
const Vehicles = lazy(() => import('./pages/Vehicles'));
const VehicleDetail = lazy(() => import('./pages/VehicleDetail'));
const MakeLanding = lazy(() => import('./pages/MakeLanding'));
const ContactSeller = lazy(() => import('./pages/ContactSeller'));
const BookViewing = lazy(() => import('./pages/BookViewing'));
const MyViewings = lazy(() => import('./pages/MyViewings'));
const ReceiptView = lazy(() => import('./pages/ReceiptView'));
const Favorites = lazy(() => import('./pages/Favorites'));
const SavedSearches = lazy(() => import('./pages/SavedSearches'));
const ReportListing = lazy(() => import('./pages/ReportListing'));
const About = lazy(() => import('./pages/About'));
const Help = lazy(() => import('./pages/Help'));
const Terms = lazy(() => import('./pages/Terms'));
const Privacy = lazy(() => import('./pages/Privacy'));
const SignIn = lazy(() => import('./pages/SignIn'));
const SignUp = lazy(() => import('./pages/SignUp'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const ConfirmEmailChange = lazy(() => import('./pages/ConfirmEmailChange'));
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'));
const AccountSecurity = lazy(() => import('./pages/AccountSecurity'));
const Notifications = lazy(() => import('./pages/Notifications'));
const NotificationPreferences = lazy(() => import('./pages/NotificationPreferences'));
const MyOffers = lazy(() => import('./pages/MyOffers'));
const SellerOffers = lazy(() => import('./pages/SellerOffers'));
const SellerTeam = lazy(() => import('./pages/SellerTeam'));
const TeamAccept = lazy(() => import('./pages/TeamAccept'));
const Messages = lazy(() => import('./pages/Messages'));
const DealerStorefront = lazy(() => import('./pages/DealerStorefront'));
const Compare = lazy(() => import('./pages/Compare'));
const Account = lazy(() => import('./pages/Account'));
const SellerVerification = lazy(() => import('./pages/SellerVerification'));
const SellerProfileSettings = lazy(() => import('./pages/SellerProfileSettings'));
const SellerImport = lazy(() => import('./pages/SellerImport'));
const SellerReviewsPage = lazy(() => import('./pages/SellerReviewsPage'));
const SellerDashboard = lazy(() => import('./pages/SellerDashboard'));
const SellerListings = lazy(() => import('./pages/SellerListings'));
const NewListing = lazy(() => import('./pages/NewListing'));
const EditListing = lazy(() => import('./pages/EditListing'));
const SellerAvailability = lazy(() => import('./pages/SellerAvailability'));
const SellerInquiries = lazy(() => import('./pages/SellerInquiries'));
const SellerViewings = lazy(() => import('./pages/SellerViewings'));
const Auctions = lazy(() => import('./pages/Auctions'));
const AuctionDetail = lazy(() => import('./pages/AuctionDetail'));
const NewAuction = lazy(() => import('./pages/NewAuction'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const AdminListings = lazy(() => import('./pages/AdminListings'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const AdminReports = lazy(() => import('./pages/AdminReports'));
const AdminViewings = lazy(() => import('./pages/AdminViewings'));
const AdminAuditLogs = lazy(() => import('./pages/AdminAuditLogs'));
const AdminAuctions = lazy(() => import('./pages/AdminAuctions'));
const AdminVerifications = lazy(() => import('./pages/AdminVerifications'));
const AdminReviews = lazy(() => import('./pages/AdminReviews'));
const AdminOffers = lazy(() => import('./pages/AdminOffers'));
const AdminPromotions = lazy(() => import('./pages/AdminPromotions'));
const AdminSecurity = lazy(() => import('./pages/AdminSecurity'));
const AdminPayments = lazy(() => import('./pages/AdminPayments'));
const AdminRevenue = lazy(() => import('./pages/AdminRevenue'));
const AdminRanking = lazy(() => import('./pages/AdminRanking'));
const PromoteListing = lazy(() => import('./pages/PromoteListing'));
const SellerPayments = lazy(() => import('./pages/SellerPayments'));
const FinanceCalculator = lazy(() => import('./pages/FinanceCalculator'));
const ListingPerformance = lazy(() => import('./pages/ListingPerformance'));
const AdminAnalytics = lazy(() => import('./pages/AdminAnalytics'));
const NotFound = lazy(() => import('./pages/NotFound'));

/** Shown while the first /auth/me call is still running. */
function GuardLoading() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-3xl px-6 py-24" role="status" aria-live="polite">
      <div className="skeleton h-8 w-48" />
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <GuardLoading />;
  if (!user) {
    return <Navigate to="/signin" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return children;
}

function RequireSeller({ children }) {
  const { user, loading, isSeller } = useAuth();
  const location = useLocation();
  if (loading) return <GuardLoading />;
  if (!user) {
    return <Navigate to="/signin" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!isSeller) return <Navigate to="/" replace />;
  return children;
}

function RequireAdmin({ children }) {
  const { user, loading, isAdmin, adminNeedsMfa } = useAuth();
  const location = useLocation();
  if (loading) return <GuardLoading />;
  if (!user) {
    return <Navigate to="/signin" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!isAdmin) return <Navigate to="/" replace />;
  if (adminNeedsMfa) return <Navigate to="/account/security" replace />;
  return children;
}

export default function App() {
  return (
    <>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/vehicles" element={<Vehicles />} />
        <Route path="/cars/:make" element={<MakeLanding />} />
        <Route path="/vehicles/:id" element={<VehicleDetail />} />
        <Route path="/vehicles/:id/contact" element={<ContactSeller />} />
        <Route path="/vehicles/:id/book" element={<BookViewing />} />
        <Route path="/vehicles/:id/report" element={<ReportListing />} />

        <Route path="/dealers/:slug" element={<DealerStorefront />} />
        <Route path="/sellers/:id" element={<DealerStorefront />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/finance" element={<FinanceCalculator />} />

        <Route path="/auctions" element={<Auctions />} />
        <Route path="/auctions/:id" element={<AuctionDetail />} />

        <Route path="/viewings" element={<RequireAuth><MyViewings /></RequireAuth>} />
        <Route path="/viewings/:id/receipt" element={<RequireAuth><ReceiptView /></RequireAuth>} />
        <Route path="/favorites" element={<RequireAuth><Favorites /></RequireAuth>} />
        <Route path="/offers" element={<RequireAuth><MyOffers /></RequireAuth>} />
        <Route path="/saved-searches" element={<RequireAuth><SavedSearches /></RequireAuth>} />

        <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
        <Route path="/account/security" element={<RequireAuth><AccountSecurity /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
        <Route path="/notifications/preferences" element={<RequireAuth><NotificationPreferences /></RequireAuth>} />
        <Route path="/messages" element={<RequireAuth><Messages /></RequireAuth>} />
        <Route path="/messages/:id" element={<RequireAuth><Messages /></RequireAuth>} />

        <Route path="/about" element={<About />} />
        <Route path="/help" element={<Help />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />

        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/confirm-email-change" element={<ConfirmEmailChange />} />
        <Route path="/unsubscribe" element={<Unsubscribe />} />

        <Route path="/seller" element={<RequireSeller><SellerDashboard /></RequireSeller>} />
        <Route path="/seller/listings" element={<RequireSeller><SellerListings /></RequireSeller>} />
        <Route path="/seller/listings/new" element={<RequireSeller><NewListing /></RequireSeller>} />
        <Route path="/seller/listings/:id/edit" element={<RequireSeller><EditListing /></RequireSeller>} />
        <Route path="/seller/listings/:id/performance" element={<RequireSeller><ListingPerformance /></RequireSeller>} />
        <Route path="/seller/listings/:id/promote" element={<RequireSeller><PromoteListing /></RequireSeller>} />
        <Route path="/seller/payments" element={<RequireSeller><SellerPayments /></RequireSeller>} />
        <Route path="/seller/verification" element={<RequireSeller><SellerVerification /></RequireSeller>} />
        <Route path="/seller/profile" element={<RequireSeller><SellerProfileSettings /></RequireSeller>} />
        <Route path="/seller/import" element={<RequireSeller><SellerImport /></RequireSeller>} />
        <Route path="/seller/reviews" element={<RequireSeller><SellerReviewsPage /></RequireSeller>} />
        <Route path="/seller/team" element={<RequireSeller><SellerTeam /></RequireSeller>} />
        <Route path="/team/accept" element={<RequireSeller><TeamAccept /></RequireSeller>} />
        <Route path="/seller/offers" element={<RequireSeller><SellerOffers /></RequireSeller>} />
        <Route path="/seller/availability" element={<RequireSeller><SellerAvailability /></RequireSeller>} />
        <Route path="/seller/inquiries" element={<RequireSeller><SellerInquiries /></RequireSeller>} />
        <Route path="/seller/viewings" element={<RequireSeller><SellerViewings /></RequireSeller>} />
        <Route path="/seller/auctions/new" element={<RequireSeller><NewAuction /></RequireSeller>} />

        <Route path="/admin" element={<RequireAdmin><AdminDashboard /></RequireAdmin>} />
        <Route path="/admin/listings" element={<RequireAdmin><AdminListings /></RequireAdmin>} />
        <Route path="/admin/users" element={<RequireAdmin><AdminUsers /></RequireAdmin>} />
        <Route path="/admin/reports" element={<RequireAdmin><AdminReports /></RequireAdmin>} />
        <Route path="/admin/viewings" element={<RequireAdmin><AdminViewings /></RequireAdmin>} />
        <Route path="/admin/auctions" element={<RequireAdmin><AdminAuctions /></RequireAdmin>} />
        <Route path="/admin/verifications" element={<RequireAdmin><AdminVerifications /></RequireAdmin>} />
        <Route path="/admin/reviews" element={<RequireAdmin><AdminReviews /></RequireAdmin>} />
        <Route path="/admin/offers" element={<RequireAdmin><AdminOffers /></RequireAdmin>} />
        <Route path="/admin/promotions" element={<RequireAdmin><AdminPromotions /></RequireAdmin>} />
        <Route path="/admin/payments" element={<RequireAdmin><AdminPayments /></RequireAdmin>} />
        <Route path="/admin/revenue" element={<RequireAdmin><AdminRevenue /></RequireAdmin>} />
        <Route path="/admin/ranking" element={<RequireAdmin><AdminRanking /></RequireAdmin>} />
        <Route path="/admin/security" element={<RequireAdmin><AdminSecurity /></RequireAdmin>} />
        <Route path="/admin/analytics" element={<RequireAdmin><AdminAnalytics /></RequireAdmin>} />
        <Route path="/admin/audit-logs" element={<RequireAdmin><AdminAuditLogs /></RequireAdmin>} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    <RouteTitle />
    <ScrollAndFocus />
    <CompareBar />
    <ServerWakingBanner />
    <OfflineBanner />
    </>
  );
}

// =============================================================
// END OF FILE: frontend/src/App.jsx
// PROJECT: Rotavo Motors
// =============================================================