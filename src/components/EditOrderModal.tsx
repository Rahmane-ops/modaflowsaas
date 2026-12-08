import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useStore } from '../context/StoreContext';
import {
  X,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  User,
  CreditCard,
  Bike,
  Store,
  Lock,
  Loader2,
  Tag,
  Edit3,
  Undo2,
} from 'lucide-react';
import {
  Order,
  OrderDiscount,
  OrderItem,
  PaymentMethod,
  PaymentSplit,
} from '../types';
import { DEFAULT_PRODUCT_IMAGE, resolveProductImage } from '../utils/categoryUtils';
import {
  getOrderPaymentSplits,
  getPrimaryAtomicPaymentMethod,
} from '../utils/paymentUtils';
import { SplitPaymentSelector, SplitPaymentValue } from './SplitPaymentSelector';

interface EditOrderModalProps {
  order: Order | null;
  onClose: () => void;
  onOrderUpdated: (updatedOrder: Order) => void;
  onRequestOpenCashRegister?: () => void;
}

type EditorTab = 'items' | 'client' | 'payment';
type DiscountMode = 'none' | 'fixed' | 'percentage';

interface ReturnItemState {
  id: string;
  clothingId: string;
  clothingName: string;
  size: string;
  quantity: number;
  unitPrice: number;
  reason: string;
  actionType: 'remboursement' | 'echange' | 'avoir';
}

const RETURN_REASON_PRESETS = [
  'Mauvaise taille',
  'Changement d’avis',
  'Défaut constaté',
  'Échange de modèle',
];

const SUPER_ADMIN_EMAIL = 'abdourahmanebathily1@gmail.com';

export const EditOrderModal: React.FC<EditOrderModalProps> = ({
  order,
  onClose,
  onOrderUpdated,
  onRequestOpenCashRegister,
}) => {
  const {
    clothes,
    deliveryDrivers,
    activeCashSession,
    updateOrderFull,
    currentUser,
    currentBoutique,
    storeMembers,
    isSuperAdmin,
  } = useStore();

  const [activeTab, setActiveTab] = useState<EditorTab>('items');
  const [items, setItems] = useState<OrderItem[]>([]);
  const [returnsList, setReturnsList] = useState<ReturnItemState[]>([]);

  // Inline return composer (replaces window.prompt)
  const [returnTargetKey, setReturnTargetKey] = useState<string | null>(null);
  const [returnDraftQty, setReturnDraftQty] = useState<number>(1);
  const [returnDraftReason, setReturnDraftReason] = useState<string>('Mauvaise taille');
  const [returnDraftAction, setReturnDraftAction] = useState<'remboursement' | 'echange' | 'avoir'>('remboursement');

  // Add catalog item state
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [selectedClothId, setSelectedClothId] = useState('');
  const [selectedSize, setSelectedSize] = useState('Unique');
  const [selectedQty, setSelectedQty] = useState(1);

  // Discount state
  const [discountMode, setDiscountMode] = useState<DiscountMode>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [discountReason, setDiscountReason] = useState<string>('');

  // Client & delivery state
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [isDelivery, setIsDelivery] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryDriverId, setDeliveryDriverId] = useState('');
  const [notes, setNotes] = useState('');
  const [modificationNote, setModificationNote] = useState('');

  // Status & payment state
  const [status, setStatus] = useState<'en_cours' | 'livre_paye'>('livre_paye');
  const [refundPaymentMethod, setRefundPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentValue, setPaymentValue] = useState<SplitPaymentValue>({
    paymentMethod: 'cash',
    payments: [],
    isValid: true,
    totalEntered: 0,
    remaining: 0,
  });

  // Submit feedback
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Role check for settled payment modification notice
  const isOwnerOrAdmin = useMemo(() => {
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
    const member = storeMembers.find(
      (m) =>
        m.storeId === currentBoutique?.id &&
        (m.userId === currentUser?.id ||
          (m.email && cleanEmail && m.email.trim().toLowerCase() === cleanEmail))
    );
    const effectiveRole = member ? member.role : currentUser?.role;
    return isSA || isBoutiqueOwner || effectiveRole === 'owner' || effectiveRole === 'admin';
  }, [currentBoutique, currentUser, isSuperAdmin, storeMembers]);

  // Reset all fields cleanly whenever a different order is opened
  useEffect(() => {
    if (!order) return;
    setActiveTab('items');
    setItems(
      order.items.map((it) => ({
        ...it,
        size: it.size || 'Unique',
        subtotal: it.quantity * it.unitPrice,
      }))
    );
    setReturnsList([]);
    setReturnTargetKey(null);
    setReturnDraftQty(1);
    setReturnDraftReason('Mauvaise taille');
    setReturnDraftAction('remboursement');

    setIsAddingItem(false);
    const firstCloth = clothes[0];
    setSelectedClothId(firstCloth?.id || '');
    setSelectedSize(
      firstCloth?.sizes && firstCloth.sizes.length > 0 ? firstCloth.sizes[0] : 'Unique'
    );
    setSelectedQty(1);

    if (order.discount && order.discount.amount > 0) {
      setDiscountMode(order.discount.type === 'percentage' ? 'percentage' : 'fixed');
      setDiscountValue(order.discount.value || order.discount.amount);
      setDiscountReason(order.discount.reason || '');
    } else {
      setDiscountMode('none');
      setDiscountValue(0);
      setDiscountReason('');
    }

    setClientName(order.clientName || '');
    setClientPhone(order.clientPhone || '');
    setIsDelivery(Boolean(order.isDelivery));
    setDeliveryAddress(order.isDelivery ? order.deliveryAddress || '' : '');
    setDeliveryDriverId(order.deliveryDriverId || '');
    setNotes(order.notes || '');
    setModificationNote('');

    setStatus(order.status === 'en_cours' ? 'en_cours' : 'livre_paye');
    const primaryMethod = getPrimaryAtomicPaymentMethod(order, 'cash');
    setRefundPaymentMethod(primaryMethod);
    const initSplits = getOrderPaymentSplits(order);
    setPaymentValue({
      paymentMethod: order.paymentMethod,
      payments: initSplits,
      isValid: true,
      totalEntered: order.totalAmount,
      remaining: 0,
    });
    setErrorMsg(null);
    setIsSaving(false);
  }, [order?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape key closes modal
  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, isSaving, onClose]);

  const handlePaymentChange = useCallback((val: SplitPaymentValue) => {
    setPaymentValue(val);
  }, []);

  if (!order) return null;

  const isCancelledOrder = order.status === 'annule';
  const originalTotal = order.totalAmount;
  const subtotalAmount = items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);

  const computedDiscountAmount = (() => {
    if (discountMode === 'none' || discountValue <= 0 || subtotalAmount <= 0) return 0;
    if (discountMode === 'percentage') {
      const pct = Math.min(100, Math.max(0, discountValue));
      return Math.min(subtotalAmount, Math.round((subtotalAmount * pct) / 100));
    }
    return Math.min(subtotalAmount, Math.round(discountValue));
  })();

  const newTotal = Math.max(0, subtotalAmount - computedDiscountAmount);
  const netDifference = newTotal - originalTotal;
  const totalReturnedValue = returnsList.reduce(
    (sum, ret) => sum + ret.quantity * ret.unitPrice,
    0
  );
  const hasFormalRefund = returnsList.some((r) => r.actionType === 'remboursement');
  const needsRegisterToSettle =
    !isCancelledOrder && order.status === 'en_cours' && status === 'livre_paye' && !activeCashSession;
  const paymentNeedsAdjustment =
    !isCancelledOrder && newTotal > 0 && !paymentValue.isValid;

  const getRowKey = (item: OrderItem, idx: number) => `${item.clothingId}__${item.size}__${idx}`;

  const updateItemAt = (index: number, patch: Partial<OrderItem>) => {
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        const nextQty =
          patch.quantity !== undefined ? Math.max(1, Math.round(patch.quantity)) : it.quantity;
        const nextPrice =
          patch.unitPrice !== undefined ? Math.max(0, Math.round(patch.unitPrice)) : it.unitPrice;
        return {
          ...it,
          ...patch,
          quantity: nextQty,
          unitPrice: nextPrice,
          subtotal: nextQty * nextPrice,
        };
      })
    );
  };

  const removeItemAt = (index: number) => {
    if (items.length <= 1) {
      setErrorMsg(
        'Une vente doit contenir au moins un article. Utilisez l’annulation ou la suppression définitive depuis la liste des ventes.'
      );
      return;
    }
    setItems((prev) => prev.filter((_, idx) => idx !== index));
    setErrorMsg(null);
  };

  const openInlineReturn = (item: OrderItem, rowKey: string) => {
    if (returnTargetKey === rowKey) {
      setReturnTargetKey(null);
      return;
    }
    setReturnTargetKey(rowKey);
    setReturnDraftQty(1);
    setReturnDraftReason('Mauvaise taille');
    setReturnDraftAction('remboursement');
  };

  const confirmInlineReturn = (item: OrderItem, index: number) => {
    const qtyToReturn = Math.min(item.quantity, Math.max(1, Math.round(returnDraftQty || 1)));
    const remainingTotalItems = items.reduce((s, i) => s + i.quantity, 0) - qtyToReturn;
    if (remainingTotalItems <= 0) {
      setErrorMsg(
        'Impossible de retourner le dernier article sans article d’échange. Ajoutez d’abord un article d’échange ou annulez la vente.'
      );
      return;
    }

    setItems((prev) =>
      prev
        .map((it, idx) => {
          if (idx !== index) return it;
          const nextQty = it.quantity - qtyToReturn;
          if (nextQty <= 0) return null;
          return { ...it, quantity: nextQty, subtotal: nextQty * it.unitPrice };
        })
        .filter(Boolean) as OrderItem[]
    );

    setReturnsList((prev) => [
      ...prev,
      {
        id: `ret-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clothingId: item.clothingId,
        clothingName: item.clothingName,
        size: item.size || 'Unique',
        quantity: qtyToReturn,
        unitPrice: item.unitPrice,
        reason: returnDraftReason.trim() || 'Retour client',
        actionType: returnDraftAction,
      },
    ]);
    setReturnTargetKey(null);
    setErrorMsg(null);
  };

  const undoDraftReturn = (ret: ReturnItemState) => {
    setReturnsList((prev) => prev.filter((r) => r.id !== ret.id));
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.clothingId === ret.clothingId && (i.size || 'Unique') === ret.size
      );
      if (existingIdx >= 0) {
        return prev.map((i, idx) => {
          if (idx !== existingIdx) return i;
          const nextQty = i.quantity + ret.quantity;
          return { ...i, quantity: nextQty, subtotal: nextQty * i.unitPrice };
        });
      }
      const catalogMatch = clothes.find((c) => c.id === ret.clothingId);
      return [
        ...prev,
        {
          clothingId: ret.clothingId,
          clothingName: ret.clothingName,
          category: catalogMatch?.category || 'autres',
          size: ret.size,
          quantity: ret.quantity,
          unitPrice: ret.unitPrice,
          subtotal: ret.quantity * ret.unitPrice,
          imageUrl: resolveProductImage(catalogMatch?.imageUrl),
        },
      ];
    });
  };

  const handleAddCatalogItem = () => {
    const cloth = clothes.find((c) => c.id === selectedClothId);
    if (!cloth) return;
    const qty = Math.max(1, Math.round(selectedQty || 1));
    const sizeToUse =
      cloth.sizes && cloth.sizes.length > 0 ? selectedSize || cloth.sizes[0] : 'Unique';

    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.clothingId === cloth.id && (i.size || 'Unique') === sizeToUse
      );
      if (existingIdx >= 0) {
        return prev.map((i, idx) => {
          if (idx !== existingIdx) return i;
          const nextQty = i.quantity + qty;
          return { ...i, quantity: nextQty, subtotal: nextQty * i.unitPrice };
        });
      }
      return [
        ...prev,
        {
          clothingId: cloth.id,
          clothingName: cloth.name,
          category: cloth.category,
          size: sizeToUse,
          quantity: qty,
          unitPrice: cloth.price,
          subtotal: qty * cloth.price,
          imageUrl: cloth.imageUrl,
        },
      ];
    });
    setSelectedQty(1);
    setIsAddingItem(false);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!clientName.trim()) {
      setActiveTab('client');
      setErrorMsg('Le nom du client est obligatoire.');
      return;
    }

    if (items.length === 0) {
      setActiveTab('items');
      setErrorMsg('La vente doit contenir au moins un article.');
      return;
    }

    if (needsRegisterToSettle) {
      setActiveTab('payment');
      setErrorMsg(
        'La caisse est fermée. Ouvrez la caisse avant de passer cette vente en statut Soldé.'
      );
      return;
    }

    if (paymentNeedsAdjustment) {
      setActiveTab('payment');
      setErrorMsg(
        `La répartition du paiement mixte (${paymentValue.totalEntered.toLocaleString('fr-FR')} F) ne correspond pas au nouveau total (${newTotal.toLocaleString('fr-FR')} F).`
      );
      return;
    }

    const discountPayload: OrderDiscount | null =
      computedDiscountAmount > 0 && discountMode !== 'none'
        ? {
            type: discountMode,
            value: discountValue,
            amount: computedDiscountAmount,
            reason: discountReason.trim() || 'Remise appliquée',
            authorizedBy: currentUser.name,
          }
        : null;

    const selectedDriver = isDelivery
      ? deliveryDrivers.find((d) => d.id === deliveryDriverId)
      : undefined;

    const splitsToSend: PaymentSplit[] =
      newTotal > 0 ? paymentValue.payments : [];

    setIsSaving(true);
    try {
      const updated = await updateOrderFull(order.id, {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        isDelivery,
        deliveryAddress: isDelivery ? deliveryAddress.trim() : 'Retrait en boutique',
        deliveryDriverId: isDelivery ? deliveryDriverId : '',
        deliveryDriverName: isDelivery
          ? selectedDriver?.name ||
            (deliveryDriverId === order.deliveryDriverId ? order.deliveryDriverName || '' : '')
          : '',
        items,
        subtotalAmount,
        discount: discountPayload,
        totalAmount: newTotal,
        paymentMethod: paymentValue.paymentMethod,
        payments: splitsToSend,
        status,
        notes: notes.trim(),
        newReturns: returnsList.map(({ id: _id, ...rest }) => rest),
        refundPaymentMethod,
        modificationNote: modificationNote.trim() || undefined,
      });

      onOrderUpdated(updated);
      onClose();
    } catch (err: any) {
      const rawMsg = err?.message || 'Impossible d’enregistrer les modifications.';
      setErrorMsg(
        rawMsg.includes('permission-denied')
          ? 'Autorisation insuffisante pour cette modification comptable (réservé Propriétaire / Admin).'
          : rawMsg
      );
    } finally {
      setIsSaving(false);
    }
  };

  const initialSplits = getOrderPaymentSplits(order);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-order-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-3xl w-full my-auto shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="edit-order-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Modifier la vente · {order.invoiceNumber}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Créée le {order.createdAt} · {order.clientName}
                {order.updatedAt ? ` · Modifiée le ${order.updatedAt}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tab Navigation */}
        <div className="px-5 sm:px-6 pt-3 border-b border-slate-200 bg-white flex items-center gap-1 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('items')}
            className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'items'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Articles &amp; Retours</span>
            <span className="font-mono text-[11px] text-slate-400">
              ({items.reduce((s, i) => s + i.quantity, 0)})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('client')}
            className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'client'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Client &amp; Livraison</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('payment')}
            className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'payment'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Paiement &amp; Statut</span>
            {(paymentNeedsAdjustment || needsRegisterToSettle) && (
              <span className="w-2 h-2 rounded-full bg-rose-500" title="Action requise" />
            )}
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Inline error alert */}
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {isCancelledOrder && (
            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                Cette vente est <strong>annulée</strong> (stock déjà réintégré). Vous pouvez modifier les coordonnées client et les notes ; les articles et le paiement restent verrouillés.
              </span>
            </div>
          )}

          {/* TAB 1: ARTICLES & RETOURS */}
          <div className={activeTab === 'items' ? 'space-y-4' : 'hidden'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Lignes de la vente
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Les écarts de quantités ajustent automatiquement le stock disponible de la boutique.
                </p>
              </div>
              {!isCancelledOrder && (
                <button
                  type="button"
                  onClick={() => setIsAddingItem((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter un article</span>
                </button>
              )}
            </div>

            {/* Add catalog item drawer */}
            {isAddingItem && !isCancelledOrder && (
              <div className="p-4 rounded-xl border border-slate-300 bg-slate-50 space-y-3">
                <p className="font-bold text-slate-900 text-xs">
                  Ajouter un article du catalogue
                </p>
                {clothes.length === 0 ? (
                  <p className="text-slate-500 text-xs">Aucun article disponible dans le catalogue.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-6">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Article
                        </label>
                        <select
                          value={selectedClothId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedClothId(nextId);
                            const nextCloth = clothes.find((c) => c.id === nextId);
                            setSelectedSize(
                              nextCloth?.sizes && nextCloth.sizes.length > 0
                                ? nextCloth.sizes[0]
                                : 'Unique'
                            );
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        >
                          {clothes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} — {c.price.toLocaleString('fr-FR')} F (stock : {c.stock})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Taille
                        </label>
                        <select
                          value={selectedSize}
                          onChange={(e) => setSelectedSize(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        >
                          {(() => {
                            const sel = clothes.find((c) => c.id === selectedClothId);
                            const hasSizes = Boolean(sel?.sizes && sel.sizes.length > 0);
                            const list = hasSizes ? sel!.sizes : ['Unique'];
                            return list.map((sz) => {
                              const avail = hasSizes ? sel?.sizeStock?.[sz] : sel?.stock;
                              return (
                                <option key={sz} value={sz}>
                                  {sz === 'Unique' ? 'Taille unique' : `Taille ${sz}`}
                                  {typeof avail === 'number' ? ` (${avail} dispo)` : ''}
                                </option>
                              );
                            });
                          })()}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Qté
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={selectedQty}
                          onChange={(e) =>
                            setSelectedQty(Math.max(1, parseInt(e.target.value, 10) || 1))
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAddingItem(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 font-medium cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={handleAddCatalogItem}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        Ajouter à la vente
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Editable line items */}
            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const rowKey = getRowKey(item, idx);
                const catalogItem = clothes.find((c) => c.id === item.clothingId);
                const hasCatalogSizes = Boolean(
                  catalogItem?.sizes && catalogItem.sizes.length > 0
                );
                const sizeOptions = hasCatalogSizes
                  ? Array.from(new Set([...catalogItem!.sizes, item.size || 'Unique']))
                  : ['Unique'];
                const isReturningThis = returnTargetKey === rowKey;

                return (
                  <div
                    key={rowKey}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={resolveProductImage(item.imageUrl)}
                          alt={item.clothingName}
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                          }}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 truncate">{item.clothingName}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            {hasCatalogSizes && !isCancelledOrder ? (
                              <select
                                value={item.size || 'Unique'}
                                onChange={(e) => updateItemAt(idx, { size: e.target.value })}
                                aria-label="Taille"
                                className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-800"
                              >
                                {sizeOptions.map((sz) => (
                                  <option key={sz} value={sz}>
                                    {sz === 'Unique' ? 'Taille unique' : `Taille ${sz}`}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                {item.size === 'Unique' || !item.size
                                  ? 'Taille unique'
                                  : `Taille ${item.size}`}
                              </span>
                            )}

                            <div className="inline-flex items-center gap-1">
                              <span className="text-[11px] text-slate-400">PU :</span>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                disabled={isCancelledOrder}
                                value={item.unitPrice}
                                onChange={(e) =>
                                  updateItemAt(idx, {
                                    unitPrice: Math.max(0, parseInt(e.target.value, 10) || 0),
                                  })
                                }
                                aria-label="Prix unitaire FCFA"
                                className="w-24 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:opacity-60"
                              />
                              <span className="text-[10px] text-slate-400">F</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        {/* Quantity stepper */}
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                          <button
                            type="button"
                            disabled={isCancelledOrder || item.quantity <= 1}
                            onClick={() => updateItemAt(idx, { quantity: item.quantity - 1 })}
                            aria-label="Diminuer quantité"
                            className="px-2 py-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            disabled={isCancelledOrder}
                            value={item.quantity}
                            onChange={(e) =>
                              updateItemAt(idx, {
                                quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            aria-label="Quantité"
                            className="w-10 text-center bg-white py-1 text-xs font-mono font-bold tabular-nums text-slate-900 border-x border-slate-200 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isCancelledOrder}
                            onClick={() => updateItemAt(idx, { quantity: item.quantity + 1 })}
                            aria-label="Augmenter quantité"
                            className="px-2 py-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <span className="w-24 text-right font-mono font-bold tabular-nums text-slate-900 text-xs">
                          {(item.quantity * item.unitPrice).toLocaleString('fr-FR')} F
                        </span>

                        {!isCancelledOrder && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openInlineReturn(item, rowKey)}
                              className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                isReturningThis
                                  ? 'border-amber-500 bg-amber-100 text-amber-950'
                                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              }`}
                              title="Enregistrer un retour client tracé"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span className="hidden md:inline">Retour</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => removeItemAt(idx)}
                              disabled={items.length <= 1}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-35 transition-colors cursor-pointer"
                              title={
                                items.length <= 1
                                  ? 'Au moins un article requis'
                                  : 'Retirer cette ligne'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Return Panel (replaces window.prompt) */}
                    {isReturningThis && !isCancelledOrder && (
                      <div className="px-3 py-3 bg-amber-50/70 border-t border-amber-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-950 text-[11px]">
                            Enregistrer un retour client — {item.clothingName}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReturnTargetKey(null)}
                            className="text-amber-700 hover:text-amber-950 text-[11px] font-semibold cursor-pointer"
                          >
                            Fermer
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                              Qté retour
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={item.quantity}
                              value={returnDraftQty}
                              onChange={(e) =>
                                setReturnDraftQty(
                                  Math.min(
                                    item.quantity,
                                    Math.max(1, parseInt(e.target.value, 10) || 1)
                                  )
                                )
                              }
                              className="w-full px-2 py-1.5 rounded-lg border border-amber-300 bg-white font-mono tabular-nums text-xs"
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                              Type d’action
                            </label>
                            <select
                              value={returnDraftAction}
                              onChange={(e) =>
                                setReturnDraftAction(
                                  e.target.value as 'remboursement' | 'echange' | 'avoir'
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-medium"
                            >
                              <option value="remboursement">Remboursement</option>
                              <option value="echange">Échange</option>
                              <option value="avoir">Avoir boutique</option>
                            </select>
                          </div>

                          <div className="sm:col-span-6">
                            <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                              Motif du retour
                            </label>
                            <input
                              type="text"
                              value={returnDraftReason}
                              onChange={(e) => setReturnDraftReason(e.target.value)}
                              placeholder="Ex: Mauvaise taille"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1">
                            {RETURN_REASON_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setReturnDraftReason(preset)}
                                className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                                  returnDraftReason === preset
                                    ? 'border-amber-700 bg-amber-700 text-white'
                                    : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => confirmInlineReturn(item, idx)}
                            className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Valider le retour (-{returnDraftQty})
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Discount section */}
            {!isCancelledOrder && (
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-slate-500" />
                    Remise commerciale
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                    {(
                      [
                        { id: 'none', label: 'Aucune' },
                        { id: 'fixed', label: 'Fixe (F)' },
                        { id: 'percentage', label: 'Pourcentage (%)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDiscountMode(opt.id);
                          if (opt.id === 'none') {
                            setDiscountValue(0);
                            setDiscountReason('');
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          discountMode === opt.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {discountMode !== 'none' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] text-slate-600 mb-1">
                        {discountMode === 'percentage' ? 'Pourcentage (%)' : 'Montant (FCFA)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={discountMode === 'percentage' ? 100 : subtotalAmount}
                        value={discountValue || ''}
                        onChange={(e) =>
                          setDiscountValue(Math.max(0, Number(e.target.value) || 0))
                        }
                        placeholder={discountMode === 'percentage' ? '10' : '5000'}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono tabular-nums text-xs text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] text-slate-600 mb-1">Motif</label>
                      <input
                        type="text"
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        placeholder="Ex: Cliente fidèle"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-3 flex flex-col justify-end">
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-bold tabular-nums text-right">
                        -{computedDiscountAmount.toLocaleString('fr-FR')} F
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Pending returns list */}
            {returnsList.length > 0 && (
              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-amber-950">
                    Retours en attente de validation ({returnsList.length})
                  </h4>
                  <span className="font-mono font-bold tabular-nums text-amber-900">
                    -{totalReturnedValue.toLocaleString('fr-FR')} F
                  </span>
                </div>
                <div className="divide-y divide-amber-200/70">
                  {returnsList.map((ret) => (
                    <div
                      key={ret.id}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {ret.quantity}x {ret.clothingName} ({ret.size})
                        </p>
                        <p className="text-[11px] text-amber-900">
                          {ret.reason} · <span className="capitalize font-semibold">{ret.actionType}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold tabular-nums text-amber-950">
                          -{(ret.quantity * ret.unitPrice).toLocaleString('fr-FR')} F
                        </span>
                        <button
                          type="button"
                          onClick={() => undoDraftReturn(ret)}
                          className="p-1 rounded border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 cursor-pointer"
                          title="Annuler ce retour"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Historical returns (if any) */}
            {order.returnsHistory && order.returnsHistory.length > 0 && (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Retours déjà enregistrés ({order.returnsHistory.length})
                </p>
                {order.returnsHistory.map((r) => (
                  <p key={r.id} className="text-[11px] text-slate-600">
                    <span className="font-mono text-slate-400">{r.date}</span> ·{' '}
                    <strong>
                      {r.quantity}x {r.clothingName} ({r.size})
                    </strong>{' '}
                    — {r.reason} ({r.actionType})
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* TAB 2: CLIENT & LIVRAISON */}
          <div className={activeTab === 'client' ? 'space-y-4' : 'hidden'}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nom du client <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: Aminata Diallo"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Téléphone
                </label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="Ex: 77 123 45 67"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                Mode de remise
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsDelivery(false)}
                  className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    !isDelivery
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <div>
                    <p className="font-bold text-xs">Retrait boutique</p>
                    <p className={`text-[11px] ${!isDelivery ? 'text-slate-300' : 'text-slate-500'}`}>
                      Remise directe au comptoir
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setIsDelivery(true)}
                  className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isDelivery
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Bike className="w-4 h-4 shrink-0" />
                  <div>
                    <p className="font-bold text-xs">Livraison</p>
                    <p className={`text-[11px] ${isDelivery ? 'text-slate-300' : 'text-slate-500'}`}>
                      Expédition à l’adresse client
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {isDelivery && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Adresse de livraison
                  </label>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Quartier, rue, repère..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Livreur assigné
                  </label>
                  <select
                    value={deliveryDriverId}
                    onChange={(e) => setDeliveryDriverId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="">Non assigné</option>
                    {deliveryDrivers.map((driver) => (
                      <option key={driver.id} value={driver.id}>
                        {driver.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Notes / remarques sur la facture
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instructions de livraison, préférence client, commentaire interne..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 resize-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Motif de la modification (journal d’audit — optionnel)
              </label>
              <input
                type="text"
                value={modificationNote}
                onChange={(e) => setModificationNote(e.target.value)}
                placeholder="Ex: Correction numéro téléphone, échange de taille 40 → 42"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {/* TAB 3: PAIEMENT & STATUT (always mounted so SplitPaymentSelector stays synced with newTotal) */}
          <div className={activeTab === 'payment' ? 'space-y-4' : 'hidden'}>
            {!isCancelledOrder && (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Statut de la vente
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={order.status === 'livre_paye' && !isOwnerOrAdmin}
                      onClick={() => setStatus('en_cours')}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                        status === 'en_cours'
                          ? 'border-amber-600 bg-amber-50 text-amber-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <p className="font-bold text-xs">En cours (en attente)</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Paiement non encore encaissé
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStatus('livre_paye')}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        status === 'livre_paye'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <p className="font-bold text-xs">Soldée (encaissée)</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Inscrite en comptabilité &amp; caisse
                      </p>
                    </button>
                  </div>
                </div>

                {needsRegisterToSettle && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Caisse fermée :</strong> ouvrez la caisse du jour avant de passer cette commande en statut <strong>Soldée</strong>.
                      </span>
                    </div>
                    {onRequestOpenCashRegister && (
                      <button
                        type="button"
                        onClick={onRequestOpenCashRegister}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0 cursor-pointer"
                      >
                        Ouvrir la caisse
                      </button>
                    )}
                  </div>
                )}

                {order.status === 'livre_paye' && !isOwnerOrAdmin && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-[11px]">
                    Seuls le <strong>Propriétaire</strong> ou un <strong>Administrateur</strong> peuvent réécrire le montant ou les modes de paiement d’une vente déjà soldée (hors retour client avec remboursement).
                  </div>
                )}

                <SplitPaymentSelector
                  key={order.id}
                  totalAmount={newTotal}
                  initialMethod={order.paymentMethod}
                  initialPayments={initialSplits}
                  onChange={handlePaymentChange}
                  disabled={isCancelledOrder}
                  label="Mode et répartition du paiement"
                />

                {order.status === 'livre_paye' &&
                  status === 'livre_paye' &&
                  hasFormalRefund &&
                  netDifference < 0 && (
                    <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-950">
                          Canal du remboursement retour
                        </span>
                        <span className="font-mono font-bold tabular-nums text-rose-700">
                          {Math.abs(netDifference).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900">
                        Une écriture comptable de remboursement sera ajoutée automatiquement sans supprimer l’encaissement initial.
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'cash', label: 'Espèces' },
                            { id: 'wave', label: 'Wave' },
                            { id: 'orange_money', label: 'Orange Money' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setRefundPaymentMethod(m.id)}
                            className={`py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              refundPaymentMethod === m.id
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-amber-200 bg-white text-slate-700 hover:bg-amber-100'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </>
            )}

            {/* Financial delta summary */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between text-slate-600">
                <span>Ancien total facture</span>
                <span className="font-mono tabular-nums font-semibold">
                  {originalTotal.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Sous-total articles</span>
                <span className="font-mono tabular-nums">
                  {subtotalAmount.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
              {computedDiscountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>Remise</span>
                  <span className="font-mono tabular-nums font-semibold">
                    -{computedDiscountAmount.toLocaleString('fr-FR')} FCFA
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-slate-900 font-bold text-sm">
                <span>Nouveau total net</span>
                <span className="font-mono tabular-nums">
                  {newTotal.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
              {netDifference !== 0 && (
                <div
                  className={`flex items-center justify-between text-xs font-bold ${
                    netDifference > 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  <span>Écart par rapport à l’original</span>
                  <span className="font-mono tabular-nums">
                    {netDifference > 0 ? '+' : ''}
                    {netDifference.toLocaleString('fr-FR')} FCFA
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Nouveau Total Net
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900">
                {newTotal.toLocaleString('fr-FR')} FCFA
              </span>
              {netDifference !== 0 && (
                <span
                  className={`text-xs font-mono font-bold tabular-nums ${
                    netDifference > 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  ({netDifference > 0 ? '+' : ''}
                  {netDifference.toLocaleString('fr-FR')} F)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enregistrement...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Enregistrer</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
