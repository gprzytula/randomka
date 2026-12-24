// The browser runs only our own files and talks only to these addresses: add a new outside address here.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://upload.wikimedia.org",
  "connect-src 'self' https://api.github.com https://nominatim.openstreetmap.org https://api.open-meteo.com https://tiles.openfreemap.org",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
