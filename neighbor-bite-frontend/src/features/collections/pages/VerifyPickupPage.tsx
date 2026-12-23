import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { OtpInput } from '../../../shared/common-components/OtpInput/OtpInput';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { shortDate } from '../../reservations/utils/reservationText';
import { getWaitingPickups, verifyPickup } from '../api/collection.api';
import { QrScanner } from '../components/QrScanner';
import type { AlreadyUsedInfo, VerifyInput, WaitingPickups } from '../types/collection.types';
import './Collections.scss';

type Method = 'otp' | 'qr';

interface Feedback {
  variant: 'danger' | 'warn';
  content: ReactNode;
}

interface WaitingState {
  version: number;
  data?: WaitingPickups;
  error?: string;
}

function plural(count: number, unit: string) {
  return `${count} ${unit}`;
}

// Turns a failed verify call into the message shown above the form.
function feedbackFor(error: unknown): Feedback {
  const info = getApiError(error, 'Could not verify the pickup. Please try again.');
  const body = (info.data ?? {}) as AlreadyUsedInfo & { attempts_left?: number };

  switch (info.code) {
    case 'INVALID_CODE': {
      const left = body.attempts_left;
      return {
        variant: 'danger',
        content: (
          <>
            <b>Not recognised.</b> {info.message.replace(/^(Code|QR code) not recognised\.\s*/, '')}{' '}
            {left === 0
              ? 'That was the last try: verifying is locked for 5 minutes.'
              : left !== undefined
                ? `${left} attempt${left === 1 ? '' : 's'} left.`
                : ''}
          </>
        ),
      };
    }
    case 'ALREADY_USED': {
      const who = [body.receiver_name, body.quantity && body.quantity_unit ? plural(body.quantity, body.quantity_unit) : null]
        .filter(Boolean)
        .join(', ');
      return {
        variant: 'warn',
        content: (
          <>
            <b>Already used.</b> This code was used{body.verified_at ? ` on ${shortDate(body.verified_at)}` : ''}
            {who ? ` (${who})` : ''}.
          </>
        ),
      };
    }
    case 'NOT_ACTIVE':
      return {
        variant: 'danger',
        content: (
          <>
            <b>Can't verify.</b> This reservation was cancelled or has expired.
          </>
        ),
      };
    case 'TOO_MANY_ATTEMPTS':
      return {
        variant: 'danger',
        content: (
          <>
            <b>Too many wrong codes.</b> Please wait 5 minutes before trying again.
          </>
        ),
      };
    default:
      return { variant: 'danger', content: info.message };
  }
}

// /my/verify (U19): the provider checks the receiver's OTP or QR code.
export default function VerifyPickupPage() {
  const navigate = useNavigate();
  const [method, setMethod] = useState<Method>('otp');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // The camera runs until a code is read; after a failed scan it waits for "Scan again",
  // so one bad QR code isn't sent over and over (each wrong code uses up an attempt).
  const [scanning, setScanning] = useState(true);

  const [waitingVersion, setWaitingVersion] = useState(0);
  const [waiting, setWaiting] = useState<WaitingState | null>(null);

  useEffect(() => {
    let cancelled = false;
    getWaitingPickups()
      .then((data) => !cancelled && setWaiting({ version: waitingVersion, data }))
      .catch((error) => {
        if (cancelled) return;
        const message = getApiError(error, 'Could not load the waiting list.').message;
        setWaiting((current) => ({ version: waitingVersion, data: current?.data, error: message }));
      });
    return () => {
      cancelled = true;
    };
  }, [waitingVersion]);

  async function submit(input: VerifyInput) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await verifyPickup(input);
      navigate(`/my/verify/success?r=${result.reservation_id}`);
    } catch (error) {
      setFeedback(feedbackFor(error));
      setBusy(false);
      // Someone may have collected or cancelled meanwhile.
      setWaitingVersion((v) => v + 1);
    }
  }

  function submitOtp(event: FormEvent) {
    event.preventDefault();
    if (otp.length === 6 && !busy) void submit({ method: 'OTP', otp });
  }

  function switchTo(next: Method) {
    setMethod(next);
    setFeedback(null);
    setScanning(true);
  }

  const items = waiting?.data?.items;

  return (
    <div className="col-page">
      <div className="col-head">
        <h1>Verify a pickup</h1>
        <p>
          Ask the receiver for their 6-digit OTP or scan their QR code. Only you can verify pickups for your
          posts.
        </p>
      </div>

      <div className="col-split">
        <section className="col-card">
          <div className="col-card-head">
            <div className="col-seg" role="tablist" aria-label="Verification method">
              <button
                type="button"
                role="tab"
                aria-selected={method === 'otp'}
                className={method === 'otp' ? 'on' : ''}
                onClick={() => switchTo('otp')}
              >
                <Icon name="lock" size="sm" />
                Enter OTP
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === 'qr'}
                className={method === 'qr' ? 'on' : ''}
                onClick={() => switchTo('qr')}
              >
                <Icon name="scan" size="sm" />
                Scan QR
              </button>
            </div>
            <span className="col-muted">You choose the method</span>
          </div>

          {feedback && (
            <Alert variant={feedback.variant} className="col-feedback">
              {feedback.content}
            </Alert>
          )}

          {method === 'otp' ? (
            <form className="col-otp" onSubmit={submitOtp}>
              <div className="col-label">Receiver's pickup code</div>
              <OtpInput
                value={otp}
                onChange={(value) => {
                  setOtp(value);
                  setFeedback(null);
                }}
                disabled={busy}
              />
              <Button type="submit" size="lg" isLoading={busy} disabled={otp.length !== 6} className="col-verify-btn">
                <Icon name="check" />
                Verify &amp; complete pickup
              </Button>
            </form>
          ) : (
            <div className="col-qr">
              {scanning ? (
                <QrScanner
                  onDetected={(token) => {
                    setScanning(false);
                    void submit({ method: 'QR', token });
                  }}
                />
              ) : (
                <div className="col-qr-paused">
                  {busy ? (
                    <p>Checking the QR code…</p>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setFeedback(null);
                        setScanning(true);
                      }}
                    >
                      <Icon name="scan" />
                      Scan again
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="col-card col-waiting">
          <div className="col-card-head">
            <h3>Waiting for pickup</h3>
            {waiting?.data && <span className="col-tag">{waiting.data.total}</span>}
          </div>

          {waiting?.error && !items && (
            <Alert variant="danger">
              <div className="col-alert-row">
                <span>{waiting.error}</span>
                <Button size="sm" variant="outline" onClick={() => setWaitingVersion((v) => v + 1)}>
                  Try again
                </Button>
              </div>
            </Alert>
          )}
          {!waiting && <div className="col-skeleton" />}
          {items && items.length === 0 && (
            <p className="col-empty">
              No pickups waiting. When someone reserves your food, they'll show up here.
            </p>
          )}
          {items && items.length > 0 && (
            <ul className="col-list">
              {items.map((item) => (
                <li key={item.reservation_id}>
                  <Link to={`/my/reservations/${item.reservation_id}`} className="col-row">
                    <Avatar name={item.receiver.display_name} src={item.receiver.avatar_url} size="sm" />
                    <div className="col-row-text">
                      <b>{item.receiver.display_name}</b>
                      <small>
                        {plural(item.quantity, item.food.quantity_unit)} · {item.food.title}
                      </small>
                      {!item.has_code && <small className="col-nocode">Hasn't opened their code yet</small>}
                    </div>
                    <time dateTime={item.reserved_at} title="Reserved at">
                      {new Date(item.reserved_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {waiting?.data && waiting.data.total > waiting.data.items.length && (
            <p className="col-muted col-more">Showing the {waiting.data.items.length} most urgent.</p>
          )}
        </section>
      </div>
    </div>
  );
}
