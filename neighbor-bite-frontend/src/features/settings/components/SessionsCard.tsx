import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { logoutOtherSessions, logoutSession } from '../api/settings.api';
import type { Session } from '../types/settings.types';

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "just now", "5 minutes ago", "2 hours ago", "3 days ago" */
function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  return relative.format(-Math.round(hours / 24), 'day');
}

interface SessionsCardProps {
  sessions: Session[];
  onReload: () => Promise<void>;
}

export function SessionsCard({ sessions, onReload }: SessionsCardProps) {
  const [busy, setBusy] = useState<number | 'others' | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const others = sessions.filter((session) => !session.is_current);

  async function run(target: number | 'others', action: () => Promise<string>, fallback: string) {
    setBusy(target);
    setStatus(null);
    try {
      const message = await action();
      await onReload();
      setStatus({ ok: true, message });
    } catch (error) {
      setStatus({ ok: false, message: getApiError(error, fallback).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      noPadding
      title={
        <h2 className="settings-card-title">
          <Icon name="device" />
          Active sessions
        </h2>
      }
      action={
        <Button
          variant="ghost"
          size="sm"
          disabled={others.length === 0 || busy !== null}
          isLoading={busy === 'others'}
          onClick={() =>
            run(
              'others',
              async () => {
                const count = await logoutOtherSessions();
                return `Logged out ${count} other session${count === 1 ? '' : 's'}.`;
              },
              'Could not log out your other sessions.',
            )
          }
        >
          Log out all other sessions
        </Button>
      }
    >
      <ul className="session-list">
        {sessions.map((session) => (
          <li key={session.session_id} className="session-item">
            <span className="session-icon">
              <Icon name="device" />
            </span>
            <div className="session-text">
              <div className="session-title">
                {session.is_current ? 'This device' : 'Another device'}
                {session.is_current && <span className="settings-tag ok">Current</span>}
              </div>
              <div className="session-sub">
                {session.is_current ? 'Active now' : `Last active ${timeAgo(session.last_active_at)}`}
              </div>
            </div>
            {!session.is_current && (
              <Button
                variant="ghost"
                size="xs"
                disabled={busy !== null}
                isLoading={busy === session.session_id}
                onClick={() =>
                  run(
                    session.session_id,
                    async () => {
                      await logoutSession(session.session_id);
                      return 'That session was logged out.';
                    },
                    'Could not log out that session.',
                  )
                }
              >
                Log out
              </Button>
            )}
          </li>
        ))}
        {sessions.length === 0 && <li className="session-empty">No active sessions found.</li>}
      </ul>

      <p className="settings-note session-note">
        A logged-out device can stay signed in for up to 15 minutes, until its access expires.
      </p>
      {status && (
        <Alert variant={status.ok ? 'ok' : 'danger'} className="session-alert">
          {status.message}
        </Alert>
      )}
    </Card>
  );
}

export default SessionsCard;
