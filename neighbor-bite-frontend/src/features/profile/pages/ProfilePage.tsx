import { useEffect, useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { getApiError } from '../../../shared/utils/api/errors';
import { useAuth } from '../../auth/context/AuthContext';
import { getAddresses, getPreferences, getProfile } from '../api/profile.api';
import { AddressesTab } from '../components/AddressesTab';
import { PersonalInfoTab } from '../components/PersonalInfoTab';
import { PreferencesTab } from '../components/PreferencesTab';
import { ProfileHeader } from '../components/ProfileHeader';
import type { Address, Preferences, Profile } from '../types/profile.types';
import './ProfilePage.scss';

type TabId = 'info' | 'addresses' | 'preferences';

interface ProfileData {
  profile: Profile;
  addresses: Address[];
  preferences: Preferences;
}

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<TabId>('info');

  useEffect(() => {
    let cancelled = false;

    Promise.all([getProfile(), getAddresses(), getPreferences()])
      .then(([profile, addresses, preferences]) => {
        if (!cancelled) setData({ profile, addresses, preferences });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getApiError(error, 'Could not load your profile.').message);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Keep the sidebar and top bar (which read the auth user) in step with edits.
  function handleProfileChange(profile: Profile) {
    setData((current) => current && { ...current, profile });
    if (user) {
      updateUser({
        ...user,
        display_name: profile.display_name,
        phone: profile.phone,
        avatar_url: profile.avatar_url,
      });
    }
  }

  if (loadError) {
    return (
      <div className="profile-page">
        <Alert variant="danger">{loadError}</Alert>
        <Button variant="outline" size="sm" onClick={() => {
            setLoadError(null);
            setAttempt((n) => n + 1);
          }}>
          Try again
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="profile-page" aria-busy="true">
        <div className="profile-skeleton hero" />
        <div className="profile-skeleton body" />
      </div>
    );
  }

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'info', label: 'Personal info' },
    { id: 'addresses', label: 'Saved addresses', count: data.addresses.length },
    { id: 'preferences', label: 'Location & preferences' },
  ];

  return (
    <div className="profile-page">
      <ProfileHeader profile={data.profile} onProfileChange={handleProfileChange} />

      <div className="profile-tabs" role="tablist" aria-label="Profile sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`profile-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`profile-panel-${item.id}`}
            className={tab === item.id ? 'on' : ''}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.count !== undefined && <span className="n">{item.count}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`}>
        {tab === 'info' && <PersonalInfoTab profile={data.profile} onSaved={handleProfileChange} />}
        {tab === 'addresses' && (
          <AddressesTab
            addresses={data.addresses}
            onChange={(addresses) => setData((current) => current && { ...current, addresses })}
          />
        )}
        {tab === 'preferences' && (
          <PreferencesTab
            preferences={data.preferences}
            onSaved={(preferences) => setData((current) => current && { ...current, preferences })}
          />
        )}
      </div>
    </div>
  );
}
