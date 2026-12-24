/** A device-local wall time, validated strictly before conversion to UTC. */
export function localSchedule(value: string, now = Date.now()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error('Use YYYY-MM-DD HH:mm, for example 2027-01-05 14:30.');
  const [, y, m, d, h, minute] = match.map(Number);
  const date = new Date(y, m - 1, d, h, minute);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d || date.getHours() !== h || date.getMinutes() !== minute) {
    throw new Error('Choose a valid date and time.');
  }
  if (date.getTime() <= now) throw new Error('Choose a time in the future.');
  return date.toISOString();
}
export function localTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
