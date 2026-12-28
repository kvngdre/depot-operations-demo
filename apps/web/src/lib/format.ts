const TIME_ZONE = 'Africa/Lagos';

const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export const formatDateTime = (value: string) => dateTime.format(new Date(value));

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});
export const formatTime = (value: string) => time.format(new Date(value));

const longDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
export const formatDay = (value: string) => longDay.format(new Date(value));

const shortDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
/** The value of a date box, such as `2026-12-27`, as `Sun 27 Dec 2026`. */
export function dateInWords(day: string): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T00:00:00Z` : NaN);
  return Number.isNaN(date.getTime()) ? '' : shortDay.format(date).replace(',', '');
}

export const formatLitres = (value: number) => `${value.toLocaleString('en-GB')} litres`;

/** The calendar day in Lagos as `2026-03-10`, moved by whole days. */
export function lagosDay(value: string | number, plusDays = 0): string {
  return new Date(new Date(value).getTime() + 3_600_000 + plusDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** `order.payment_confirmed` becomes `Order payment confirmed`. */
export function humanise(code: string): string {
  const words = code
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[._]/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Start of a Lagos calendar day, moved by whole days. Lagos is UTC+1 all year. */
export function lagosDayStart(day: string, plusDays = 0): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const start = Date.parse(`${day}T00:00:00+01:00`);
  if (Number.isNaN(start)) return undefined;
  return new Date(start + plusDays * 86_400_000).toISOString();
}

/** Always with a sign, so a shortage never depends on colour. Uses a real minus, not a hyphen. */
export function formatSigned(value: number): string {
  const sign = value < 0 ? '−' : value > 0 ? '+' : '';
  return `${sign}${Math.abs(value).toLocaleString('en-GB')}`;
}
