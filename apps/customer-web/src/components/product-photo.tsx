'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

// Seller photos stored by the API: /media/<uuid>.webp (max 1600 px) plus 320, 640 and 1080 px
// variants (320 and 1080 px are made on first request).
const SELLER_PHOTO =
  /^\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/;

type ProductPhotoProps = {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly sizes?: string;
  readonly priority?: boolean;
};

/**
 * Product image. Seller photos are served as stored (the API makes both sizes at upload)
 * instead of through the Next image optimizer: its cache keeps serving an image after the file
 * is deleted, which would defeat photo removal and staff takedowns. Bundled assets still use
 * next/image.
 */
export function ProductPhoto({
  src,
  alt,
  width,
  height,
  sizes,
  priority = false,
}: ProductPhotoProps) {
  const id = SELLER_PHOTO.exec(src)?.[1];
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  // A photo that failed before hydration has no error event left to catch: check once.
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && image.naturalWidth === 0) setFailed(true);
  }, []);
  if (failed) {
    // Missing or broken photo (approved 2026-12-17): soft tile with the product's first letter.
    return (
      <span
        className="photo-fallback"
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {alt.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  if (id === undefined) {
    return (
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        priority={priority}
        onError={() => setFailed(true)}
        {...(sizes === undefined ? {} : { sizes })}
      />
    );
  }
  return (
    <img
      ref={ref}
      onError={() => setFailed(true)}
      src={src}
      srcSet={`/media/${id}-320.webp 320w, /media/${id}-640.webp 640w, /media/${id}-1080.webp 1080w, ${src} 1600w`}
      sizes={sizes ?? `${width}px`}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
    />
  );
}
