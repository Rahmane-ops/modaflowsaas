export type SalesPeriodMode = 'all' | 'day' | 'week' | 'month' | 'year';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Formats a local Date into YYYY-MM-DD.
 */
export const toLocalDateInputValue = (date: Date): string => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

/**
 * Formats a local Date into YYYY-MM for <input type="month">.
 */
export const toLocalMonthInputValue = (date: Date): string => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
};

/**
 * Parses an ISO/local order createdAt string resiliently into a local Date.
 * Supports:
 * - "YYYY-MM-DD"
 * - "YYYY-MM-DD HH:mm" / "YYYY-MM-DD HH:mm:ss"
 * - "YYYY-MM-DDTHH:mm:ss.sssZ" (ISO)
 * - "DD/MM/YYYY" / "DD/MM/YYYY HH:mm"
 */
export const parseOrderDate = (raw?: string | null): Date | null => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY-MM-DD HH:mm(:ss)
  const ymdMatch = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
  );
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    const hour = ymdMatch[4] ? Number(ymdMatch[4]) : 12;
    const minute = ymdMatch[5] ? Number(ymdMatch[5]) : 0;
    const second = ymdMatch[6] ? Number(ymdMatch[6]) : 0;
    const d = new Date(year, month, day, hour, minute, second);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD/MM/YYYY or DD/MM/YYYY HH:mm
  const dmyMatch = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(\d{1,2}):(\d{1,2}))?/
  );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 12;
    const minute = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
    const d = new Date(year, month, day, hour, minute, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Full ISO timestamp with timezone (e.g. Z or +00:00)
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Parses a YYYY-MM-DD string from a date input into a local Date (noon to avoid DST drift).
 */
export const fromLocalDateInputValue = (value: string): Date => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
};

/**
 * Returns the Monday (start, 00:00:00) and Sunday (end, 23:59:59.999) of the ISO week containing `date`.
 */
export const getIsoWeekBounds = (date: Date): { start: Date; end: Date } => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const dayOfWeek = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday, 0, 0, 0, 0);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
  return { start, end };
};

/**
 * Returns ISO week year & week number (e.g. "2026-W50") for <input type="week">.
 */
export const getIsoWeekParts = (date: Date): { isoYear: number; week: number } => {
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const dayNr = (target.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
  target.setDate(target.getDate() - dayNr + 3); // Nearest Thursday
  const firstThursday = new Date(target.getFullYear(), 0, 4, 12, 0, 0);
  const firstDayNr = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDayNr + 3);
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return { isoYear: target.getFullYear(), week };
};

export const toIsoWeekInputValue = (date: Date): string => {
  const { isoYear, week } = getIsoWeekParts(date);
  return `${isoYear}-W${pad2(week)}`;
};

/**
 * Converts a YYYY-Www string from <input type="week"> into the Monday local Date.
 */
export const fromIsoWeekInputValue = (value: string): Date | null => {
  const match = value.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) return null;
  const jan4 = new Date(year, 0, 4, 12, 0, 0);
  const dayNr = (jan4.getDay() + 6) % 7;
  const week1Monday = new Date(year, 0, 4 - dayNr, 12, 0, 0);
  return new Date(
    week1Monday.getFullYear(),
    week1Monday.getMonth(),
    week1Monday.getDate() + (week - 1) * 7,
    12,
    0,
    0
  );
};

/**
 * Checks whether an order timestamp falls inside the selected period anchored at `anchorDate`.
 */
export const isTimestampInPeriod = (
  rawTimestamp: string | undefined | null,
  mode: SalesPeriodMode,
  anchorDate: Date
): boolean => {
  if (mode === 'all') return true;
  const orderDate = parseOrderDate(rawTimestamp);
  if (!orderDate) return false;

  switch (mode) {
    case 'day':
      return (
        orderDate.getFullYear() === anchorDate.getFullYear() &&
        orderDate.getMonth() === anchorDate.getMonth() &&
        orderDate.getDate() === anchorDate.getDate()
      );
    case 'week': {
      const { start, end } = getIsoWeekBounds(anchorDate);
      const t = orderDate.getTime();
      return t >= start.getTime() && t <= end.getTime();
    }
    case 'month':
      return (
        orderDate.getFullYear() === anchorDate.getFullYear() &&
        orderDate.getMonth() === anchorDate.getMonth()
      );
    case 'year':
      return orderDate.getFullYear() === anchorDate.getFullYear();
    default:
      return true;
  }
};

/**
 * Moves the anchor date backward (-1) or forward (+1) by one unit of `mode`.
 */
export const shiftPeriodAnchor = (
  mode: SalesPeriodMode,
  anchorDate: Date,
  delta: -1 | 1
): Date => {
  const y = anchorDate.getFullYear();
  const m = anchorDate.getMonth();
  const d = anchorDate.getDate();

  switch (mode) {
    case 'day':
      return new Date(y, m, d + delta, 12, 0, 0);
    case 'week':
      return new Date(y, m, d + delta * 7, 12, 0, 0);
    case 'month':
      return new Date(y, m + delta, 1, 12, 0, 0);
    case 'year':
      return new Date(y + delta, m, 1, 12, 0, 0);
    default:
      return new Date(y, m, d, 12, 0, 0);
  }
};

/**
 * Returns true if `anchorDate` represents the current period (today / this week / this month / this year).
 */
export const isAnchorCurrentPeriod = (mode: SalesPeriodMode, anchorDate: Date): boolean => {
  if (mode === 'all') return true;
  const now = new Date();
  return isTimestampInPeriod(toLocalDateInputValue(now), mode, anchorDate);
};

/**
 * Formats a concise human-readable French label describing the active period.
 */
export const formatPeriodLabel = (mode: SalesPeriodMode, anchorDate: Date): string => {
  if (mode === 'all') return 'Toutes les périodes';

  const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
  const longMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
  const fullDay = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  switch (mode) {
    case 'day': {
      const label = fullDay.format(anchorDate);
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
    case 'week': {
      const { start, end } = getIsoWeekBounds(anchorDate);
      const { week } = getIsoWeekParts(anchorDate);
      const sameMonth =
        start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
      const sameYear = start.getFullYear() === end.getFullYear();
      if (sameMonth) {
        return `Sem. ${week} · ${start.getDate()}–${end.getDate()} ${shortMonth.format(end)} ${end.getFullYear()}`;
      }
      if (sameYear) {
        return `Sem. ${week} · ${start.getDate()} ${shortMonth.format(start)} – ${end.getDate()} ${shortMonth.format(end)} ${end.getFullYear()}`;
      }
      return `Sem. ${week} · ${start.getDate()} ${shortMonth.format(start)} ${start.getFullYear()} – ${end.getDate()} ${shortMonth.format(end)} ${end.getFullYear()}`;
    }
    case 'month': {
      const label = longMonth.format(anchorDate);
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
    case 'year':
      return `Année ${anchorDate.getFullYear()}`;
  }
};

/**
 * Builds a sorted list of selectable years (descending) from order history + surrounding current year.
 */
export const collectSelectableYears = (timestamps: Array<string | undefined | null>): number[] => {
  const currentYear = new Date().getFullYear();
  const years = new Set<number>([currentYear, currentYear - 1, currentYear - 2]);
  for (const raw of timestamps) {
    const d = parseOrderDate(raw);
    if (d) years.add(d.getFullYear());
  }
  return Array.from(years).sort((a, b) => b - a);
};
