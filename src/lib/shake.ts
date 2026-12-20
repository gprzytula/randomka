/** Shake detection via DeviceMotion. */
type MotionCtor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export const shakeSupported = () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window;

/** Must be called from a user gesture (iOS shows a permission prompt). */
export async function requestShakePermission(): Promise<boolean> {
  if (!shakeSupported()) return false;
  const req = (window.DeviceMotionEvent as MotionCtor).requestPermission;
  if (typeof req !== 'function') return true;
  try {
    return (await req.call(window.DeviceMotionEvent)) === 'granted';
  } catch {
    return false;
  }
}

/** Starts listening; returns a stop function. */
export function onShake(cb: () => void, threshold = 22, cooldownMs = 1500): () => void {
  let last = 0;
  let lastMag = 0;
  const handler = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    const mag = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
    const jerk = Math.abs(mag - lastMag);
    lastMag = mag;
    const now = Date.now();
    if (jerk > threshold * 0.6 && mag > threshold && now - last > cooldownMs) {
      last = now;
      cb();
    }
  };
  window.addEventListener('devicemotion', handler);
  return () => window.removeEventListener('devicemotion', handler);
}
