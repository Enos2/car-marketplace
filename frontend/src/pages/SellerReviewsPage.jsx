// =============================================================
// FILE: frontend/src/pages/SellerReviewsPage.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller page at /seller/reviews (the link used by "new review"
//   notifications). Shows the seller's own reviews and lets them post
//   one public reply to each. Uses components/SellerReviews.jsx.
// =============================================================

import { useAuth } from '../context/AuthContext';
import SellerReviews from '../components/SellerReviews';

export default function SellerReviewsPage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">Seller</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">My reviews</h1>
      <p className="mt-2 text-sm text-slate">Reviews from buyers who viewed a car or talked with you. You can post one public reply to each.</p>
      {user && <SellerReviews sellerId={user._id} />}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/SellerReviewsPage.jsx
// PROJECT: Rotavo Motors
// =============================================================
