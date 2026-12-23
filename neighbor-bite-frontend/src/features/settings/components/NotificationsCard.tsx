import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Card } from '../../../shared/common-components/Card/Card';
import { Switch } from '../../../shared/common-components/Switch/Switch';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { saveNotificationSettings } from '../api/settings.api';
import type { NotificationSettings } from '../types/settings.types';
import { SettingRow } from './SettingRow';

type Key = keyof NotificationSettings;

const CHANNELS: { key: Key; title: string; description: string }[] = [
  { key: 'email_enabled', title: 'Email', description: 'Updates sent to your email address' },
];

const TOPICS: { key: Key; title: string; description: string }[] = [
  {
    key: 'reservation_updates',
    title: 'Reservation updates',
    description: 'New, cancelled and completed reservations, and cancelled food posts',
  },
  {
    key: 'pickup_reminders',
    title: 'Pickup reminders',
    description: 'When a pickup deadline is coming up',
  },
];

interface NotificationsCardProps {
  settings: NotificationSettings;
  onChange: (settings: NotificationSettings) => void;
}

export function NotificationsCard({ settings, onChange }: NotificationsCardProps) {
  const [savingKey, setSavingKey] = useState<Key | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: Key, value: boolean) {
    const previous = settings;
    const next = { ...settings, [key]: value };
    onChange(next);
    setSavingKey(key);
    setError(null);
    try {
      onChange(await saveNotificationSettings(next));
    } catch (saveError) {
      onChange(previous);
      setError(getApiError(saveError, 'Could not save that change. Please try again.').message);
    } finally {
      setSavingKey(null);
    }
  }

  const renderSwitch = (key: Key, title: string) => (
    <Switch
      label={title}
      checked={settings[key]}
      disabled={savingKey !== null}
      onChange={(e) => toggle(key, e.target.checked)}
    />
  );

  return (
    <Card
      title={
        <h2 className="settings-card-title">
          <Icon name="bell" />
          Notifications
        </h2>
      }
    >
      <h3 className="settings-subhead">How we reach you</h3>
      <SettingRow title="In-app" description="Notifications inside NeighborBite">
        <span className="settings-tag">
          <Icon name="lock" size="sm" />
          Always on
        </span>
      </SettingRow>
      {CHANNELS.map((item) => (
        <SettingRow key={item.key} title={item.title} description={item.description}>
          {renderSwitch(item.key, item.title)}
        </SettingRow>
      ))}

      <h3 className="settings-subhead">What we tell you about</h3>
      {TOPICS.map((item) => (
        <SettingRow key={item.key} title={item.title} description={item.description}>
          {renderSwitch(item.key, item.title)}
        </SettingRow>
      ))}
      <SettingRow title="Account & security" description="Password changes and sign-in alerts">
        <span className="settings-tag">
          <Icon name="lock" size="sm" />
          Always on
        </span>
      </SettingRow>

      <p className="settings-note">In-app notifications and security emails can't be turned off.</p>
      {error && (
        <Alert variant="danger" className="settings-card-alert">
          {error}
        </Alert>
      )}
    </Card>
  );
}

export default NotificationsCard;
