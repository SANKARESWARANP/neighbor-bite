import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { newPickupCode } from '../api/reservation.api';
import type { PickupCode } from '../types/reservation.types';
import { loadPickupCode, savePickupCode } from '../utils/pickupCodeCache';
import { shortDate } from '../utils/reservationText';

interface PickupCodeCardProps {
  reservationId: number;
  /** A code was made before, maybe on another device */
  hadCode: boolean;
}

// The code is hidden until tapped (like the wireframe), so it isn't on screen
// before pickup.
export function PickupCodeCard({ reservationId, hadCode }: PickupCodeCardProps) {
  const [code, setCode] = useState<PickupCode | null>(() => loadPickupCode(reservationId));
  const [revealed, setRevealed] = useState(false);
  const [view, setView] = useState<'otp' | 'qr'>('otp');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  async function makeCode() {
    setLoading(true);
    setError(null);
    try {
      const fresh = await newPickupCode(reservationId);
      savePickupCode(reservationId, fresh);
      setCode(fresh);
      setRevealed(true);
      setConfirmNew(false);
    } catch (err) {
      setError(getApiError(err, 'Could not get a pickup code. Please try again.').message);
    } finally {
      setLoading(false);
    }
  }

  function reveal() {
    if (code) setRevealed(true);
    else void makeCode();
  }

  return (
    <section className="res-card res-code">
      <div className="res-card-head">
        <h2>
          <Icon name="lock" className="res-green" />
          Your pickup code
        </h2>
        {revealed && code && (
          <div className="res-seg" role="tablist">
            <button type="button" role="tab" aria-selected={view === 'otp'} className={view === 'otp' ? 'on' : ''} onClick={() => setView('otp')}>
              OTP
            </button>
            <button type="button" role="tab" aria-selected={view === 'qr'} className={view === 'qr' ? 'on' : ''} onClick={() => setView('qr')}>
              QR code
            </button>
          </div>
        )}
      </div>

      {revealed && code ? (
        <div className="res-code-body">
          {view === 'otp' ? (
            <>
              <div className="res-otp" aria-label={`Pickup code ${code.otp.split('').join(' ')}`}>
                {code.otp.slice(0, 3)} {code.otp.slice(3)}
              </div>
              <p>Tell this code to the provider, or let them type it in.</p>
            </>
          ) : (
            <>
              <img className="res-qr" src={code.qr_image} alt="Pickup QR code" width={200} height={200} />
              <p>The provider scans this code at pickup.</p>
            </>
          )}
          <div className="res-code-tags">
            <span>
              <Icon name="lock" size="sm" />
              Single-use
            </span>
            <span>
              <Icon name="clock" size="sm" />
              Valid until {shortDate(code.valid_until)}
            </span>
            <span>
              <Icon name="eye" size="sm" />
              Don't share it before pickup
            </span>
          </div>
          <div className="res-code-actions">
            <Button variant="ghost" size="sm" onClick={() => setRevealed(false)}>
              Hide code
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmNew(true)} disabled={loading}>
              Get a new code
            </Button>
          </div>
        </div>
      ) : (
        <div className="res-code-body">
          <div className="res-otp res-otp-hidden" aria-hidden="true">
            ●●● ●●●
          </div>
          <p>
            {code
              ? 'Your code is hidden. Show it when you reach the pickup point.'
              : hadCode
                ? "You made a code on another screen. Showing it here makes a new one, and the old one stops working."
                : 'Show this code to the provider when you collect the food.'}
          </p>
          <Button onClick={reveal} isLoading={loading} icon={<Icon name="qr" size="sm" />}>
            Show pickup code
          </Button>
        </div>
      )}

      {confirmNew && (
        <Alert variant="warn" className="res-gap-top">
          <div className="res-alert-row">
            <span>A new code replaces this one. Use it only if you think someone saw your code.</span>
            <span className="res-alert-actions">
              <Button size="sm" variant="ghost" onClick={() => setConfirmNew(false)} disabled={loading}>
                Keep this code
              </Button>
              <Button size="sm" variant="outline" onClick={makeCode} isLoading={loading}>
                Make a new code
              </Button>
            </span>
          </div>
        </Alert>
      )}
      {error && (
        <Alert variant="danger" className="res-gap-top">
          {error}
        </Alert>
      )}
    </section>
  );
}
