import { useState, type FormEvent } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Input } from '../../../shared/common-components/Input/Input';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { updateProfile } from '../api/profile.api';
import type { Profile, ProfileUpdate } from '../types/profile.types';

const MAX_NAME = 150;
const MAX_ABOUT = 500;
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{6,19}$/;

interface FormValues {
  full_name: string;
  display_name: string;
  phone: string;
  about: string;
}

type FieldErrors = Partial<Record<keyof FormValues, string>>;

function valuesFrom(profile: Profile): FormValues {
  return {
    full_name: profile.full_name ?? '',
    display_name: profile.display_name,
    phone: profile.phone ?? '',
    about: profile.about ?? '',
  };
}

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const displayName = values.display_name.trim();
  const phone = values.phone.trim();

  if (!displayName) errors.display_name = 'Display name is required';
  else if (displayName.length > MAX_NAME) errors.display_name = `At most ${MAX_NAME} characters`;

  if (values.full_name.trim().length > MAX_NAME) errors.full_name = `At most ${MAX_NAME} characters`;

  if (phone && !PHONE_REGEX.test(phone)) errors.phone = 'Enter a valid mobile number, e.g. +91 98765 43210';

  if (values.about.trim().length > MAX_ABOUT) errors.about = `At most ${MAX_ABOUT} characters`;

  return errors;
}

// Only the fields that changed, with blank optional fields sent as null.
function changesBetween(profile: Profile, values: FormValues): ProfileUpdate {
  const original = valuesFrom(profile);
  const changes: ProfileUpdate = {};

  if (values.display_name.trim() !== original.display_name) {
    changes.display_name = values.display_name.trim();
  }
  for (const field of ['full_name', 'phone', 'about'] as const) {
    const value = values[field].trim();
    if (value !== original[field]) changes[field] = value || null;
  }
  return changes;
}

interface PersonalInfoTabProps {
  profile: Profile;
  onSaved: (profile: Profile) => void;
}

export function PersonalInfoTab({ profile, onSaved }: PersonalInfoTabProps) {
  const [values, setValues] = useState(() => valuesFrom(profile));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const changes = changesBetween(profile, values);
  const isDirty = Object.keys(changes).length > 0;

  function setField(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setStatus(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0 || !isDirty) return;

    setSaving(true);
    try {
      const updated = await updateProfile(changes);
      onSaved(updated);
      setValues(valuesFrom(updated));
      setStatus({ ok: true, message: 'Your changes are saved.' });
    } catch (error) {
      const { status: httpStatus, message } = getApiError(error, 'Could not save your changes. Please try again.');
      if (httpStatus === 409) {
        setErrors({ phone: message });
      } else {
        setStatus({ ok: false, message });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form className="profile-form" onSubmit={handleSubmit} noValidate>
        <div className="profile-grid-2">
          <Input
            label="Full name"
            value={values.full_name}
            onChange={(e) => setField('full_name', e.target.value)}
            error={errors.full_name}
            maxLength={MAX_NAME}
            autoComplete="name"
          />
          <Input
            label="Display name"
            required
            value={values.display_name}
            onChange={(e) => setField('display_name', e.target.value)}
            error={errors.display_name}
            hint="Shown to other users"
            maxLength={MAX_NAME}
            autoComplete="nickname"
          />
          <Input
            label="Email"
            value={profile.email}
            disabled
            prefixIcon={<Icon name="mail" />}
            hint="Your email can't be changed here yet"
          />
          <Input
            label="Mobile"
            type="tel"
            value={values.phone}
            onChange={(e) => setField('phone', e.target.value)}
            error={errors.phone}
            placeholder="+91 98765 43210"
            prefixIcon={<Icon name="phone" />}
            autoComplete="tel"
          />
        </div>

        <Textarea
          label="About (optional)"
          value={values.about}
          onChange={(e) => setField('about', e.target.value)}
          error={errors.about}
          hint={`${values.about.trim().length}/${MAX_ABOUT}`}
          maxLength={MAX_ABOUT}
          placeholder="e.g. Home cook. Usually share dinner leftovers on weekdays."
        />

        {status && <Alert variant={status.ok ? 'ok' : 'danger'}>{status.message}</Alert>}

        <div className="profile-actions">
          <Button type="submit" isLoading={saving} disabled={!isDirty}>
            Save changes
          </Button>
          {isDirty && !saving && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setValues(valuesFrom(profile));
                setErrors({});
                setStatus(null);
              }}
            >
              Discard
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

export default PersonalInfoTab;
