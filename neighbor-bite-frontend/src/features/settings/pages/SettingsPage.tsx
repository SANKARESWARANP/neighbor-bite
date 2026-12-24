import { useEffect, useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { getApiError } from '../../../shared/utils/api/errors';
import { useAuth } from '../../auth/context/AuthContext';
import { getNotificationSettings, getSessions } from '../api/settings.api';
import { NotificationsCard } from '../components/NotificationsCard';
import { SecurityCard } from '../components/SecurityCard';
import { DangerZoneCard } from '../components/DangerZoneCard';
import { SessionsCard } from '../components/SessionsCard';
import { HiddenProvidersCard } from '../components/HiddenProvidersCard';
import type { NotificationSettings, Session } from '../types/settings.types';
import './SettingsPage.scss';

interface SettingsData {
  notifications: NotificationSettings;
  sessions: Session[];
}

export default function SettingsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<SettingsData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    Promise.all([getNotificationSettings(), getSessions()])
      .then(([notifications, sessions]) => {
        if (!cancelled) setData({ notifications, sessions });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getApiError(error, 'Could not load your settings.').message);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function reloadSessions() {
    const sessions = await getSessions();
    setData((current) => current && { ...current, sessions });
  }

  return (
    <div className="settings-page">
      <header className="settings-head">
        <h1>Account settings</h1>
        <p>Security, notifications, sessions and your account</p>
      </header>

      {loadError && (
        <div className="settings-stack">
          <Alert variant="danger">{loadError}</Alert>
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      )}

      {!loadError && (!data || !user) && (
        <div className="settings-stack" aria-busy="true">
          <div className="settings-skeleton" />
          <div className="settings-skeleton" />
        </div>
      )}

      {data && user && (
        <div className="settings-stack">
          <SecurityCard
            user={user}
            onPasswordChanged={() => {
              reloadSessions().catch(() => undefined);
            }}
          />
          <NotificationsCard
            settings={data.notifications}
            onChange={(notifications) => setData((current) => current && { ...current, notifications })}
          />
          <SessionsCard sessions={data.sessions} onReload={reloadSessions} />
          <HiddenProvidersCard />
          <DangerZoneCard />
        </div>
      )}
    </div>
  );
}
