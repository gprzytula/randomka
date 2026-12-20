import type * as MapLibre from 'maplibre-gl';
// `?worker&url` makes Vite bundle the worker (with its shared chunk) as a standalone file
// and gives us its base-aware URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export type ML = typeof MapLibre;

let p: Promise<ML> | null = null;
export function loadMaplibre(): Promise<ML> {
  return (p ??= import('maplibre-gl').then((m) => {
    m.setWorkerUrl(workerUrl);
    return m;
  }));
}

export const STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty';
export const STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
export const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');
export const currentStyle = () => (darkQuery().matches ? STYLE_DARK : STYLE_LIGHT);
