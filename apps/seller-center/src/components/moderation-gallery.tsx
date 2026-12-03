'use client';

import { useState } from 'react';
import Image from 'next/image';
import { lang, type Locale } from '@/lib/i18n';

export function ModerationGallery({
  photos,
  title,
  locale,
}: {
  photos: string[];
  title: string;
  locale: Locale;
}) {
  const [selected, setSelected] = useState(0);
  const photo = photos[selected];
  if (!photo)
    return (
      <p className="notice">
        {lang(locale, 'Aucune photo à examiner', 'لا توجد صور للمراجعة', 'No photos to inspect')}
      </p>
    );
  return (
    <section
      className="moderation-gallery"
      aria-label={lang(locale, 'Photos du produit', 'صور المنتج', 'Product photos')}
    >
      <a
        href={photo}
        target="_blank"
        rel="noopener noreferrer"
        className="moderation-gallery__main"
      >
        <Image src={photo} alt={title} width={720} height={560} />
        <span>
          {lang(
            locale,
            'Ouvrir la photo en grand',
            'فتح الصورة بالحجم الكامل',
            'Open full-size photo',
          )}
        </span>
      </a>
      {photos.length > 1 && (
        <div className="moderation-gallery__thumbs">
          {photos.map((url, index) => (
            <button
              key={url}
              type="button"
              aria-pressed={selected === index}
              aria-label={lang(
                locale,
                `Photo ${index + 1}`,
                `الصورة ${index + 1}`,
                `Photo ${index + 1}`,
              )}
              onClick={() => setSelected(index)}
            >
              <Image src={url} alt="" width={80} height={80} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
