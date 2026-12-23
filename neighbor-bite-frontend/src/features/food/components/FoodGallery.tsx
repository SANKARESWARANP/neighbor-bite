import { useState } from 'react';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import type { FoodDetails } from '../types/food.types';

interface FoodGalleryProps {
  images: FoodDetails['images'];
  title: string;
}

export function FoodGallery({ images, title }: FoodGalleryProps) {
  const [index, setIndex] = useState(0);
  const current = images[Math.min(index, images.length - 1)];

  if (!current) {
    return (
      <div className="details-photo details-photo-empty">
        <Icon name="image" size="lg" />
        <span>No photo</span>
      </div>
    );
  }

  return (
    <div className="details-gallery">
      <div className="details-photo">
        <img src={fileUrl(current.image_url)} alt={`${title}, photo ${index + 1}`} />
        {images.length > 1 && (
          <span className="details-photo-count">
            {index + 1} / {images.length}
          </span>
        )}
      </div>
      {images.length > 1 && (
        <div className="details-thumbs" role="tablist" aria-label="Photos">
          {images.map((image, i) => (
            <button
              key={image.food_image_id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Photo ${i + 1}`}
              className={i === index ? 'on' : ''}
              onClick={() => setIndex(i)}
            >
              <img src={fileUrl(image.image_url)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
