// =============================================================
// FILE: frontend/src/components/SellerReviews.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Reviews block for a seller, used on the dealer page and on
//   /seller/reviews. Props: sellerId.
//     - Public list with rating summary (GET /api/reviews/seller/:id).
//     - Signed-in buyers ask the server (GET .../mine) whether they
//       already reviewed this seller and whether they may. Eligible
//       buyers get a form (star rating plus comment, up to 1000
//       characters); others see a short explanation. The server stays
//       the judge: NOT_ELIGIBLE and ALREADY_REVIEWED answers are shown
//       in plain words.
//     - A buyer's own review shows as "Your review" with Edit and
//       Delete, also after a page reload.
//     - The seller can post one public reply to each review.
//   Reviewers are shown by first name and initial only.
//   Texts are translated (English / Kiswahili) through the sr.* keys.
//   The reviews themselves are written by people and are never translated.
// =============================================================

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { reviewApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Pagination from './Pagination';
import useI18n from '../i18n/useI18n';

function Stars({ value, size = 'text-base' }) {
  const { t } = useI18n();
  return (
    <span className={size} role="img" aria-label={t('sr.starsOf', { n: value })}>
      {'★'.repeat(value)}<span className="text-slate/40">{'★'.repeat(5 - value)}</span>
    </span>
  );
}

function StarPicker({ value, onChange }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t('sr.rating')} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={n === 1 ? t('sr.star1', { n }) : t('sr.starN', { n })}
          onClick={() => onChange(n)}
          className={`text-3xl leading-none ${n <= value ? 'text-brand-500' : 'text-slate/40'}`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function ReplyForm({ review, onDone }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await reviewApi.reply(review.id, text.trim());
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-2">
      <label className="label" htmlFor={`reply-${review.id}`}>{t('sr.replyLabel')}</label>
      <textarea id={`reply-${review.id}`} className="field" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} required />
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-outline" disabled={busy || !text.trim()}>{busy ? t('sr.posting') : t('sr.post')}</button>
    </form>
  );
}

export default function SellerReviews({ sellerId }) {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [editingId, setEditingId] = useState('');
  const [mine, setMine] = useState(null); // { data, eligible } for the signed-in buyer
  const [formMsg, setFormMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const isOwner = !!user && String(user._id) === String(sellerId);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const signedInBuyer = !!user && !isOwner;
  useEffect(() => {
    if (!signedInBuyer) { setMine(null); return undefined; }
    let cancelled = false;
    reviewApi
      .mine(sellerId)
      .then((r) => { if (!cancelled) setMine(r); })
      .catch(() => { if (!cancelled) setMine(null); });
    return () => { cancelled = true; };
  }, [signedInBuyer, sellerId, reloadKey]);

  const myReview = mine && mine.data ? mine.data : null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reviewApi
      .list(sellerId, { page, limit: 10 })
      .then((r) => {
        if (cancelled) return;
        setItems(r.data || []);
        setSummary(r.summary || null);
        setPages((r.pagination && r.pagination.pages) || 1);
        setLoadError('');
      })
      .catch((e) => { if (!cancelled) setLoadError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sellerId, page, reloadKey]);

  function startEdit(r) {
    setEditingId(r.id);
    setRating(r.rating);
    setComment(r.comment || '');
    setFormMsg(null);
  }

  function cancelEdit() {
    setEditingId('');
    setRating(0);
    setComment('');
  }

  async function submit(e) {
    e.preventDefault();
    if (rating < 1) { setFormMsg({ kind: 'error', text: t('sr.chooseStars') }); return; }
    setBusy(true);
    setFormMsg(null);
    try {
      if (editingId) {
        await reviewApi.update(editingId, { rating, comment: comment.trim() });
        setFormMsg({ kind: 'success', text: t('sr.updated') });
        cancelEdit();
      } else {
        await reviewApi.create(sellerId, { rating, comment: comment.trim() });
        setFormMsg({ kind: 'success', text: t('sr.thanks') });
        setRating(0);
        setComment('');
      }
      reload();
    } catch (err) {
      const known = err.code === 'NOT_ELIGIBLE' || err.code === 'ALREADY_REVIEWED';
      setFormMsg({ kind: 'error', text: known ? t(`sr.err.${err.code}`) : err.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm(t('sr.confirmDelete'))) return;
    try {
      await reviewApi.remove(id);
      cancelEdit();
      setFormMsg({ kind: 'success', text: t('sr.deleted') });
      reload();
    } catch (err) {
      setFormMsg({ kind: 'error', text: err.message });
    }
  }

  return (
    <section aria-labelledby="reviews-h" className="mt-10">
      <h2 id="reviews-h" className="text-2xl font-extrabold text-graphite-900">{t('sr.title')}</h2>
      {summary && summary.count > 0 && (
        <p className="mt-1 text-sm text-graphite-700">
          <Stars value={Math.round(summary.average)} />{' '}
          {summary.count === 1
            ? t('sr.summary1', { avg: Number(summary.average).toFixed(1) })
            : t('sr.summaryN', { avg: Number(summary.average).toFixed(1), n: summary.count })}
        </p>
      )}

      {loadError && <p className="notice notice-error mt-4" role="alert">{loadError}</p>}
      {loading && items.length === 0 && <div className="skeleton mt-4 h-24 w-full" role="status" aria-label={t('sr.loading')} />}
      {!loading && !loadError && items.length === 0 && <p className="mt-4 text-sm text-slate">{t('sr.none')}</p>}

      <ul className="mt-4 space-y-4">
        {items.map((r) => (
          <li key={r.id} className="card p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars value={r.rating} />
              <span className="text-sm font-semibold text-graphite-900">{myReview && myReview.id === r.id ? t('sr.yours') : r.reviewerName}</span>
              {r.verifiedBy && <span className="badge">{t('sr.verified')}</span>}
              <time className="text-xs text-slate" dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE')}</time>
            </div>
            {r.comment && <p className="mt-2 whitespace-pre-line text-sm text-graphite-700">{r.comment}</p>}
            {r.sellerReply && (
              <div className="mt-3 border-l-2 border-brand-500 pl-3">
                <p className="text-xs font-semibold text-graphite-900">{t('sr.sellerReply')}</p>
                <p className="whitespace-pre-line text-sm text-graphite-700">{r.sellerReply}</p>
              </div>
            )}
            {isOwner && !r.sellerReply && <ReplyForm review={r} onDone={reload} />}
            {myReview && myReview.id === r.id && (
              <div className="mt-3 flex gap-4 text-sm font-semibold">
                <button type="button" className="text-brand-500" onClick={() => startEdit(r)}>{t('sr.edit')}</button>
                <button type="button" className="text-danger" onClick={() => remove(r.id)}>{t('sr.delete')}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {pages > 1 && <Pagination page={page} pages={pages} onChange={setPage} />}

      {!isOwner && (
        <div className="card mt-8 p-6">
          <h3 className="text-lg font-bold text-graphite-900">{editingId ? t('sr.editTitle') : t('sr.writeTitle')}</h3>
          {formMsg && <p className={`notice notice-${formMsg.kind} mt-3`} role={formMsg.kind === 'error' ? 'alert' : 'status'}>{formMsg.text}</p>}
          {!user ? (
            <p className="mt-2 text-sm text-slate">
              <Link to="/signin" state={{ from: typeof window !== 'undefined' ? window.location.pathname : '/' }} className="font-semibold text-brand-500">{t('sr.signinA')}</Link> {t('sr.signinB')}
            </p>
          ) : !editingId && myReview ? (
            <p className="mt-2 text-sm text-slate">
              {t('sr.already')}
              {myReview.status === 'removed' && t('sr.removed')}
            </p>
          ) : !editingId && mine && !mine.eligible ? (
            <p className="mt-2 text-sm text-slate">
              {t('sr.notEligible')}
            </p>
          ) : (
            <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
              <StarPicker value={rating} onChange={setRating} />
              <div>
                <label className="label" htmlFor="review-comment">{t('sr.experience')}</label>
                <textarea id="review-comment" className="field" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
                <p className="field-hint">{t('sr.hint')}</p>
              </div>
              <div className="flex gap-3">
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t('sr.sending') : editingId ? t('sr.save') : t('sr.publish')}</button>
                {editingId && <button type="button" className="btn btn-outline" onClick={cancelEdit}>{t('sr.cancel')}</button>}
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/SellerReviews.jsx
// PROJECT: Rotavo Motors
// =============================================================