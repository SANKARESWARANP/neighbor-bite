import { useEffect, useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { getHiddenProviders, unhideProvider } from '../../reports/api/reports.api';
import type { HiddenProvider } from '../../reports/types/reports.types';

// Providers hidden from Find food and the map (chosen when reporting their food).
export function HiddenProvidersCard() {
  const [items, setItems] = useState<HiddenProvider[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let live = true;
    getHiddenProviders()
      .then((answer) => live && setItems(answer))
      .catch((error) => live && setStatus({ ok: false, message: getApiError(error, 'Could not load hidden providers.').message }));
    return () => {
      live = false;
    };
  }, []);

  async function show(provider: HiddenProvider) {
    setBusy(provider.user_id);
    setStatus(null);
    try {
      await unhideProvider(provider.user_id);
      setItems((current) => current?.filter((p) => p.user_id !== provider.user_id) ?? null);
      setStatus({ ok: true, message: `${provider.display_name}'s food will show in Find food again.` });
    } catch (error) {
      setStatus({ ok: false, message: getApiError(error, 'Could not update this.').message });
    } finally {
      setBusy(null);
    }
  }

  // Nothing to manage: keep the page short.
  if (items && items.length === 0 && !status) return null;

  return (
    <Card
      noPadding
      title={
        <h2 className="settings-card-title">
          <Icon name="eye-off" />
          Hidden providers
        </h2>
      }
    >
      <ul className="session-list">
        {(items ?? []).map((provider) => (
          <li key={provider.user_id} className="session-item">
            <Avatar name={provider.display_name} src={provider.avatar_url} size="sm" />
            <div className="session-text">
              <div className="session-title">{provider.display_name}</div>
              <div className="session-sub">Hidden since {new Date(provider.hidden_at).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })}</div>
            </div>
            <Button variant="ghost" size="xs" disabled={busy !== null} isLoading={busy === provider.user_id} onClick={() => show(provider)}>
              Show again
            </Button>
          </li>
        ))}
      </ul>
      <p className="settings-note session-note">Their food doesn't appear in Find food or on the map for you.</p>
      {status && (
        <Alert variant={status.ok ? 'ok' : 'danger'} className="session-alert">
          {status.message}
        </Alert>
      )}
    </Card>
  );
}

export default HiddenProvidersCard;
