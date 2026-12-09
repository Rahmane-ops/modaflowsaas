import { Order, Transaction } from '../types';

export interface ReconciliationReport {
  settledOrdersCount: number;
  settledOrdersTotal: number;
  recordedSalesGrossTotal: number;
  recordedRefundsTotal: number;
  recordedSalesNetTotal: number;
  netGap: number;
  orphanTransactions: Transaction[];
  orphanTransactionsTotal: number;
  cancelledOrderTransactions: Transaction[];
  cancelledOrderTransactionsTotal: number;
  settledOrdersWithoutTransaction: Order[];
  settledOrdersWithoutTransactionTotal: number;
  hasDiscrepancy: boolean;
}

const isSaleLike = (t: Transaction): boolean => !t.type || t.type === 'vente';

export const buildReconciliationReport = (
  orders: Order[],
  transactions: Transaction[]
): ReconciliationReport => {
  const activeOrders = orders.filter((o) => o.status !== 'annule');
  const cancelledOrders = orders.filter((o) => o.status === 'annule');
  const settledOrders = orders.filter((o) => o.status === 'livre_paye');

  const activeById = new Map<string, Order>();
  const activeByInvoice = new Map<string, Order>();
  for (const o of activeOrders) {
    if (o.id) activeById.set(o.id, o);
    if (o.invoiceNumber) activeByInvoice.set(o.invoiceNumber, o);
  }

  const cancelledById = new Map<string, Order>();
  const cancelledByInvoice = new Map<string, Order>();
  for (const o of cancelledOrders) {
    if (o.id) cancelledById.set(o.id, o);
    if (o.invoiceNumber) cancelledByInvoice.set(o.invoiceNumber, o);
  }

  const orphanTransactions: Transaction[] = [];
  const cancelledOrderTransactions: Transaction[] = [];

  let recordedSalesGrossTotal = 0;
  let recordedRefundsTotal = 0;

  for (const t of transactions) {
    const amount = Math.max(0, Number(t.amount) || 0);
    if (isSaleLike(t)) {
      recordedSalesGrossTotal += amount;
    } else if (t.type === 'remboursement') {
      recordedRefundsTotal += amount;
    } else {
      continue;
    }

    const matchesActive = Boolean(
      (t.orderId && activeById.has(t.orderId)) ||
        (t.invoiceNumber && activeByInvoice.has(t.invoiceNumber))
    );
    if (matchesActive) continue;

    const matchesCancelled = Boolean(
      (t.orderId && cancelledById.has(t.orderId)) ||
        (t.invoiceNumber && cancelledByInvoice.has(t.invoiceNumber))
    );

    if (matchesCancelled) {
      if (isSaleLike(t)) {
        cancelledOrderTransactions.push(t);
      }
      continue;
    }

    orphanTransactions.push(t);
  }

  const settledOrdersWithoutTransaction: Order[] = [];
  for (const order of settledOrders) {
    if (order.totalAmount <= 0) continue;
    const hasSaleTrx = transactions.some(
      (t) =>
        isSaleLike(t) &&
        ((t.orderId && t.orderId === order.id) ||
          (t.invoiceNumber && t.invoiceNumber === order.invoiceNumber))
    );
    if (!hasSaleTrx) {
      settledOrdersWithoutTransaction.push(order);
    }
  }

  const settledOrdersTotal = settledOrders.reduce(
    (s, o) => s + Math.max(0, Number(o.totalAmount) || 0),
    0
  );
  const recordedSalesNetTotal = Math.max(0, recordedSalesGrossTotal - recordedRefundsTotal);
  const orphanTransactionsTotal = orphanTransactions.reduce(
    (s, t) => s + (isSaleLike(t) ? Number(t.amount) || 0 : -(Number(t.amount) || 0)),
    0
  );
  const cancelledOrderTransactionsTotal = cancelledOrderTransactions.reduce(
    (s, t) => s + (Number(t.amount) || 0),
    0
  );
  const settledOrdersWithoutTransactionTotal = settledOrdersWithoutTransaction.reduce(
    (s, o) => s + Math.max(0, Number(o.totalAmount) || 0),
    0
  );

  const netGap = recordedSalesNetTotal - settledOrdersTotal;
  const hasDiscrepancy =
    orphanTransactions.length > 0 ||
    cancelledOrderTransactions.length > 0 ||
    settledOrdersWithoutTransaction.length > 0;

  return {
    settledOrdersCount: settledOrders.length,
    settledOrdersTotal,
    recordedSalesGrossTotal,
    recordedRefundsTotal,
    recordedSalesNetTotal,
    netGap,
    orphanTransactions,
    orphanTransactionsTotal,
    cancelledOrderTransactions,
    cancelledOrderTransactionsTotal,
    settledOrdersWithoutTransaction,
    settledOrdersWithoutTransactionTotal,
    hasDiscrepancy,
  };
};
