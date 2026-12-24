import type { Photo } from '../components/PhotoPicker';

/** Frees a new photo's preview URL; saved photos have nothing to free. */
export function releasePhoto(photo: Photo) {
  if (photo.file) URL.revokeObjectURL(photo.url);
}
