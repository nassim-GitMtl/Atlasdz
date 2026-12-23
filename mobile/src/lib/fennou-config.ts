import { useEffect, useState } from 'react';

import { SHOP_URL } from './config';
import { parseFennouConfig, type FennouConfig } from './fennou';

/**
 * The switch lives on the website (public/fennou/config.json), so Fennou and the seasons can be
 * turned on or off without a new app version. Until it answers, or if it never does, the
 * standard Fennou shows and no season.
 */
let current: FennouConfig = parseFennouConfig({});
let started = false;
const listeners = new Set<(config: FennouConfig) => void>();

function load() {
  if (started) return;
  started = true;
  fetch(`${SHOP_URL}/fennou/config.json`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('config'))))
    .then((raw: unknown) => {
      current = parseFennouConfig(raw);
      for (const listener of listeners) listener(current);
    })
    .catch(() => {
      started = false; // Try again on the next screen that shows Fennou.
    });
}

export function useFennouConfig(): FennouConfig {
  const [config, setConfig] = useState(current);
  useEffect(() => {
    listeners.add(setConfig);
    load();
    return () => {
      listeners.delete(setConfig);
    };
  }, []);
  return config;
}

let cheered = false;
/** Fennou's « added to cart » cheer plays once per app session: true the first time only. */
export function firstAddCheer(): boolean {
  if (cheered) return false;
  cheered = true;
  return true;
}
