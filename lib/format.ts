import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}

/** Safely converts a number, numeric string or Prisma Decimal into a JS number. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object' && value !== null && 'toNumber' in value && typeof (value as { toNumber: unknown }).toNumber === 'function') {
    return (value as { toNumber: () => number }).toNumber();
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatINR(value: unknown, options: { decimals?: boolean; compact?: boolean } = {}): string {
  const amount = toNumber(value);
  if (options.compact) {
    const abs = Math.abs(amount);
    const sign = amount < 0 ? '-' : '';
    if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2).replace(/\.00$/, '')} L`;
    if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return `${sign}₹${abs.toFixed(0)}`;
  }
  const hasPaise = options.decimals ?? Math.abs(amount % 1) > 0.004;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  }).format(amount);
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}

const FRUIT_EMOJI: Record<string, string> = {
  apple: '🍎',
  papaya: '🫐',
  grapes: '🍇',
  watermelon: '🍉',
  kiwi: '🥝',
  mango: '🥭',
  banana: '🍌',
  pomegranate: '🍒',
  pineapple: '🍍',
  orange: '🍊',
  'dragon fruit': '🐉',
  strawberry: '🍓',
  blueberry: '🫐',
  peach: '🍑',
  pear: '🍐',
  guava: '🍈',
  muskmelon: '🍈',
  melon: '🍈',
  coconut: '🥥',
  lemon: '🍋',
  avocado: '🥑',
  sprout: '🌱',
  date: '🌴',
  almond: '🌰',
  cashew: '🥜',
  walnut: '🌰',
  pistachio: '🥜',
  raisin: '🍇',
  'dry fruit': '🥜',
  anjeer: '🍈',
  fig: '🍈',
};

export function fruitEmoji(name: string): string {
  const key = name.trim().toLowerCase();
  if (FRUIT_EMOJI[key]) return FRUIT_EMOJI[key];
  // Check the more specific words first so "Mixed Sprouts" or "Medjool Dates" map correctly.
  for (const hint of ['sprout', 'date', 'almond', 'cashew', 'walnut', 'pistachio', 'raisin', 'anjeer', 'fig']) {
    if (key.includes(hint)) return FRUIT_EMOJI[hint];
  }
  const found = Object.keys(FRUIT_EMOJI).find((fruit) => key.includes(fruit));
  return found ? FRUIT_EMOJI[found] : '🍏';
}

export function quantityLabel(quantity: unknown, unit: string): string {
  const qty = toNumber(quantity);
  const formatted = Number.isInteger(qty) ? String(qty) : String(Number(qty.toFixed(2)));
  const unitLabel = unit === 'PCS' ? (qty === 1 ? 'pc' : 'pcs') : unit === 'G' ? 'g' : unit === 'KG' ? 'kg' : unit === 'ML' ? 'ml' : unit === 'L' ? 'L' : unit.toLowerCase();
  return `${formatted} ${unitLabel}`;
}

export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / whole) * 100)));
}
