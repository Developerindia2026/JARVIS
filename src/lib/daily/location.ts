/** Browser side: the position of the user, only for messages that need it. */
import type { Point } from './geo';
import { readLocationNeed } from './locationIntent';

export async function locationFor(message: string): Promise<Point | undefined> {
  const need = readLocationNeed(message);
  if (!need || !('geolocation' in navigator)) return undefined;
  if (need === 'known') {
    const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
    if (permission?.state !== 'granted') return undefined;
  }
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: Number(coords.latitude.toFixed(5)), lon: Number(coords.longitude.toFixed(5)) }),
      () => resolve(undefined),
      { enableHighAccuracy: need === 'ask', timeout: 8_000, maximumAge: 60_000 }
    )
  );
}
