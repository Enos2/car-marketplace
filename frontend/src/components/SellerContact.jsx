// =============================================================
// FILE: frontend/src/components/SellerContact.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Call" and "WhatsApp" buttons for a vehicle page.
//     - Signed-out visitors are asked to sign in first (phone numbers are
//       never in public pages).
//     - The number is fetched only when the buyer taps the button
//       (GET /api/vehicles/:id/seller-contact), then shown with a Call link
//       and, when the seller allows it, a WhatsApp link with a ready message
//       naming the car and linking back to this page.
//     - When the seller shares nothing, the box says so and points to
//       messages instead.
//     - Not shown to the seller on their own car.
//   Links open WhatsApp or the phone app; nothing is sent by Rotavo Motors.
// =============================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import useI18n from '../i18n/useI18n';
import { whatsappLink } from '../utils/shareLinks';

export default function SellerContact({ vehicle }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [state, setState] = useState('idle'); // idle | loading | ready | error
  const [contact, setContact] = useState(null);

  const vehicleId = vehicle && vehicle._id;
  const sellerId = vehicle && vehicle.seller && (vehicle.seller._id || vehicle.seller);
  const isOwner = user && sellerId && String(sellerId) === String(user._id);
  if (!vehicle || vehicle.status !== 'published' || isOwner) return null;

  if (!user) {
    return (
      <p className="mt-3 text-center text-xs text-zinc-500">
        <Link to="/signin" state={{ from: `/vehicles/${vehicleId}` }} className="font-semibold text-brand-500">{t('signin.title')}</Link>{' '}
        {t('contact.signInToCall')}
      </p>
    );
  }

  function reveal() {
    setState('loading');
    vehicleApi
      .sellerContact(vehicleId)
      .then((r) => { setContact(r.data); setState('ready'); })
      .catch(() => setState('error'));
  }

  const title = `${vehicle.year} ${vehicle.make} ${vehicle.model}`;

  return (
    <div className="mt-3">
      {(state === 'idle' || state === 'loading' || state === 'error') && (
        <button type="button" className="btn btn-outline w-full" onClick={reveal} disabled={state === 'loading'}>
          {state === 'loading' ? t('common.loading') : t('contact.showPhone')}
        </button>
      )}
      {state === 'error' && <p className="notice notice-error mt-2" role="alert">{t('contact.phoneError')}</p>}

      {state === 'ready' && contact && !contact.available && (
        <p className="notice notice-info" role="status">{t('contact.noPhone')}</p>
      )}

      {state === 'ready' && contact && contact.available && (
        <div className="space-y-2" role="status">
          <a href={`tel:${contact.phone}`} className="btn btn-outline w-full">
            {t('contact.call')} {contact.phone}
          </a>
          {contact.whatsapp && (
            <a
              href={whatsappLink(contact.phone, t('contact.waMessage', { car: title, url: `${window.location.origin}/vehicles/${vehicleId}` }))}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary w-full"
            >
              {t('contact.whatsapp')}
            </a>
          )}
          <p className="text-xs text-zinc-500">
            {t('contact.safety')}{' '}
            <Link to="/help#safety" className="font-semibold text-brand-500 underline">{t('contact.safetyMore')}</Link>
          </p>
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/SellerContact.jsx
// PROJECT: Rotavo Motors
// =============================================================