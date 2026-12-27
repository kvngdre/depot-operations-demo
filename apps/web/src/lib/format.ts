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
