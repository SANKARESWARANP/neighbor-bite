import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { getApiError } from '../../../shared/utils/api/errors';
import { savePreferences } from '../api/profile.api';
import type { Preferences } from '../types/profile.types';

const MIN_RADIUS = 1;
const MAX_RADIUS = 25;
const DEFAULT_RADIUS = 5;

const FOOD_TYPES: { label: string; value: boolean | null }[] = [
  { label: 'All', value: null },
  { label: 'Veg only', value: true },
  { label: 'Non-veg', value: false },
];

interface PreferencesTabProps {
  preferences: Preferences;
  onSaved: (preferences: Preferences) => void;
}

export function PreferencesTab({ preferences, onSaved }: PreferencesTabProps) {
  const savedRadius = Math.min(preferences.search_radius_km ?? DEFAULT_RADIUS, MAX_RADIUS);
  const [radius, setRadius] = useState(savedRadius);
  const [foodType, setFoodType] = useState(preferences.is_vegetarian);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const isDirty =
    radius !== preferences.search_radius_km || foodType !== preferences.is_vegetarian;

  async function handleSave() {
    setSaving(true);
    setStatus(null);
    try {
      const saved = await savePreferences({ is_vegetarian: foodType, search_radius_km: radius });
      onSaved(saved);
      setStatus({ ok: true, message: 'Your preferences are saved.' });
    } catch (error) {
      setStatus({
        ok: false,
        message: getApiError(error, 'Could not save your preferences. Please try again.').message,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <div className="profile-settings">
        <div className="profile-setting">
          <div>
            <div className="profile-setting-title">Default search radius</div>
            <div className="profile-setting-sub">Used for nearby food and recommendations</div>
          </div>
          <div className="profile-setting-ctl profile-radius">
            <input
              type="range"
              min={MIN_RADIUS}
              max={MAX_RADIUS}
              step={1}
              value={radius}
              onChange={(e) => {
                setRadius(Number(e.target.value));
                setStatus(null);
              }}
              aria-label="Default search radius in kilometres"
            />
            <b>{radius} km</b>
          </div>
        </div>

        <div className="profile-setting">
          <div>
            <div className="profile-setting-title">Food type preference</div>
            <div className="profile-setting-sub">Filters what you see in Find food</div>
          </div>
          <div className="profile-setting-ctl">
            <div className="profile-seg" role="radiogroup" aria-label="Food type preference">
              {FOOD_TYPES.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={foodType === option.value}
                  className={foodType === option.value ? 'on' : ''}
                  onClick={() => {
                    setFoodType(option.value);
                    setStatus(null);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {status && (
        <Alert variant={status.ok ? 'ok' : 'danger'} className="profile-settings-alert">
          {status.message}
        </Alert>
      )}

      <div className="profile-actions">
        <Button onClick={handleSave} isLoading={saving} disabled={!isDirty}>
          Save preferences
        </Button>
      </div>
    </Card>
  );
}

export default PreferencesTab;
