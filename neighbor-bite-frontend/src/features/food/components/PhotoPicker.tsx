import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../../../shared/icons/Icon';

// Same limits as the server (middleware/upload.ts).
export const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface Photo {
  id: string;
  file: File;
  /** Object URL for the preview; revoked when the photo is removed. */
  url: string;
}

interface PhotoPickerProps {
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
  error?: string;
}

// Up to 5 photos; the first one is the cover. Click a photo to make it the cover.
export function PhotoPicker({ photos, onChange, error }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Free the preview URLs when the page closes.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  });
  useEffect(() => () => latest.current.forEach((photo) => URL.revokeObjectURL(photo.url)), []);

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = ''; // so the same file can be picked again
    if (files.length === 0) return;

    const skipped: string[] = [];
    const room = MAX_PHOTOS - photos.length;
    const added: Photo[] = [];

    for (const file of files) {
      if (!PHOTO_TYPES.includes(file.type)) skipped.push(`${file.name} isn't a JPG, PNG or WebP image`);
      else if (file.size > MAX_PHOTO_BYTES) skipped.push(`${file.name} is larger than 5 MB`);
      else if (added.length >= room) skipped.push(`only ${MAX_PHOTOS} photos are allowed`);
      else added.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
    }

    setProblem(skipped.length > 0 ? `Some photos were skipped: ${[...new Set(skipped)].join('; ')}.` : null);
    if (added.length > 0) onChange([...photos, ...added]);
  }

  function remove(id: string) {
    const photo = photos.find((p) => p.id === id);
    if (photo) URL.revokeObjectURL(photo.url);
    onChange(photos.filter((p) => p.id !== id));
    setProblem(null);
  }

  function makeCover(id: string) {
    const photo = photos.find((p) => p.id === id);
    if (!photo) return;
    onChange([photo, ...photos.filter((p) => p.id !== id)]);
  }

  return (
    <div className="photo-picker">
      <div className="photo-grid">
        {photos.map((photo, index) => (
          <div key={photo.id} className={`photo-thumb ${index === 0 ? 'cover' : ''}`}>
            <button
              type="button"
              className="photo-thumb-img"
              onClick={() => makeCover(photo.id)}
              title={index === 0 ? 'Cover photo' : 'Make this the cover photo'}
              aria-label={index === 0 ? `Photo ${index + 1}, cover` : `Photo ${index + 1}, make cover`}
            >
              <img src={photo.url} alt="" />
            </button>
            {index === 0 && <span className="photo-cover-tag">Cover</span>}
            <button
              type="button"
              className="photo-remove"
              onClick={() => remove(photo.id)}
              aria-label={`Remove photo ${index + 1}`}
            >
              <Icon name="x" size="sm" />
            </button>
          </div>
        ))}

        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            className={`photo-add ${error ? 'is-error' : ''}`}
            onClick={() => input.current?.click()}
          >
            <Icon name="camera" />
            <span>{photos.length === 0 ? 'Add photos' : 'Add photo'}</span>
          </button>
        )}
      </div>

      <input
        ref={input}
        type="file"
        accept={PHOTO_TYPES.join(',')}
        multiple
        hidden
        onChange={addFiles}
      />

      {photos.length > 1 && <p className="post-hint">Tap a photo to make it the cover.</p>}
      {problem && <p className="post-hint warn">{problem}</p>}
      {error && <p className="post-error">{error}</p>}
    </div>
  );
}

export default PhotoPicker;
