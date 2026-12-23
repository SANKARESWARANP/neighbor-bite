import { useState } from 'react';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Icon } from '../../../shared/icons/Icon';
import { DeactivateAccountModal } from './DeactivateAccountModal';
import { DeleteAccountModal } from './DeleteAccountModal';
import { SettingRow } from './SettingRow';

export function DangerZoneCard() {
  const [open, setOpen] = useState<'deactivate' | 'delete' | null>(null);

  return (
    <Card
      variant="danger"
      title={
        <h2 className="settings-card-title danger">
          <Icon name="alert" />
          Danger zone
        </h2>
      }
    >
      <SettingRow
        title="Deactivate account"
        description="Hides your profile and posts. You can reactivate by logging in."
      >
        <Button variant="outline" size="sm" onClick={() => setOpen('deactivate')}>
          Deactivate
        </Button>
      </SettingRow>

      <SettingRow
        title="Delete account"
        description="Your personal data is deleted. Anonymised donation records are kept for reporting."
      >
        <Button variant="danger-outline" size="sm" onClick={() => setOpen('delete')}>
          Delete account
        </Button>
      </SettingRow>

      {open === 'deactivate' && <DeactivateAccountModal onClose={() => setOpen(null)} />}
      {open === 'delete' && <DeleteAccountModal onClose={() => setOpen(null)} />}
    </Card>
  );
}

export default DangerZoneCard;
