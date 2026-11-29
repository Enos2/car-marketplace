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
//   /seller/import and /seller/reviews.
//   Public pages include /dealers/:slug, /sellers/:id and /compare.
//   Notification settings live at /notifications/preferences.
//   Admin pages include /admin/verifications, /admin/reviews and
//   /admin/analytics.
// =============================================================

import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Vehicles from './pages/Vehicles';
import VehicleDetail from './pages/VehicleDetail';
import ContactSeller from './pages/ContactSeller';
import BookViewing from './pages/BookViewing';
import MyViewings from './pages/MyViewings';
import ReceiptView from './pages/ReceiptView';
import Favorites from './pages/Favorites';
import SavedSearches from './pages/SavedSearches';
import ReportListing from './pages/ReportListing';
import About from './pages/About';
import Help from './pages/Help';
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import SignIn from './pages/SignIn';
import SignUp from './pages/SignUp';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import AccountSecurity from './pages/AccountSecurity';
import Notifications from './pages/Notifications';
import NotificationPreferences from './pages/NotificationPreferences';
import Messages from './pages/Messages';
import DealerStorefront from './pages/DealerStorefront';
import Compare from './pages/Compare';
import Account from './pages/Account';
import CompareBar from './components/CompareBar';
import SellerVerification from './pages/SellerVerification';
import SellerProfileSettings from './pages/SellerProfileSettings';
import SellerImport from './pages/SellerImport';
import SellerReviewsPage from './pages/SellerReviewsPage';
import SellerDashboard from './pages/SellerDashboard';
import SellerListings from './pages/SellerListings';
import NewListing from './pages/NewListing';
import EditListing from './pages/EditListing';
import SellerAvailability from './pages/SellerAvailability';
import SellerInquiries from './pages/SellerInquiries';
import SellerViewings from './pages/SellerViewings';
import Auctions from './pages/Auctions';
import AuctionDetail from './pages/AuctionDetail';
import NewAuction from './pages/NewAuction';
import AdminDashboard from './pages/AdminDashboard';
import AdminListings from './pages/AdminListings';
import AdminUsers from './pages/AdminUsers';
import AdminReports from './pages/AdminReports';
import AdminViewings from './pages/AdminViewings';
import AdminAuditLogs from './pages/AdminAuditLogs';
import AdminAuctions from './pages/AdminAuctions';
import AdminVerifications from './pages/AdminVerifications';
import AdminReviews from './pages/AdminReviews';
import AdminAnalytics from './pages/AdminAnalytics';
import { useAuth } from './context/AuthContext';

function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center">
      <p className="eyebrow eyebrow-dark">404</p>
      <h1 className="mt-4 text-4xl font-extrabold text-graphite-900">Page not found</h1>
      <p className="mt-3 text-sm text-slate">The page you are looking for does not exist or has moved.</p>
      <Link to="/" className="btn btn-primary mt-8">
        Back to home
      </Link>
    </div>
  );
}

/** Shown while the first /auth/me call is still running. */
function GuardLoading() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-24" role="status" aria-live="polite">
      <div className="skeleton h-8 w-48" />
      <span className="sr-only">Loading…</span>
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
        <Route path="/vehicles/:id" element={<VehicleDetail />} />
        <Route path="/vehicles/:id/contact" element={<ContactSeller />} />
        <Route path="/vehicles/:id/book" element={<BookViewing />} />
        <Route path="/vehicles/:id/report" element={<ReportListing />} />

        <Route path="/dealers/:slug" element={<DealerStorefront />} />
        <Route path="/sellers/:id" element={<DealerStorefront />} />
        <Route path="/compare" element={<Compare />} />

        <Route path="/auctions" element={<Auctions />} />
        <Route path="/auctions/:id" element={<AuctionDetail />} />

        <Route path="/viewings" element={<RequireAuth><MyViewings /></RequireAuth>} />
        <Route path="/viewings/:id/receipt" element={<RequireAuth><ReceiptView /></RequireAuth>} />
        <Route path="/favorites" element={<RequireAuth><Favorites /></RequireAuth>} />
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

        <Route path="/seller" element={<RequireSeller><SellerDashboard /></RequireSeller>} />
        <Route path="/seller/listings" element={<RequireSeller><SellerListings /></RequireSeller>} />
        <Route path="/seller/listings/new" element={<RequireSeller><NewListing /></RequireSeller>} />
        <Route path="/seller/listings/:id/edit" element={<RequireSeller><EditListing /></RequireSeller>} />
        <Route path="/seller/verification" element={<RequireSeller><SellerVerification /></RequireSeller>} />
        <Route path="/seller/profile" element={<RequireSeller><SellerProfileSettings /></RequireSeller>} />
        <Route path="/seller/import" element={<RequireSeller><SellerImport /></RequireSeller>} />
        <Route path="/seller/reviews" element={<RequireSeller><SellerReviewsPage /></RequireSeller>} />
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
        <Route path="/admin/analytics" element={<RequireAdmin><AdminAnalytics /></RequireAdmin>} />
        <Route path="/admin/audit-logs" element={<RequireAdmin><AdminAuditLogs /></RequireAdmin>} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    <CompareBar />
    </>
  );
}

// =============================================================
// END OF FILE: frontend/src/App.jsx
// PROJECT: Rotavo Motors
// =============================================================