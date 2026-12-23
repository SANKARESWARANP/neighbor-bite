import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { deleteAddress, getAddresses, updateAddress } from '../api/profile.api';
import type { Address } from '../types/profile.types';
import { AddressFormModal } from './AddressFormModal';

const MAX_ADDRESSES = 10;

interface AddressesTabProps {
  addresses: Address[];
  onChange: (addresses: Address[]) => void;
}

export function AddressesTab({ addresses, onChange }: AddressesTabProps) {
  const [editing, setEditing] = useState<Address | null | undefined>(undefined);
  const [removing, setRemoving] = useState<Address | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    onChange(await getAddresses());
  }

  async function run(id: number, action: () => Promise<unknown>, fallback: string) {
    setBusyId(id);
    setError(null);
    try {
      await action();
      await reload();
    } catch (actionError) {
      setError(getApiError(actionError, fallback).message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    const target = removing;
    setRemoving(null);
    await run(target.address_id, () => deleteAddress(target.address_id), 'Could not remove the address.');
  }

  const canAdd = addresses.length < MAX_ADDRESSES;

  return (
    <div className="profile-stack">
      {error && <Alert variant="danger">{error}</Alert>}

      <div className="address-grid">
        {addresses.map((address) => {
          const busy = busyId === address.address_id;
          const isHome = /home/i.test(address.label ?? '');
          return (
            <div key={address.address_id} className="address-card">
              <div className="address-card-head">
                <b>
                  <Icon name={isHome ? 'home' : 'pin'} size="sm" />
                  {address.label || 'Address'}
                </b>
                {address.is_default ? (
                  <span className="profile-tag ok">Default</span>
                ) : (
                  <Button
                    variant="ghost"
                    size="xs"
                    isLoading={busy}
                    onClick={() =>
                      run(
                        address.address_id,
                        () => updateAddress(address.address_id, { is_default: true }),
                        'Could not change the default address.',
                      )
                    }
                  >
                    Set default
                  </Button>
                )}
              </div>

              <p className="address-card-line">
                {address.address_line}
                {address.city && `, ${address.city}`}
              </p>

              {address.latitude != null && address.longitude != null && (
                <span className="address-card-pin">
                  <Icon name="pin" size="sm" />
                  Location saved
                </span>
              )}

              <div className="address-card-actions">
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Icon name="edit" size="sm" />}
                  disabled={busy}
                  onClick={() => setEditing(address)}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Icon name="trash" size="sm" />}
                  disabled={busy}
                  onClick={() => setRemoving(address)}
                >
                  Remove
                </Button>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className="address-add"
          disabled={!canAdd}
          onClick={() => setEditing(null)}
        >
          <span className="address-add-icon">
            <Icon name="plus" size="lg" />
          </span>
          <b>Add address</b>
          <span>
            {canAdd
              ? 'Type it in, or use your current location'
              : `You can save up to ${MAX_ADDRESSES} addresses`}
          </span>
        </button>
      </div>

      {editing !== undefined && (
        <AddressFormModal
          key={editing?.address_id ?? 'new'}
          address={editing}
          isFirst={addresses.length === 0}
          onClose={() => setEditing(undefined)}
          onSaved={async () => {
            setEditing(undefined);
            try {
              await reload();
            } catch (reloadError) {
              setError(getApiError(reloadError, 'Saved, but could not refresh the list.').message);
            }
          }}
        />
      )}

      <Modal
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        iconVariant="danger"
        title="Remove this address?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmRemove}>
              Remove
            </Button>
          </>
        }
      >
        <p>
          <b>{removing?.label || 'This address'}</b> will be removed from your saved addresses.
          {removing?.is_default && ' Your most recent other address becomes the default.'}
        </p>
      </Modal>
    </div>
  );
}

export default AddressesTab;
