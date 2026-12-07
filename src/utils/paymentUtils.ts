import {
  CashCountBreakdown,
  Order,
  OrderPaymentMethod,
  PaymentMethod,
  PaymentSplit,
} from '../types';

export const EMPTY_CASH_BREAKDOWN: CashCountBreakdown = {
  b10000: 0,
  b5000: 0,
  b2000: 0,
  b1000: 0,
  b500: 0,
  coinsTotal: 0,
};

export const PAYMENT_METHOD_ORDER: PaymentMethod[] = ['cash', 'wave', 'orange_money'];

export const formatFCFA = (amount: number): string => {
  return `${Math.round(amount).toLocaleString('fr-FR')} F`;
};

export const formatPaymentMethodLabel = (
  method: OrderPaymentMethod,
  variant: 'short' | 'full' = 'full'
): string => {
  if (method === 'wave') return variant === 'short' ? 'Wave' : 'Wave Mobile Money';
  if (method === 'orange_money') return variant === 'short' ? 'OM' : 'Orange Money';
  if (method === 'cash') return variant === 'short' ? 'Espèces' : 'Espèces (Cash)';
  return variant === 'short' ? 'Mixte' : 'Paiement mixte';
};

/**
 * Deduplicates payment splits by method, strips invalid/zero amounts, and rounds to integers (FCFA).
 */
export const normalizePaymentSplits = (splits: PaymentSplit[]): PaymentSplit[] => {
  const totals: Record<PaymentMethod, number> = {
    cash: 0,
    wave: 0,
    orange_money: 0,
  };

  for (const s of splits) {
    if (!s || !PAYMENT_METHOD_ORDER.includes(s.method)) continue;
    const val = Math.round(Number(s.amount) || 0);
    if (val > 0) {
      totals[s.method] += val;
    }
  }

  return PAYMENT_METHOD_ORDER.filter((m) => totals[m] > 0).map((method) => ({
    method,
    amount: totals[method],
  }));
};

/**
 * Resolves the canonical OrderPaymentMethod from normalized payment splits.
 */
export const resolveOrderPaymentMethod = (
  splits: PaymentSplit[],
  fallback: PaymentMethod = 'cash'
): OrderPaymentMethod => {
  const clean = normalizePaymentSplits(splits);
  if (clean.length === 0) return fallback;
  if (clean.length === 1) return clean[0].method;
  return 'mixte';
};

/**
 * Returns the atomic payment legs for an order (backward-compatible with legacy single-method orders).
 */
export const getOrderPaymentSplits = (
  order: Pick<Order, 'paymentMethod' | 'payments' | 'totalAmount'>
): PaymentSplit[] => {
  if (order.payments && order.payments.length > 0) {
    const clean = normalizePaymentSplits(order.payments);
    if (clean.length > 0) return clean;
  }
  const fallbackMethod: PaymentMethod =
    order.paymentMethod === 'mixte' ? 'cash' : order.paymentMethod;
  const amount = Math.max(0, Math.round(Number(order.totalAmount) || 0));
  return amount > 0 ? [{ method: fallbackMethod, amount }] : [];
};

/**
 * Formats a concise multi-method breakdown summary using middle dots (e.g. "Espèces 10 000 F · Wave 15 000 F").
 */
export const formatPaymentSplitsSummary = (
  splits?: PaymentSplit[],
  variant: 'short' | 'full' = 'short'
): string => {
  if (!splits || splits.length === 0) return '';
  const clean = normalizePaymentSplits(splits);
  return clean
    .map((s) => `${formatPaymentMethodLabel(s.method, variant)} ${Math.round(s.amount).toLocaleString('fr-FR')} F`)
    .join(' · ');
};

/**
 * Checks whether an order contains a payment using the requested method filter.
 */
export const orderMatchesPaymentFilter = (
  order: Pick<Order, 'paymentMethod' | 'payments' | 'totalAmount'>,
  filter: 'all' | OrderPaymentMethod
): boolean => {
  if (filter === 'all') return true;
  if (filter === 'mixte') {
    const clean = getOrderPaymentSplits(order);
    return order.paymentMethod === 'mixte' || clean.length > 1;
  }
  if (order.paymentMethod === filter) return true;
  if (order.payments && order.payments.length > 0) {
    return order.payments.some((p) => p.method === filter && p.amount > 0);
  }
  return false;
};

/**
 * Picks a safe atomic PaymentMethod (never 'mixte') for refunds or legacy controls.
 */
export const getPrimaryAtomicPaymentMethod = (
  order?: Pick<Order, 'paymentMethod' | 'payments'> | null,
  fallback: PaymentMethod = 'cash'
): PaymentMethod => {
  if (!order) return fallback;
  if (order.paymentMethod !== 'mixte') return order.paymentMethod;
  if (order.payments && order.payments.length > 0) {
    const clean = normalizePaymentSplits(order.payments);
    if (clean.length > 0) return clean[0].method;
  }
  return fallback;
};

export const calculateBreakdownTotal = (b: CashCountBreakdown): number => {
  return (
    Math.max(0, Math.round(b.b10000 || 0)) * 10000 +
    Math.max(0, Math.round(b.b5000 || 0)) * 5000 +
    Math.max(0, Math.round(b.b2000 || 0)) * 2000 +
    Math.max(0, Math.round(b.b1000 || 0)) * 1000 +
    Math.max(0, Math.round(b.b500 || 0)) * 500 +
    Math.max(0, Math.round(b.coinsTotal || 0))
  );
};

export const hasAnyBreakdownEntry = (b?: CashCountBreakdown | null): boolean => {
  if (!b) return false;
  return (
    (b.b10000 || 0) > 0 ||
    (b.b5000 || 0) > 0 ||
    (b.b2000 || 0) > 0 ||
    (b.b1000 || 0) > 0 ||
    (b.b500 || 0) > 0 ||
    (b.coinsTotal || 0) > 0
  );
};
