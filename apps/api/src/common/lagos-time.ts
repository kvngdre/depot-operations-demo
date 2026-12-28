const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** For messages people read: `27 Dec 2026, 18:00`. */
export const lagosTime = (value: Date) => dateTime.format(value);
