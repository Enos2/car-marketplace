/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/Messages.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Inbox and conversation view for buyers and sellers.
//     /messages        list of conversations (unread count, preview)
//     /messages/:id    one conversation with a reply box
//   Uses /api/messages/threads. Messages are plain text (React escapes
//   them), the receiver sees a warning on messages with wording common
//   in advance-payment scams (with a link to the safety guide), and a user
//   can block the other person.
//   Sellers also get their saved quick replies above the reply box.
//   Guest enquiries (no account) cannot be answered here.
// =============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { messageApi } from '../services/api';
import useI18n from '../i18n/useI18n';
import { useAuth } from '../context/AuthContext';
import QuickReplies from '../components/QuickReplies';

function when(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(lang === 'sw' ? 'sw-KE' : 'en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function ThreadList({ activeId }) {
  const { t, lang } = useI18n();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    messageApi
      .threads({ limit: 50 })
      .then((r) => { if (!cancelled) setItems(r.data || []); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeId]);

  if (loading) return <div className="skeleton h-24 w-full" role="status" aria-label={t('msg.loadingList')} />;
  if (error) return <p className="notice notice-error">{error}</p>;
  if (items.length === 0) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-slate">{t('msg.none')}</p>
        <Link to="/vehicles" className="mt-3 inline-block text-sm font-semibold text-brand-500">{t('fav.browse')}</Link>
      </div>
    );
  }
  return (
    <ul className="card divide-y divide-ivory-200 overflow-hidden">
      {items.map((th) => (
        <li key={th.id}>
          <Link
            to={`/messages/${th.id}`}
            className={`block px-4 py-3 hover:bg-ivory ${th.id === activeId ? 'bg-ivory' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-graphite-900">{th.counterpart}</p>
              {th.unread > 0 && (
                <span className="badge badge-new" aria-label={t('msg.unreadLabel', { n: th.unread })}>{th.unread}</span>
              )}
            </div>
            <p className="truncate text-xs text-slate">{th.vehicle}</p>
            <p className="mt-1 truncate text-sm text-graphite-700">{th.preview}</p>
            <p className="mt-1 text-xs text-slate">{when(th.lastActivityAt, lang)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Conversation({ id }) {
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const endRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await messageApi.thread(id);
      setThread(r.thread);
      setMessages(r.data || []);
      setError('');
    } catch (e) {
      setError(e.status === 404 ? t('msg.notFound') : e.message);
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    load(); // the component remounts per conversation (key={id}), so loading starts true
    const timer = setInterval(load, 20000); // gentle polling for new replies
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  async function onSend(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const r = await messageApi.send(id, body);
      setMessages((m) => [...m, r.data]);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  async function onBlock() {
    if (!thread || !window.confirm(t('msg.blockConfirm'))) return;
    try {
      // The API blocks by user id; it is returned by the thread owner view.
      if (!thread.counterpartId) {
        setError(t('msg.blockUnavailable'));
        return;
      }
      await messageApi.block(thread.counterpartId);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <div className="skeleton h-64 w-full" role="status" aria-label={t('msg.loadingOne')} />;
  if (error && !thread) {
    return (
      <div className="card p-6">
        <p className="notice notice-error">{error}</p>
        <button type="button" className="btn btn-outline mt-4" onClick={() => navigate('/messages')}>{t('msg.back')}</button>
      </div>
    );
  }

  return (
    <section className="card flex h-[70vh] flex-col overflow-hidden" aria-label={t('msg.conversation')}>
      <header className="flex items-center justify-between gap-3 border-b border-ivory-200 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-graphite-900">{thread.counterpart}</p>
          {thread.vehicleId ? (
            <Link to={`/vehicles/${thread.vehicleId}`} className="truncate text-xs text-brand-500">{thread.vehicle}</Link>
          ) : (
            <p className="truncate text-xs text-slate">{thread.vehicle}</p>
          )}
        </div>
        {thread.counterpartId && !thread.blockedByMe && (
          <button type="button" className="text-xs font-semibold text-slate hover:text-danger" onClick={onBlock}>
            {t('msg.block')}
          </button>
        )}
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-ivory px-4 py-4">
        {thread.firstMessage && (
          <div className="max-w-[85%] rounded-xl bg-white px-3 py-2 text-sm shadow-sm">
            <p className="whitespace-pre-wrap break-words">{thread.firstMessage.body}</p>
            <p className="mt-1 text-xs text-slate">{when(thread.firstMessage.createdAt, lang)} · {t('msg.firstEnquiry')}</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.mine ? 'bg-graphite-900 text-white' : 'bg-white shadow-sm'}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              {m.warning === 'scam' && (
                <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900" role="alert">
                  {t('msg.scam')}{' '}
                  <Link to="/help#safety" className="font-semibold underline">{t('contact.safetyMore')}</Link>
                </p>
              )}
              <p className={`mt-1 text-xs ${m.mine ? 'text-zinc-300' : 'text-slate'}`}>{when(m.createdAt, lang)}</p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && <p className="notice notice-error mx-4 mt-3">{error}</p>}

      {thread.canReply && user && user.role === 'seller' && (
        <QuickReplies
          text={text}
          onPick={(body) => setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${body}` : body).slice(0, 2000))}
        />
      )}

      {thread.canReply ? (
        <form onSubmit={onSend} className="flex gap-2 border-t border-ivory-200 p-3">
          <label htmlFor="reply" className="sr-only">{t('msg.yourMessage')}</label>
          <textarea
            id="reply"
            className="field min-h-[44px] flex-1 resize-none"
            rows={2}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('msg.placeholder')}
          />
          <button type="submit" className="btn btn-primary self-end" disabled={sending || !text.trim()}>
            {sending ? t('common.sending') : t('msg.send')}
          </button>
        </form>
      ) : (
        <p className="border-t border-ivory-200 p-3 text-sm text-slate">
          {thread.blockedByMe
            ? t('msg.youBlocked')
            : t('msg.cannotReply')}
        </p>
      )}
    </section>
  );
}

export default function Messages() {
  const { id } = useParams();
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">{t('msg.title')}</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-[320px_1fr]">
        <div className={id ? 'hidden md:block' : ''}><ThreadList activeId={id} /></div>
        <div>
          {id ? (
            <>
              <Link to="/messages" className="mb-3 inline-block text-sm font-semibold text-brand-500 md:hidden">{t('msg.allConversations')}</Link>
              <Conversation id={id} key={id} />
            </>
          ) : (
            <div className="card hidden p-10 text-center text-sm text-slate md:block">
              {t('msg.choose')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Messages.jsx
// PROJECT: Rotavo Motors
// =============================================================