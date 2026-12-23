/**
 * Room above the loading Fennou so he sits in the middle of the phone screen (owner,
 * 2026-12-23: « always in the middle of the page »). `top` is where the loader's box starts on
 * the screen; when that is already past the middle, he stays where he is.
 */
export function loaderLift(screenHeight: number, top: number, size: number): number {
  return Math.max(0, Math.round(screenHeight / 2 - top - size / 2));
}
