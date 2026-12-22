import { describe, expect, it } from 'vitest';
import {
  addDays,
  appendDeliveryDates,
  canChangePlannedDelivery,
  dayOfWeek,
  formatDateOnly,
  generateDeliveryDates,
  getWeekEnd,
  getWeekStart,
  isDeliveryDay,
  isSunday,
  nextDeliveryDate,
  parseDateOnly,
  todayInIST,
  weekdayName,
} from '@/lib/scheduling';

const d = (s: string) => parseDateOnly(s);
const fmt = (dates: Date[]) => dates.map(formatDateOnly);

describe('Sunday exclusion rules', () => {
  it('recognises Sunday correctly', () => {
    expect(isSunday(d('2026-12-20'))).toBe(true); // Sunday
    expect(isSunday(d('2026-12-21'))).toBe(false); // Monday
    expect(isSunday(d('2026-12-26'))).toBe(false); // Saturday
    expect(isSunday(d('2026-12-27'))).toBe(true); // Sunday
  });

  it('moves a Sunday start to Monday', () => {
    expect(formatDateOnly(nextDeliveryDate(d('2026-12-20')))).toBe('2026-12-21');
  });

  it('moves a Saturday start forward when includeFrom is false', () => {
    expect(formatDateOnly(nextDeliveryDate(d('2026-12-26'), false))).toBe('2026-12-28');
  });

  it('only treats Monday to Saturday as delivery days', () => {
    for (let i = 20; i <= 26; i++) {
      const date = d(`2026-12-${i}`);
      expect(isDeliveryDay(date)).toBe(i !== 20);
    }
  });
});

describe('WEEKLY plan — 6 actual delivery days', () => {
  it('from Monday delivers Monday to Saturday and skips Sunday', () => {
    const dates = generateDeliveryDates(d('2026-12-21'), 6);
    expect(fmt(dates)).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
    expect(dates.some(isSunday)).toBe(false);
  });

  it('from a Sunday start spans Monday to the following Saturday', () => {
    const dates = generateDeliveryDates(d('2026-12-20'), 6);
    expect(fmt(dates)).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
  });

  it('from Wednesday crosses the Sunday and ends on Tuesday', () => {
    const dates = generateDeliveryDates(d('2026-12-23'), 6);
    expect(fmt(dates)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-28',
      '2026-12-29',
    ]);
    expect(dates.some(isSunday)).toBe(false);
  });
});

describe('MONTHLY plan — 30 actual delivery days, not 30 calendar days', () => {
  it('from Monday ends on the fifth Saturday (35 calendar days)', () => {
    const dates = generateDeliveryDates(d('2026-12-21'), 30);
    expect(dates).toHaveLength(30);
    expect(dates.some(isSunday)).toBe(false);
    expect(formatDateOnly(dates[0])).toBe('2026-12-21');
    expect(formatDateOnly(dates[29])).toBe('2027-01-23');
    // 30 delivery days + 4 Sundays between start and end = 34 calendar days (33 days apart).
    expect(Math.round((dates[29].getTime() - dates[0].getTime()) / 86400000)).toBe(33);
    expect(dates.filter((x) => dayOfWeek(x) === 0)).toHaveLength(0);
  });

  it('from Wednesday ends on Tuesday 26 Jan (35 calendar days)', () => {
    const dates = generateDeliveryDates(d('2026-12-23'), 30);
    expect(dates).toHaveLength(30);
    expect(dates.some(isSunday)).toBe(false);
    expect(formatDateOnly(dates[0])).toBe('2026-12-23');
    expect(formatDateOnly(dates[29])).toBe('2027-01-26');
    expect(weekdayName(dayOfWeek(dates[29]))).toBe('Tuesday');
    const sundaysBetween = 5; // Dec 27, Jan 3, 10, 17, 24
    const calendarSpan = Math.round((dates[29].getTime() - dates[0].getTime()) / 86400000) + 1;
    expect(calendarSpan).toBe(30 + sundaysBetween);
  });

  it('never includes a Sunday for any possible start weekday', () => {
    for (let offset = 0; offset < 14; offset++) {
      const start = d(`2026-12-${String(14 + offset).padStart(2, '0')}`);
      const monthly = generateDeliveryDates(start, 30);
      expect(monthly).toHaveLength(30);
      expect(monthly.every(isDeliveryDay)).toBe(true);
      expect(new Set(fmt(monthly)).size).toBe(30);
      // Every gap between consecutive deliveries is 1 or 2 days (2 only across Sunday).
      for (let i = 1; i < monthly.length; i++) {
        const gap = Math.round((monthly[i].getTime() - monthly[i - 1].getTime()) / 86400000);
        expect([1, 2]).toContain(gap);
      }
    }
  });
});

describe('Skip, pause and renewal date extension', () => {
  it('appends replacement days strictly after the last scheduled date, skipping Sunday', () => {
    const extra = appendDeliveryDates(d('2026-12-26'), 3); // after Saturday
    expect(fmt(extra)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
  });

  it('keeps a monthly plan at 30 actual days after one skip', () => {
    const dates = generateDeliveryDates(d('2026-12-21'), 30);
    const replacement = appendDeliveryDates(dates[dates.length - 1], 1);
    expect(fmt(replacement)).toEqual(['2027-01-25']); // Sunday Jan 24 skipped
    const activeDays = [...dates.slice(0, -1), ...replacement]; // one skipped day removed
    expect(activeDays).toHaveLength(30);
    expect(activeDays.some(isSunday)).toBe(false);
  });

  it('extends by five paused days and never schedules on Sunday', () => {
    const dates = generateDeliveryDates(d('2026-12-21'), 6);
    const extended = [...dates, ...appendDeliveryDates(dates[dates.length - 1], 5)];
    expect(extended).toHaveLength(11);
    expect(extended.some(isSunday)).toBe(false);
    expect(formatDateOnly(extended[10])).toBe('2027-01-01');
  });

  it('locks today and past deliveries, allows future non-Sunday deliveries only', () => {
    const today = d('2026-12-22');
    expect(canChangePlannedDelivery(d('2026-12-22'), today)).toBe(false);
    expect(canChangePlannedDelivery(d('2026-12-21'), today)).toBe(false);
    expect(canChangePlannedDelivery(d('2026-12-23'), today)).toBe(true);
    expect(canChangePlannedDelivery(d('2026-12-27'), today)).toBe(false); // Sunday
  });
});

describe('Week and IST helpers', () => {
  it('computes Monday–Sunday weeks, including for Sunday dates', () => {
    expect(formatDateOnly(getWeekStart(d('2026-12-20')))).toBe('2026-12-14');
    expect(formatDateOnly(getWeekEnd(d('2026-12-20')))).toBe('2026-12-20');
    expect(formatDateOnly(getWeekStart(d('2026-12-21')))).toBe('2026-12-21');
    expect(formatDateOnly(getWeekEnd(d('2026-12-21')))).toBe('2026-12-27');
  });

  it('uses India Standard Time for the business date', () => {
    // 2026-12-20 20:00 UTC is already 01:30 on Monday 21 Dec in IST.
    expect(formatDateOnly(todayInIST(new Date('2026-12-20T20:00:00.000Z')))).toBe('2026-12-21');
    // 2026-12-20 18:00 UTC is 23:30 on Sunday 20 Dec in IST.
    expect(formatDateOnly(todayInIST(new Date('2026-12-20T18:00:00.000Z')))).toBe('2026-12-20');
  });

  it('rejects malformed or impossible dates', () => {
    expect(() => parseDateOnly('2026-02-30')).toThrow();
    expect(() => parseDateOnly('21-12-2026')).toThrow();
    expect(formatDateOnly(addDays(d('2026-12-31'), 1))).toBe('2027-01-01');
  });
});
