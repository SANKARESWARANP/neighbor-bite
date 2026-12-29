import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Card } from '../../../../shared/common-components/Card/Card';
import { Input } from '../../../../shared/common-components/Input/Input';
import { Switch } from '../../../../shared/common-components/Switch/Switch';
import { useConfig } from '../../../../shared/config/ConfigContext';
import { Icon, type IconName } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { SettingRow } from '../../../settings/components/SettingRow';
import {
  getPlatformSettings,
  savePlatformSettings,
  type PlatformSettings,
  type SettingValue,
} from '../api/adminSettings.api';
import '../../../reservations/pages/Reservations.scss';
import '../../../settings/pages/SettingsPage.scss';
import './AdminSettings.scss';

interface Field {
  key: string;
  title: string;
  description?: string;
  /** After the number, e.g. "MB" */
  unit?: string;
}

const CARDS: { title: string; icon: IconName; fields: Field[] }[] = [
  {
    title: 'Listings',
    icon: 'box',
    fields: [
      { key: 'listings.max_photos', title: 'Max photos per post' },
      { key: 'listings.max_image_mb', title: 'Max photo size', description: 'Also for report and profile photos', unit: 'MB' },
      {
        key: 'listings.min_minutes_before_deadline',
        title: 'Min time before the deadline when posting',
        description: 'Prevents posts that expire almost immediately. 0 = no minimum',
        unit: 'min',
      },
      {
        key: 'reports.auto_hide_on_illness',
        title: 'Hide a listing when someone reports illness',
        description: 'Only if the person reporting collected the food',
      },
    ],
  },
  {
    title: 'Reservations & pickup',
    icon: 'ticket',
    fields: [
      { key: 'reservations.max_active', title: 'Max active reservations per user', description: '0 = no limit' },
      {
        key: 'reservations.min_reliability',
        title: 'Restrict users with reliability below',
        description: 'Limits them to 1 active reservation, once they have 3 finished pickups. 0 = off',
        unit: '%',
      },
      { key: 'reservations.per_hour', title: 'Reservation requests per user', description: '0 = no limit', unit: '/ hour' },
      { key: 'reservations.reminder_minutes', title: 'Pickup reminder before the deadline', unit: 'min' },
      {
        key: 'reservations.verify_attempts',
        title: 'Wrong pickup codes allowed',
        description: 'Per provider, before a 5-minute pause',
      },
    ],
  },
  {
    title: 'AI features',
    icon: 'sparkles',
    fields: [
      { key: 'ai.photo_recognition', title: 'Food photo recognition' },
      { key: 'ai.descriptions', title: 'Description from the food name' },
      { key: 'ai.recommendations', title: 'AI Picks' },
      { key: 'ai.assistant', title: 'AI Assistant' },
      { key: 'ai.daily_limit', title: 'AI requests per user', unit: '/ day' },
      {
        key: 'ai.monthly_cap_usd',
        title: 'Monthly spend cap',
        description: 'Pauses all AI for the rest of the month. The cost is an estimate. 0 = no cap',
        unit: 'USD',
      },
    ],
  },
  {
    title: 'Security & rate limits',
    icon: 'lock',
    fields: [
      { key: 'security.login_attempts', title: 'Wrong passwords allowed', description: 'Before a 15-minute lock' },
      { key: 'security.api_per_15_min', title: 'API requests per IP address', unit: '/ 15 min' },
      {
        key: 'security.access_token_minutes',
        title: 'Access token lifetime',
        description: 'Renewed in the background; nobody is logged out',
        unit: 'min',
      },
      {
        key: 'security.maintenance_mode',
        title: 'Maintenance mode',
        description: 'Read-only for users, with a notice. Booked pickups still work',
      },
    ],
  },
];

// Numbers are kept as typed until they're saved.
type Draft = Record<string, string | boolean>;

const toDraft = (values: PlatformSettings['values']): Draft =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'number' ? String(value) : value]));

// /admin/settings (wireframe A09)
export default function AdminSettingsPage() {
  const { reloadConfig } = useConfig();
  const [saved, setSaved] = useState<PlatformSettings | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ variant: 'ok' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPlatformSettings()
      .then((settings) => {
        if (cancelled) return;
        setSaved(settings);
        setDraft(toDraft(settings.values));
        setLoadError(null);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getApiError(error, 'Could not load the settings.').message);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function update(key: string, value: string | boolean) {
    setDraft((current) => ({ ...current, [key]: value }));
    setMessage(null);
  }

  function problemWith(key: string): string | undefined {
    const rule = saved?.rules[key];
    const text = draft[key];
    if (!rule || !('min' in rule) || typeof text !== 'string') return undefined;
    const ok = /^\d+$/.test(text.trim()) && Number(text) >= rule.min && Number(text) <= rule.max;
    return ok ? undefined : `${rule.min} to ${rule.max}`;
  }

  const changes: Record<string, SettingValue> = {};
  for (const [key, before] of Object.entries(saved?.values ?? {})) {
    const value = typeof before === 'number' ? Number(draft[key]) : (draft[key] as boolean);
    if (value !== before || problemWith(key)) changes[key] = value;
  }
  const changeCount = Object.keys(changes).length;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (changeCount === 0 || saving) return;
    if (Object.keys(changes).some(problemWith)) {
      setMessage({ variant: 'danger', text: 'Some numbers are out of range. They are marked below.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const settings = await savePlatformSettings(changes);
      setSaved(settings);
      setDraft(toDraft(settings.values));
      setMessage({ variant: 'ok', text: `Settings saved (${changeCount} change${changeCount === 1 ? '' : 's'}).` });
      reloadConfig();
    } catch (error) {
      setMessage({ variant: 'danger', text: getApiError(error, 'Could not save the settings. Please try again.').message });
    } finally {
      setSaving(false);
    }
  }

  if (!saved) {
    return (
      <div className="res-page">
        <h1 className="as-title">Platform settings</h1>
        {loadError ? (
          <Alert variant="danger">
            <div className="res-alert-row">
              <span>{loadError}</span>
              <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          </Alert>
        ) : (
          <div className="settings-skeleton" aria-busy="true" />
        )}
      </div>
    );
  }

  return (
    <form className="res-page" onSubmit={handleSubmit} noValidate>
      <div className="res-head">
        <div>
          <h1>Platform settings</h1>
          <p>
            Changes apply right away and are recorded in the{' '}
            <Link to="/admin/audit-logs?area=system" className="settings-link">
              audit log
            </Link>
            .
            {saved.last_change &&
              ` Last changed ${new Date(saved.last_change.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${
                saved.last_change.by ? ` by ${saved.last_change.by}` : ''
              }.`}
          </p>
        </div>
        <div className="res-actions">
          {changeCount > 0 && (
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setDraft(toDraft(saved.values))}>
              Undo
            </Button>
          )}
          <Button type="submit" size="sm" isLoading={saving} disabled={changeCount === 0}>
            {changeCount > 0 ? `Save changes (${changeCount})` : 'Save changes'}
          </Button>
        </div>
      </div>

      {message && (
        <Alert variant={message.variant} className="res-gap">
          {message.text}
        </Alert>
      )}

      <div className="as-grid">
        {CARDS.map((card) => (
          <Card
            key={card.title}
            title={
              <h2 className="settings-card-title">
                <Icon name={card.icon} />
                {card.title}
              </h2>
            }
          >
            {card.fields.map((field) => {
              const value = draft[field.key];
              const rule = saved.rules[field.key];
              return (
                <SettingRow key={field.key} title={field.title} description={field.description}>
                  {typeof value === 'boolean' ? (
                    <Switch label={field.title} checked={value} disabled={saving} onChange={(e) => update(field.key, e.target.checked)} />
                  ) : (
                    <>
                      <Input
                        id={field.key}
                        className="as-number"
                        type="number"
                        inputMode="numeric"
                        aria-label={field.unit ? `${field.title} (${field.unit})` : field.title}
                        min={'min' in rule ? rule.min : undefined}
                        max={'min' in rule ? rule.max : undefined}
                        value={value}
                        disabled={saving}
                        error={problemWith(field.key)}
                        onChange={(e) => update(field.key, e.target.value)}
                      />
                      <span className="as-unit">{field.unit}</span>
                    </>
                  )}
                </SettingRow>
              );
            })}
          </Card>
        ))}
      </div>
    </form>
  );
}
