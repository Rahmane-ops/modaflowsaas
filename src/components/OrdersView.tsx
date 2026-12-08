import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import {
  Package,
  Search,
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
  Bike,
  Store,
  MessageCircle,
  Edit3,
  Trash2,
  Download,
  FileDown,
  FileSpreadsheet,
  Printer,
  Layers,
  Calendar,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  AlertTriangle,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import { Order, OrderPaymentMethod, OrderStatus, PaymentSplit } from '../types';
import {
  formatPaymentMethodLabel,
  formatPaymentSplitsSummary,
} from '../utils/paymentUtils';
import {
  SalesPeriodMode,
  collectSelectableYears,
  formatPeriodLabel,
  fromIsoWeekInputValue,
  fromLocalDateInputValue,
  isAnchorCurrentPeriod,
  isTimestampInPeriod,
  shiftPeriodAnchor,
  toIsoWeekInputValue,
  toLocalDateInputValue,
  toLocalMonthInputValue,
} from '../utils/orderDateUtils';
import {
  shareInvoicePDFOnWhatsApp,
  downloadInvoicePDF,
  downloadDailySalesReportPDF,
  printInvoicePDF,
} from '../services/pdfService';

interface OrdersViewProps {
  onViewInvoice: (order: Order) => void;
  onEditOrder: (order: Order) => void;
  onOpenExportModal?: (initialTab?: 'monthly' | 'sales' | 'accounting') => void;
  onRequestOpenCashRegister?: () => void;
}

const PERIOD_MODES: Array<{ id: SalesPeriodMode; label: string }> = [
  { id: 'all', label: 'Toutes' },
  { id: 'day', label: 'Jour' },
  { id: 'week', label: 'Semaine' },
  { id: 'month', label: 'Mois' },
  { id: 'year', label: 'Année' },
];

const SUPER_ADMIN_EMAIL = 'abdourahmanebathily1@gmail.com';

export const OrdersView: React.FC<OrdersViewProps> = ({
  onViewInvoice,
  onEditOrder,
  onOpenExportModal,
  onRequestOpenCashRegister,
}) => {
  const {
    orders,
    markOrderDeliveredAndPaid,
    cancelOrder,
    deleteOrderPermanently,
    currentBoutique,
    transactions,
    currentUser,
    storeMembers,
    isSuperAdmin,
    hasPermission,
    activeCashSession,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'delivery' | 'store'>('all');

  // Period filter state (quick tabs + precise date selector)
  const [periodMode, setPeriodMode] = useState<SalesPeriodMode>('all');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());

  // Feedback banner
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(
    null
  );

  // Permanent delete confirmation modal state
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const showNotice = (text: string, tone: 'success' | 'error' = 'success', ms = 4500) => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, ms);
  };

  // Resolve effective role for active boutique
  const { effectiveRole, canDeleteOrderPermanently, canEditOrder } = useMemo(() => {
    const cleanEmail = (currentUser?.email || '').trim().toLowerCase();
    const isSA =
      isSuperAdmin ||
      currentUser?.role === 'superadmin' ||
      cleanEmail === SUPER_ADMIN_EMAIL;
    const isBoutiqueOwner = Boolean(
      currentBoutique &&
        (currentBoutique.ownerId === currentUser?.id ||
          (currentBoutique.ownerEmail &&
            cleanEmail &&
            currentBoutique.ownerEmail.trim().toLowerCase() === cleanEmail))
    );
    const memberRecord = storeMembers.find(
      (m) =>
        m.storeId === currentBoutique?.id &&
        (m.userId === currentUser?.id ||
          (m.email && cleanEmail && m.email.trim().toLowerCase() === cleanEmail))
    );
    const role = memberRecord ? memberRecord.role : currentUser?.role;
    // Strict Phase 1 rule: permanent sale deletion is strictly Owner & Admin (+ SuperAdmin)
    const canDelete = Boolean(
      isSA || isBoutiqueOwner || role === 'owner' || role === 'admin'
    );
    const canEdit = Boolean(
      canDelete || role === 'manager' || hasPermission('sales.refund')
    );
    return {
      effectiveRole: role,
      canDeleteOrderPermanently: canDelete,
      canEditOrder: canEdit,
    };
  }, [currentBoutique, currentUser, hasPermission, isSuperAdmin, storeMembers]);

  const canReadAllSales =
    hasPermission('sales.read_all') ||
    canDeleteOrderPermanently ||
    effectiveRole === 'accountant';
  const canCancel = hasPermission('sales.cancel');
  const canExport = hasPermission('reports.export');

  const userAllowedOrders = useMemo(() => {
    if (canReadAllSales) return orders;
    return orders.filter((o) => o.createdBySellerId === currentUser.id);
  }, [orders, canReadAllSales, currentUser.id]);

  const selectableYears = useMemo(
    () => collectSelectableYears(userAllowedOrders.map((o) => o.createdAt)),
    [userAllowedOrders]
  );

  // Orders scoped to selected date period (used for KPIs & status filter counts)
  const periodScopedOrders = useMemo(() => {
    if (periodMode === 'all') return userAllowedOrders;
    return userAllowedOrders.filter((o) =>
      isTimestampInPeriod(o.createdAt, periodMode, anchorDate)
    );
  }, [userAllowedOrders, periodMode, anchorDate]);

  const filteredOrders = useMemo(() => {
    return periodScopedOrders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (typeFilter === 'delivery' && !order.isDelivery) return false;
      if (typeFilter === 'store' && order.isDelivery) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesClient = order.clientName.toLowerCase().includes(q);
        const matchesPhone = order.clientPhone.toLowerCase().includes(q);
        const matchesInvoice = order.invoiceNumber.toLowerCase().includes(q);
        const matchesDriver = (order.deliveryDriverName || '').toLowerCase().includes(q);
        const matchesItems = order.items.some((i) =>
          i.clothingName.toLowerCase().includes(q)
        );
        return (
          matchesClient ||
          matchesPhone ||
          matchesInvoice ||
          matchesDriver ||
          matchesItems
        );
      }
      return true;
    });
  }, [periodScopedOrders, statusFilter, typeFilter, searchQuery]);

  // Period KPI summary metrics
  const periodStats = useMemo(() => {
    const settled = periodScopedOrders.filter((o) => o.status === 'livre_paye');
    const pending = periodScopedOrders.filter((o) => o.status === 'en_cours');
    const cancelled = periodScopedOrders.filter((o) => o.status === 'annule');
    const settledRevenue = settled.reduce((s, o) => s + o.totalAmount, 0);
    const pendingRevenue = pending.reduce((s, o) => s + o.totalAmount, 0);
    const avgBasket =
      settled.length > 0 ? Math.round(settledRevenue / settled.length) : 0;

    return {
      totalCount: periodScopedOrders.length,
      settledCount: settled.length,
      pendingCount: pending.length,
      cancelledCount: cancelled.length,
      settledRevenue,
      pendingRevenue,
      avgBasket,
    };
  }, [periodScopedOrders]);

  const hasActiveFilters =
    periodMode !== 'all' ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setPeriodMode('all');
    setAnchorDate(new Date());
    setStatusFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
  };

  // Escape closes delete confirmation modal
  useEffect(() => {
    if (!orderToDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setOrderToDelete(null);
        setDeleteReason('');
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orderToDelete, isDeleting]);

  // Compute linked transactions count for the order pending deletion
  const deletePreview = useMemo(() => {
    if (!orderToDelete) return null;
    const boutiqueId = orderToDelete.boutiqueId || currentBoutique?.id || '';
    const linkedTrxs = transactions.filter(
      (t) =>
        t.orderId === orderToDelete.id ||
        (t.invoiceNumber === orderToDelete.invoiceNumber &&
          (!t.boutiqueId || t.boutiqueId === boutiqueId))
    );
    const totalPieces = orderToDelete.items.reduce(
      (sum, i) => sum + Math.max(0, Number(i.quantity) || 0),
      0
    );
    const willRestock = orderToDelete.status !== 'annule';
    return {
      linkedTransactionsCount: linkedTrxs.length,
      totalPieces,
      willRestock,
    };
  }, [orderToDelete, transactions, currentBoutique?.id]);

  const handleConfirmDelete = async () => {
    if (!orderToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    const inv = orderToDelete.invoiceNumber;
    try {
      const result = await deleteOrderPermanently(
        orderToDelete.id,
        deleteReason.trim() || undefined
      );
      setOrderToDelete(null);
      setDeleteReason('');
      const parts: string[] = [`Facture ${inv} supprimée définitivement`];
      if (result.restockedItems > 0) {
        parts.push(`${result.restockedItems} pièce(s) remise(s) en stock`);
      }
      if (result.deletedTransactions > 0) {
        parts.push(`${result.deletedTransactions} transaction(s) supprimée(s)`);
      }
      showNotice(`${parts.join(' · ')}.`, 'success', 5500);
    } catch (err: any) {
      const msg = err?.message || 'Erreur lors de la suppression définitive.';
      setDeleteError(
        msg.includes('permission-denied')
          ? 'Accès refusé : seuls le Propriétaire et un Administrateur peuvent supprimer définitivement une vente.'
          : msg
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDownloadDayReport = () => {
    try {
      const targetDayStr =
        periodMode === 'day'
          ? toLocalDateInputValue(anchorDate)
          : toLocalDateInputValue(new Date());
      const fileName = downloadDailySalesReportPDF(
        targetDayStr,
        currentBoutique,
        orders,
        transactions,
        currentUser
      );
      showNotice(`Rapport journalier (${fileName}) téléchargé avec succès.`);
    } catch {
      showNotice('Erreur lors de la génération du rapport PDF.', 'error');
    }
  };

  const handleDirectWhatsAppPDF = async (order: Order) => {
    try {
      const res = await shareInvoicePDFOnWhatsApp(order, currentBoutique);
      if (res.method === 'native_share') {
        showNotice(`Facture PDF ${order.invoiceNumber} partagée sur WhatsApp.`);
      } else {
        showNotice(
          `Facture PDF ${order.invoiceNumber} téléchargée et WhatsApp ouvert pour ${order.clientName}.`
        );
      }
    } catch {
      showNotice('Erreur lors du partage WhatsApp.', 'error');
    }
  };

  const handleDirectDownloadPDF = (order: Order) => {
    try {
      const fileName = downloadInvoicePDF(order, currentBoutique);
      showNotice(`Facture PDF (${fileName}) téléchargée.`);
    } catch {
      showNotice('Erreur lors du téléchargement PDF.', 'error');
    }
  };

  const handleDirectPrint = (order: Order) => {
    try {
      printInvoicePDF(order, currentBoutique);
      showNotice(`Impression lancée pour la facture N° ${order.invoiceNumber}.`);
    } catch {
      onViewInvoice(order);
    }
  };

  const handleQuickSettle = async (orderId: string) => {
    if (!activeCashSession) {
      showNotice(
        'Caisse fermée : ouvrez la caisse du jour avant de solder cette commande.',
        'error',
        5000
      );
      if (onRequestOpenCashRegister) onRequestOpenCashRegister();
      return;
    }
    try {
      await markOrderDeliveredAndPaid(orderId);
      showNotice('Commande marquée comme livrée et encaissée.');
    } catch (err: any) {
      showNotice(err?.message || "Impossible d'encaisser cette commande.", 'error', 5000);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    try {
      await cancelOrder(order.id, 'Annulée depuis Ventes & Factures');
      showNotice(
        `Commande ${order.invoiceNumber} annulée et stock réintégré.`,
        'success',
        4500
      );
    } catch (err: any) {
      showNotice(err?.message || "Impossible d'annuler cette commande.", 'error', 5000);
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'en_cours':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/70">
            <Clock className="w-3 h-3" />
            <span>En cours</span>
          </span>
        );
      case 'livre_paye':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            <CheckCircle2 className="w-3 h-3" />
            <span>Soldé</span>
          </span>
        );
      case 'annule':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            <XCircle className="w-3 h-3" />
            <span>Annulé</span>
          </span>
        );
    }
  };

  const getPaymentBadge = (method: OrderPaymentMethod, payments?: PaymentSplit[]) => {
    const isMixte = method === 'mixte' || (payments && payments.length > 1);
    if (isMixte) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200/80">
          <Layers className="w-3 h-3" />
          Mixte
        </span>
      );
    }
    switch (method) {
      case 'wave':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200/70">
            Wave
          </span>
        );
      case 'orange_money':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200/70">
            Orange Money
          </span>
        );
      case 'cash':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            Espèces
          </span>
        );
    }
  };

  const isCurrentPeriod = isAnchorCurrentPeriod(periodMode, anchorDate);

  return (
    <div className="pb-24 lg:pb-12 space-y-5">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Ventes &amp; Factures Clients
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Filtrez vos ventes par période, modifiez ou corrigez une facture et partagez vos reçus PDF.
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            {onOpenExportModal && (
              <button
                onClick={() => onOpenExportModal('sales')}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
                title="Exporter les ventes et commandes en CSV ou générer le bilan PDF"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
                <span>Exporter Ventes (CSV / PDF)</span>
              </button>
            )}

            <button
              onClick={handleDownloadDayReport}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              title={
                periodMode === 'day'
                  ? `Télécharger le rapport PDF du ${toLocalDateInputValue(anchorDate)}`
                  : 'Télécharger le rapport de ventes du jour en PDF'
              }
            >
              <FileDown className="w-4 h-4 text-blue-400" />
              <span className="hidden sm:inline">
                {periodMode === 'day' && !isCurrentPeriod
                  ? `Rapport (${toLocalDateInputValue(anchorDate)})`
                  : 'Rapport Jour (PDF)'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl text-xs flex items-center justify-between border ${
            notice.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span className="font-medium">{notice.text}</span>
          </div>
          <button
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-700 font-bold px-1 cursor-pointer"
            aria-label="Fermer la notification"
          >
            ×
          </button>
        </div>
      )}

      {/* Period KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">
            Ventes ({periodMode === 'all' ? 'total' : formatPeriodLabel(periodMode, anchorDate)})
          </span>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {periodStats.totalCount}
          </p>
          <span className="text-[11px] text-slate-400">
            {periodStats.settledCount} soldée(s) · {periodStats.pendingCount} en cours
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">
            Encaissé (soldées)
          </span>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {periodStats.settledRevenue.toLocaleString('fr-FR')}{' '}
            <span className="text-xs font-sans font-semibold">F</span>
          </p>
          <span className="text-[11px] text-slate-400">Chiffre d’affaires réglé</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">
            En attente
          </span>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-0.5">
            {periodStats.pendingRevenue.toLocaleString('fr-FR')}{' '}
            <span className="text-xs font-sans font-semibold">F</span>
          </p>
          <span className="text-[11px] text-slate-400">
            {periodStats.pendingCount} commande(s) à encaisser
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">
            Panier moyen
          </span>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {periodStats.settledCount > 0 ? (
              <>
                {periodStats.avgBasket.toLocaleString('fr-FR')}{' '}
                <span className="text-xs font-sans font-semibold">F</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <span className="text-[11px] text-slate-400">Sur les ventes soldées</span>
        </div>
      </div>

      {/* Period, Search & Status Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5">
        {/* Period Filter Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <div
              className="inline-flex items-center bg-slate-100 p-1 rounded-lg"
              role="tablist"
              aria-label="Filtrer par période"
            >
              {PERIOD_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={periodMode === m.id}
                  onClick={() => {
                    setPeriodMode(m.id);
                    if (m.id === 'all') {
                      setAnchorDate(new Date());
                    }
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    periodMode === m.id
                      ? 'bg-white text-slate-900 font-bold border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {periodMode !== 'all' ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAnchorDate((d) => shiftPeriodAnchor(periodMode, d, -1))}
                  className="p-1.5 text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                  aria-label="Période précédente"
                  title="Période précédente"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {periodMode === 'day' && (
                  <input
                    type="date"
                    value={toLocalDateInputValue(anchorDate)}
                    onChange={(e) => {
                      if (e.target.value) setAnchorDate(fromLocalDateInputValue(e.target.value));
                    }}
                    aria-label="Choisir une date"
                    className="px-2.5 py-1 bg-white text-xs font-mono text-slate-900 border-x border-slate-200 focus:outline-none"
                  />
                )}

                {periodMode === 'week' && (
                  <input
                    type="week"
                    value={toIsoWeekInputValue(anchorDate)}
                    onChange={(e) => {
                      const parsed = fromIsoWeekInputValue(e.target.value);
                      if (parsed) setAnchorDate(parsed);
                    }}
                    aria-label="Choisir une semaine"
                    className="px-2.5 py-1 bg-white text-xs font-mono text-slate-900 border-x border-slate-200 focus:outline-none"
                  />
                )}

                {periodMode === 'month' && (
                  <input
                    type="month"
                    value={toLocalMonthInputValue(anchorDate)}
                    onChange={(e) => {
                      const m = e.target.value.match(/^(\d{4})-(\d{2})$/);
                      if (m) {
                        setAnchorDate(new Date(Number(m[1]), Number(m[2]) - 1, 1, 12, 0, 0));
                      }
                    }}
                    aria-label="Choisir un mois"
                    className="px-2.5 py-1 bg-white text-xs font-mono text-slate-900 border-x border-slate-200 focus:outline-none"
                  />
                )}

                {periodMode === 'year' && (
                  <select
                    value={anchorDate.getFullYear()}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      if (!Number.isNaN(yr)) {
                        setAnchorDate(new Date(yr, anchorDate.getMonth(), 1, 12, 0, 0));
                      }
                    }}
                    aria-label="Choisir une année"
                    className="px-3 py-1 bg-white text-xs font-mono font-semibold text-slate-900 border-x border-slate-200 focus:outline-none"
                  >
                    {selectableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setAnchorDate((d) => shiftPeriodAnchor(periodMode, d, 1))}
                  className="p-1.5 text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                  aria-label="Période suivante"
                  title="Période suivante"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <span className="text-xs font-semibold text-slate-700">
                {formatPeriodLabel(periodMode, anchorDate)}
              </span>

              {!isCurrentPeriod && (
                <button
                  type="button"
                  onClick={() => setAnchorDate(new Date())}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  {periodMode === 'day' ? "Aujourd'hui" : 'En cours'}
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-slate-400">
              Historique complet ({userAllowedOrders.length} vente{userAllowedOrders.length > 1 ? 's' : ''})
            </span>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par n° de facture (ex: FAC-2026-001), cliente, téléphone, livreur, article..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-medium"
          />
        </div>

        {/* Status & Delivery Type Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white font-semibold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Toutes ({periodStats.totalCount})
            </button>
            <button
              onClick={() => setStatusFilter('en_cours')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'en_cours'
                  ? 'bg-amber-600 text-white font-semibold'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
              }`}
            >
              En cours ({periodStats.pendingCount})
            </button>
            <button
              onClick={() => setStatusFilter('livre_paye')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'livre_paye'
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              Soldées ({periodStats.settledCount})
            </button>
            {periodStats.cancelledCount > 0 && (
              <button
                onClick={() => setStatusFilter('annule')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === 'annule'
                    ? 'bg-slate-700 text-white font-semibold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Annulées ({periodStats.cancelledCount})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                onClick={() => setTypeFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  typeFilter === 'all'
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tous modes
              </button>
              <button
                onClick={() => setTypeFilter('delivery')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  typeFilter === 'delivery'
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Livraisons
              </button>
              <button
                onClick={() => setTypeFilter('store')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  typeFilter === 'store'
                    ? 'bg-white text-slate-900 font-bold border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Retraits boutique
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">Aucune vente trouvée</p>
          <p className="text-xs text-slate-500 mt-1">
            {periodMode !== 'all'
              ? `Aucune commande enregistrée pour ${formatPeriodLabel(periodMode, anchorDate)} avec ces critères.`
              : 'Modifiez vos critères de recherche pour afficher les commandes.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser les filtres</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 hover:border-slate-300 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              {/* Left: Info & items */}
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {order.invoiceNumber}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs text-slate-500 font-mono">
                    {order.createdAt}
                  </span>
                  <span className="text-slate-300">·</span>
                  {getStatusBadge(order.status)}
                  {getPaymentBadge(order.paymentMethod, order.payments)}
                  {order.payments && order.payments.length > 1 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatPaymentSplitsSummary(order.payments)}
                    </span>
                  )}
                  {(order.isModified ||
                    (order.returnsHistory && order.returnsHistory.length > 0)) && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                      {order.returnsHistory && order.returnsHistory.length > 0
                        ? 'Retour / Modifiée'
                        : 'Modifiée'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900">{order.clientName}</p>
                  {order.clientPhone && (
                    <span className="text-xs font-mono text-slate-500">
                      ({order.clientPhone})
                    </span>
                  )}
                </div>

                {/* Order Items summary */}
                <div className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {order.items.reduce((s, i) => s + i.quantity, 0)} vêtement(s) :
                  </span>{' '}
                  {order.items
                    .map((i) => `${i.quantity}x ${i.clothingName} (${i.size || 'Unique'})`)
                    .join(', ')}
                </div>

                {/* Delivery info */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                  <span className="flex items-center gap-1">
                    {order.isDelivery ? (
                      <>
                        <Bike className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          Livraison : <strong>{order.deliveryAddress}</strong>
                        </span>
                      </>
                    ) : (
                      <>
                        <Store className="w-3.5 h-3.5 text-slate-400" />
                        <span>Retrait boutique</span>
                      </>
                    )}
                  </span>

                  {order.deliveryDriverName && (
                    <span className="text-slate-600">
                      Livreur : <strong>{order.deliveryDriverName}</strong>
                    </span>
                  )}

                  <span className="text-slate-400">
                    Vendeur : {order.createdBySellerName}
                  </span>

                  {order.notes && (
                    <span className="text-slate-500 italic truncate max-w-xs" title={order.notes}>
                      « {order.notes} »
                    </span>
                  )}
                </div>
              </div>

              {/* Right: Total & Actions */}
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div className="text-left sm:text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    Total Net
                  </span>
                  <span className="text-base sm:text-lg font-bold font-mono text-slate-900 tabular-nums">
                    {order.totalAmount.toLocaleString('fr-FR')}{' '}
                    <span className="text-xs font-sans">FCFA</span>
                  </span>
                  {order.discount && order.discount.amount > 0 && (
                    <span className="block text-[10px] font-mono tabular-nums text-emerald-700">
                      Remise -{order.discount.amount.toLocaleString('fr-FR')} F
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    onClick={() => handleDirectWhatsAppPDF(order)}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Partager directement le PDF officiel sur WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="hidden xl:inline">WhatsApp</span>
                  </button>

                  <button
                    onClick={() => handleDirectDownloadPDF(order)}
                    className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Télécharger la facture PDF"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600" />
                    <span className="hidden sm:inline">PDF</span>
                  </button>

                  <button
                    onClick={() => handleDirectPrint(order)}
                    className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-800 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Imprimer la facture ou le ticket"
                  >
                    <Printer className="w-3.5 h-3.5 text-blue-600" />
                    <span className="hidden lg:inline">Imprimer</span>
                  </button>

                  <button
                    onClick={() => onViewInvoice(order)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors flex items-center gap-1 cursor-pointer"
                    title="Voir la facture complète"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>Voir</span>
                  </button>

                  {/* Full Edit & Returns button */}
                  {canEditOrder && (
                    <button
                      onClick={() => onEditOrder(order)}
                      className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-amber-200 bg-amber-50/80 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      title="Modifier la vente (client, articles, paiement, notes ou retour)"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                      <span className="hidden sm:inline">Modifier</span>
                    </button>
                  )}

                  {/* Quick settle */}
                  {order.status === 'en_cours' && (
                    <button
                      onClick={() => handleQuickSettle(order.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                      title={
                        activeCashSession
                          ? 'Marquer la commande comme livrée et encaissée'
                          : 'Ouvrir la caisse pour encaisser cette commande'
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Solder</span>
                    </button>
                  )}

                  {/* Cancel order */}
                  {order.status === 'en_cours' && canCancel && (
                    <button
                      onClick={() => handleCancelOrder(order)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-amber-700 hover:border-amber-200 hover:bg-amber-50 transition-colors cursor-pointer"
                      title="Annuler la commande (conserve la trace et réintègre les stocks)"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  )}

                  {/* Permanent Delete (strictly Owner & Admin) */}
                  {canDeleteOrderPermanently && (
                    <button
                      onClick={() => {
                        setOrderToDelete(order);
                        setDeleteReason('');
                        setDeleteError(null);
                      }}
                      className="p-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 hover:border-rose-300 transition-colors cursor-pointer"
                      title="Supprimer définitivement cette vente (Propriétaire / Admin)"
                      aria-label={`Supprimer définitivement ${order.invoiceNumber}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {orderToDelete && deletePreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setOrderToDelete(null);
              setDeleteReason('');
              setDeleteError(null);
            }
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="delete-order-title" className="text-sm font-bold text-slate-900">
                    Supprimer définitivement la vente ?
                  </h3>
                  <p className="text-[11px] text-rose-700 font-medium">
                    Action irréversible · {orderToDelete.invoiceNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setOrderToDelete(null);
                  setDeleteReason('');
                  setDeleteError(null);
                }}
                aria-label="Fermer"
                className="w-7 h-7 rounded-lg border border-rose-200 bg-white flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {deleteError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{deleteError}</span>
                </div>
              )}

              {/* Order summary */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">
                    {orderToDelete.invoiceNumber}
                  </span>
                  {getStatusBadge(orderToDelete.status)}
                </div>
                <p className="text-slate-700 font-semibold">{orderToDelete.clientName}</p>
                <div className="flex items-center justify-between text-slate-500 pt-1 border-t border-slate-200/70">
                  <span className="font-mono">{orderToDelete.createdAt}</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 text-sm">
                    {orderToDelete.totalAmount.toLocaleString('fr-FR')} FCFA
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Paiement :{' '}
                  {orderToDelete.payments && orderToDelete.payments.length > 1
                    ? formatPaymentSplitsSummary(orderToDelete.payments)
                    : formatPaymentMethodLabel(orderToDelete.paymentMethod)}
                </p>
              </div>

              {/* Exact consequences */}
              <div className="space-y-1.5 text-slate-700">
                <p className="font-bold text-slate-900">Conséquences automatiques :</p>
                <ul className="space-y-1 text-[11px] list-disc list-inside text-slate-600">
                  <li>
                    La vente et sa facture <strong>{orderToDelete.invoiceNumber}</strong> seront supprimées définitivement.
                  </li>
                  <li>
                    {deletePreview.willRestock ? (
                      <>
                        <strong>+{deletePreview.totalPieces} pièce(s)</strong> seront remises en stock dans la boutique.
                      </>
                    ) : (
                      <>
                        Vente déjà annulée : <strong>aucune double remise en stock</strong>.
                      </>
                    )}
                  </li>
                  <li>
                    {deletePreview.linkedTransactionsCount > 0 ? (
                      <>
                        <strong>{deletePreview.linkedTransactionsCount} transaction(s)</strong> comptable(s) liée(s) seront supprimées.
                      </>
                    ) : (
                      'Aucune transaction comptable liée à supprimer.'
                    )}
                  </li>
                  {orderToDelete.status !== 'annule' && (
                    <li>Les statistiques CRM du client seront recalculées.</li>
                  )}
                  <li>Une trace sera enregistrée dans le journal d’audit.</li>
                </ul>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Motif de suppression (optionnel)
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  disabled={isDeleting}
                  placeholder="Ex: Doublon de saisie, vente test..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-600"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setOrderToDelete(null);
                  setDeleteReason('');
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Suppression...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer définitivement</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
