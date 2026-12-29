import { useRef, useState, type ChangeEvent } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { useConfig } from '../../../shared/config/ConfigContext';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { uploadAvatar } from '../api/profile.api';
import type { Profile } from '../types/profile.types';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface ProfileHeaderProps {
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
}

function memberSince(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

// Cover band, photo, name, verification tags and the "Change photo" button.
export function ProfileHeader({ profile, onProfileChange }: ProfileHeaderProps) {
  const maxMb = useConfig().config.max_image_mb;
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so picking the same file again still fires onChange
    if (!file) return;

    if (!PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setError(`The photo must be ${maxMb} MB or smaller.`);
      return;
    }

    setError(null);
    setUploading(true);
    try {
      onProfileChange(await uploadAvatar(file));
    } catch (uploadError) {
      setError(getApiError(uploadError, 'Could not upload the photo. Please try again.').message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="profile-hero">
      <div className="profile-cover" />

      <div className="profile-hero-body">
        <div className="profile-hero-row">
          <div className="profile-identity">
            <Avatar name={profile.display_name} src={profile.avatar_url} size="xl" />
            <div className="profile-identity-text">
              <h1>{profile.full_name || profile.display_name}</h1>
              <div className="profile-meta">
                <span>Member since {memberSince(profile.created_at)}</span>
              </div>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            icon={<Icon name="camera" size="sm" />}
            isLoading={uploading}
            onClick={() => fileInput.current?.click()}
          >
            Change photo
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            hidden
            onChange={handleFile}
          />
        </div>

        {error && (
          <Alert variant="danger" className="profile-hero-alert">
            {error}
          </Alert>
        )}
      </div>
    </div>
  );
}

export default ProfileHeader;
