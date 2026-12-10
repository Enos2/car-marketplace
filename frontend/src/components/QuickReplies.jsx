/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/components/QuickReplies.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A seller's saved quick replies, shown above the reply box in a
//   conversation (sellers only). Click a reply to drop its text into the box;
//   "Save current text" stores what is typed as a new reply; the x removes
//   one. Replies are private (GET/POST/DELETE /api/messages/templates).
//   Seller-facing, so English only like the other seller pages.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

export default function QuickReplies({ text, onPick }) {
  const [items, setItems] = useState([]);
  const [limit, setLimit] = useState(20);
  const [naming, setNaming] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/messages/templates');
      setItems(r.data.data || []);
      setLimit(r.data.limit || 20);
    } catch {
      /* quick replies are optional; the reply box still works without them */
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/messages/templates', { title, body: text });
      setTitle('');
      setNaming(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete the quick reply "${item.title}"?`)) return;
    try {
      await api.delete(`/messages/templates/${item.id}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const canSave = text.trim().length > 0 && items.length < limit;

  return (
    <div className="border-t border-ivory-200 px-3 pt-3">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick replies">
        {items.map((item) => (
          <span key={item.id} className="inline-flex items-center overflow-hidden rounded-full border border-zinc-300 bg-white text-xs">
            <button
              type="button"
              className="px-3 py-1 font-semibold text-graphite-900 hover:bg-ivory"
              onClick={() => onPick(item.body)}
              title={item.body}
            >
              {item.title}
            </button>
            <button
              type="button"
              className="px-2 py-1 text-slate hover:text-danger"
              onClick={() => remove(item)}
              aria-label={`Delete quick reply ${item.title}`}
            >
              ×
            </button>
          </span>
        ))}
        {!naming && canSave && (
          <button type="button" className="text-xs font-semibold text-brand-500" onClick={() => setNaming(true)}>
            + Save current text
          </button>
        )}
        {items.length === 0 && !naming && !canSave && (
          <span className="text-xs text-slate">Type a reply, then save it to reuse it later.</span>
        )}
      </div>

      {naming && (
        <form onSubmit={save} className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor="qr-title" className="sr-only">Name for this quick reply</label>
          <input
            id="qr-title"
            className="field !py-1 text-sm"
            maxLength={40}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name, e.g. Still available"
            required
          />
          <button type="submit" className="btn btn-outline !py-1 text-xs" disabled={busy || !title.trim()}>Save</button>
          <button type="button" className="text-xs font-semibold text-slate" onClick={() => { setNaming(false); setError(''); }}>Cancel</button>
        </form>
      )}
      {error && <p className="notice notice-error mt-2 text-xs" role="alert">{error}</p>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/QuickReplies.jsx
// PROJECT: Rotavo Motors
// =============================================================