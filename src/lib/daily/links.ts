/** Links that open a finished message or a route. Nothing is sent until the user presses send. */
import type { Mode, Point } from './geo';

/** "98765 43210" → "919876543210". Null when it is not a phone number. */
export function readPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(text: string, phone?: string | null): string {
  return `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`;
}

export function gmailLink({ to = '', subject = '', text }: { to?: string; subject?: string; text: string }): string {
  return `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body: text })}`;
}

const GOOGLE_MODES: Record<Mode, string> = { car: 'driving', bicycle: 'bicycling', walking: 'walking' };

export function googleRoute(from: Point, to: Point, mode: Mode): string {
  const params = new URLSearchParams({ api: '1', origin: `${from.lat},${from.lon}`, destination: `${to.lat},${to.lon}`, travelmode: GOOGLE_MODES[mode] });
  return `https://www.google.com/maps/dir/?${params}`;
}
