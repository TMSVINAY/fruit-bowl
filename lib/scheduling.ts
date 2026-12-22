/**
 * Central subscription scheduling service.
 *
 * Business dates are stored as PostgreSQL `date` values, which Prisma exposes as
 * Date objects at UTC midnight. All helpers here work in UTC on those date-only
 * values, so results never drift with the server's local timezone.
 *
 * RULE: Sunday (getUTCDay() === 0) is never a delivery day. This module is used
 * by order generation, subscription activation, skip/pause/resume, renewals and
 * tests. The frontend only mirrors these rules for convenience.
 */

export const IST_OFFSET_MINUTES = 330;
const DAY_MS = 24 * 60 * 60 * 1000;

export function toDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Parse YYYY-MM-DD into a UTC-midnight business date. Throws on invalid input. */
export function parseDateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date. Use YYYY-MM-DD.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || formatDateOnly(date) !== value) {
    throw new Error('Invalid calendar date.');
  }
  return date;
}

export function formatDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The current business date in India Standard Time (Asia/Kolkata, UTC+5:30). */
export function todayInIST(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}

/** Current IST clock time as { hours, minutes }. */
export function istTimeParts(now: Date = new Date()): { hours: number; minutes: number } {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
  return { hours: ist.getUTCHours(), minutes: ist.getUTCMinutes() };
}

export function addDays(date: Date, days: number): Date {
  return new Date(toDateOnly(date).getTime() + days * DAY_MS);
}

export function dayOfWeek(date: Date): number {
  return toDateOnly(date).getUTCDay(); // 0 = Sunday ... 6 = Saturday
}

export function isSunday(date: Date): boolean {
  return dayOfWeek(date) === 0;
}

/** Monday through Saturday are delivery days. */
export function isDeliveryDay(date: Date): boolean {
  return !isSunday(date);
}

/**
 * First delivery day on or after `from` (or strictly after when includeFrom is false).
 * Sundays are skipped.
 */
export function nextDeliveryDate(from: Date, includeFrom = true): Date {
  let cursor = includeFrom ? toDateOnly(from) : addDays(from, 1);
  while (isSunday(cursor)) cursor = addDays(cursor, 1);
  return cursor;
}

/** N actual delivery dates starting at the first eligible day on/after `start`. */
export function generateDeliveryDates(start: Date, count: number): Date[] {
  if (!Number.isInteger(count) || count < 1) throw new Error('Delivery day count must be a positive integer.');
  const dates: Date[] = [];
  let cursor = nextDeliveryDate(start, true);
  while (dates.length < count) {
    if (isDeliveryDay(cursor)) dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

/** N eligible delivery dates strictly after `lastDate`. Used for skips, pauses and renewals. */
export function appendDeliveryDates(lastDate: Date, count: number): Date[] {
  if (count === 0) return [];
  return generateDeliveryDates(addDays(lastDate, 1), count);
}

/** Monday of the week containing `date`. Sunday belongs to the week that started 6 days earlier. */
export function getWeekStart(date: Date): Date {
  const dow = dayOfWeek(date);
  const offset = dow === 0 ? 6 : dow - 1;
  return addDays(date, -offset);
}

export function getWeekEnd(date: Date): Date {
  return addDays(getWeekStart(date), 6);
}

export function eachDate(from: Date, to: Date): Date[] {
  const dates: Date[] = [];
  let cursor = toDateOnly(from);
  const end = toDateOnly(to);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function isWithin(date: Date, from: Date, to: Date): boolean {
  const t = toDateOnly(date).getTime();
  return t >= toDateOnly(from).getTime() && t <= toDateOnly(to).getTime();
}

/** Difference in whole calendar days (b - a). */
export function calendarDaysBetween(a: Date, b: Date): number {
  return Math.round((toDateOnly(b).getTime() - toDateOnly(a).getTime()) / DAY_MS);
}

/** Whole days remaining after today until `date` (0 when date is today, negative when past). */
export function daysUntil(date: Date, today: Date): number {
  return calendarDaysBetween(today, date);
}

/**
 * Pause and skip rule: a delivery can only be changed when its date is strictly
 * after today. Today's order is already generated and locked. Sundays never count.
 */
export function canChangePlannedDelivery(deliveryDate: Date, today: Date): boolean {
  return isDeliveryDay(deliveryDate) && toDateOnly(deliveryDate).getTime() > toDateOnly(today).getTime();
}

export function weekdayName(day: number): string {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day] ?? 'Unknown';
}

export function weekdayShort(day: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '—';
}

export function formatDisplayDate(date: Date, options: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
}

export function formatLongDate(date: Date): string {
  return formatDisplayDate(date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatDateTimeIST(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatTimeIST(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
