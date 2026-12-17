'use client';

import { useRef, useState } from 'react';
import { ProductPhoto } from './product-photo';

/**
 * Cover photo plus the seller's extra photos; thumbnails switch the large photo.
 * Clicking the large photo opens it full screen (arrows, Escape closes; approved 2026-12-17).
 */
export function ProductGallery({
  photos,
  alt,
  label,
  zoomLabel,
  closeLabel,
  previousLabel,
  nextLabel,
}: {
  readonly photos: readonly string[];
  readonly alt: string;
  /** Accessible name of the thumbnails group, e.g. "Photos du produit". */
  readonly label: string;
  readonly zoomLabel: string;
  readonly closeLabel: string;
  readonly previousLabel: string;
  readonly nextLabel: string;
}) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const count = Math.max(1, photos.length);
  const current = photos[index] ?? photos[0] ?? '/assets/product-placeholder.svg';
  const step = (delta: number) => setIndex((value) => (value + delta + count) % count);
  const photoAlt = photos.length > 1 ? `${alt} (${index + 1}/${photos.length})` : alt;
  return (
    <div className="product-gallery">
      <button
        type="button"
        className="product-detail__image product-gallery__zoom"
        aria-label={zoomLabel}
        onClick={() => dialog.current?.showModal()}
      >
        <ProductPhoto
          key={current}
          src={current}
          alt={photoAlt}
          width={850}
          height={700}
          priority={index === 0}
          sizes="(max-width: 760px) 100vw, 45vw"
        />
      </button>
      {photos.length > 1 && (
        <div className="product-gallery__thumbs" role="group" aria-label={label}>
          {photos.map((photo, position) => (
            <button
              key={photo}
              type="button"
              aria-pressed={position === index}
              aria-label={`${label} ${position + 1}/${photos.length}`}
              onClick={() => setIndex(position)}
            >
              <ProductPhoto src={photo} alt="" width={72} height={72} sizes="72px" />
            </button>
          ))}
        </div>
      )}
      <dialog
        ref={dialog}
        className="photo-viewer"
        aria-label={alt}
        onClick={(event) => {
          // A click on the dark backdrop (the dialog itself) closes it.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onKeyDown={(event) => {
          if (photos.length < 2) return;
          const rtl = document.documentElement.dir === 'rtl';
          if (event.key === 'ArrowRight') step(rtl ? -1 : 1);
          if (event.key === 'ArrowLeft') step(rtl ? 1 : -1);
        }}
      >
        <button
          type="button"
          className="photo-viewer__close"
          aria-label={closeLabel}
          onClick={() => dialog.current?.close()}
        >
          ✕
        </button>
        <ProductPhoto
          key={`big-${current}`}
          src={current}
          alt={photoAlt}
          width={1400}
          height={1400}
          sizes="100vw"
        />
        {photos.length > 1 && (
          <div className="photo-viewer__nav">
            <button type="button" aria-label={previousLabel} onClick={() => step(-1)}>
              <span className="flip-rtl" aria-hidden="true">
                ‹
              </span>
            </button>
            <span aria-live="polite">
              {index + 1} / {photos.length}
            </span>
            <button type="button" aria-label={nextLabel} onClick={() => step(1)}>
              <span className="flip-rtl" aria-hidden="true">
                ›
              </span>
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
