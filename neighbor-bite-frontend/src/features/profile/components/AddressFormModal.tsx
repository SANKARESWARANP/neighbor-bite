import { useState, type FormEvent } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { Input } from '../../../shared/common-components/Input/Input';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { addAddress, updateAddress } from '../api/profile.api';
import type { Address, AddressInput } from '../types/profile.types';

const MAX_LABEL = 100;
const MAX_LINE = 500;
const MAX_CITY = 100;

interface Coords {
  latitude: number;
  longitude: number;
}

function coordsOf(address: Address | null): Coords | null {
  if (address?.latitude == null || address.longitude == null) return null;
  return { latitude: Number(address.latitude), longitude: Number(address.longitude) };
}

interface FieldErrors {
  label?: string;
  address_line?: string;
  city?: string;
}

interface AddressFormModalProps {
  address: Address | null;
  /** First address is always the default, so the checkbox is hidden. */
  isFirst: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function AddressFormModal({ address, isFirst, onClose, onSaved }: AddressFormModalProps) {
  const [label, setLabel] = useState(address?.label ?? '');
  const [line, setLine] = useState(address?.address_line ?? '');
  const [city, setCity] = useState(address?.city ?? '');
  const [coords, setCoords] = useState<Coords | null>(() => coordsOf(address));
  const [makeDefault, setMakeDefault] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function locateMe() {
    if (!navigator.geolocation) {
      setLocationError("Your browser can't share your location.");
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocating(false);
      },
      (error) => {
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? 'Location access was blocked. Allow it in your browser to use this.'
            : "Couldn't get your location. Please try again.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function validate(): boolean {
    const found: FieldErrors = {};
    if (!line.trim()) found.address_line = 'Address is required';
    else if (line.trim().length > MAX_LINE) found.address_line = `At most ${MAX_LINE} characters`;
    if (label.trim().length > MAX_LABEL) found.label = `At most ${MAX_LABEL} characters`;
    if (city.trim().length > MAX_CITY) found.city = `At most ${MAX_CITY} characters`;
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;

    const input: AddressInput = {
      label: label.trim() || null,
      address_line: line.trim(),
      city: city.trim() || null,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      ...(makeDefault ? { is_default: true } : {}),
    };

    setSaving(true);
    try {
      if (address) await updateAddress(address.address_id, input);
      else await addAddress(input);
      onSaved();
    } catch (error) {
      setFormError(getApiError(error, 'Could not save the address. Please try again.').message);
      setSaving(false);
    }
  }

  const showDefaultOption = !isFirst && !address?.is_default;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={address ? 'Edit address' : 'Add address'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="address-form" isLoading={saving}>
            {address ? 'Save address' : 'Add address'}
          </Button>
        </>
      }
    >
      <form id="address-form" className="profile-form" onSubmit={handleSubmit} noValidate>
        <Input
          label="Label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          error={errors.label}
          placeholder="e.g. Home, Office"
          maxLength={MAX_LABEL}
        />
        <Textarea
          label="Address"
          required
          value={line}
          onChange={(e) => setLine(e.target.value)}
          error={errors.address_line}
          placeholder="Door no., street, area"
          maxLength={MAX_LINE}
          autoComplete="street-address"
        />
        <Input
          label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          error={errors.city}
          maxLength={MAX_CITY}
          autoComplete="address-level2"
        />

        <div className="address-location">
          {coords ? (
            <>
              <span className="profile-tag ok">
                <Icon name="pin" size="sm" />
                Location set
              </span>
              <Button variant="ghost" size="xs" onClick={() => setCoords(null)}>
                Remove
              </Button>
            </>
          ) : (
            <Button
              variant="soft"
              size="sm"
              icon={<Icon name="pin" size="sm" />}
              isLoading={locating}
              onClick={locateMe}
            >
              Use my current location
            </Button>
          )}
          <span className="address-location-note">Used to find food near you. Never shown to others.</span>
        </div>
        {locationError && <Alert variant="warn">{locationError}</Alert>}

        {showDefaultOption && (
          <Checkbox
            label="Make this my default address"
            checked={makeDefault}
            onChange={(e) => setMakeDefault(e.target.checked)}
          />
        )}

        {formError && <Alert variant="danger">{formError}</Alert>}
      </form>
    </Modal>
  );
}

export default AddressFormModal;
