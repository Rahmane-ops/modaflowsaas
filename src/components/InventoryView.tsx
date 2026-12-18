import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { 
  Plus, 
  AlertTriangle, 
  Search, 
  Edit3,
  Check,
  CheckCircle2,
  Lock,
  X,
  Hash,
  Boxes,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ArrowRightLeft,
  Pencil,
} from 'lucide-react';
import { ClothingCategory, ClothingItem, StockMovementType } from '../types';
import {
  DEFAULT_PRODUCT_IMAGE,
  formatCategoryLabel,
  hasCostPrice,
  normalizeCategorySlug,
  resolveProductImage,
} from '../utils/categoryUtils';
import { ArticleDiagnosticRow } from '../utils/inventoryDiagnosticUtils';

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  initial_stock: 'Stock initial',
  manual_adjustment: 'Ajustement manuel',
  sale_deduction: 'Vente',
  order_modification: 'Modif. commande',
  order_return: 'Retour client',
  order_cancellation: 'Annulation vente',
  order_deletion_restock: 'Suppression vente',
  diagnostic_correction: 'Correction diagnostic',
};

interface InventoryViewProps {
  onOpenNewProduct: () => void;
  onEditProduct: (item: ClothingItem) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  onOpenNewProduct,
  onEditProduct,
}) => {
  const {
    clothes,
    stockMovements,
    inventoryDiagnosticReport,
    autoFixInventoryDivergences,
    availableCategories,
    adjustStock,
    updateClothingItem,
    deleteClothingItem,
    currentUser,
    currentBoutique,
    storeMembers,
    hasPermission,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ClothingCategory>('tous');
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [customStockValue, setCustomStockValue] = useState<number>(0);

  // Diagnostic inventory state
  const [showDiagnosticPanel, setShowDiagnosticPanel] = useState(false);
  const [diagFilter, setDiagFilter] = useState<'all' | 'anomalies' | 'ok'>('anomalies');
  const [diagSearch, setDiagSearch] = useState('');
  const [expandedDiagIds, setExpandedDiagIds] = useState<Record<string, boolean>>({});
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [fixingClothingId, setFixingClothingId] = useState<string | null>(null);

  useEffect(() => {
    if (
      selectedCategory !== 'tous' &&
      !availableCategories.some((c) => c.slug === selectedCategory)
    ) {
      setSelectedCategory('tous');
    }
  }, [availableCategories, selectedCategory]);

  const cleanEmail = (currentUser.email || '').trim().toLowerCase();
  const memberRecord = storeMembers.find(
    (m) =>
      m.storeId === currentBoutique.id &&
      (m.userId === currentUser.id || (m.email && m.email.trim().toLowerCase() === cleanEmail))
  );
  const isMemberActive = !(memberRecord && memberRecord.status !== 'active');
  const effectiveRole = memberRecord ? memberRecord.role : currentUser.role;

  const canCreate = hasPermission('products.create');
  const canEditProduct =
    isMemberActive &&
    (hasPermission('products.update') ||
      ['owner', 'admin', 'manager', 'stock_manager'].includes(effectiveRole));
  const canAdjustStock = hasPermission('inventory.adjust') || hasPermission('inventory.receive');
  const canDeleteProduct =
    isMemberActive &&
    hasPermission('products.delete') &&
    ['owner', 'admin', 'manager'].includes(effectiveRole);
  const canViewFinancials = hasPermission('reports.financial');

  const lowStockItems = clothes.filter((c) => c.stock <= c.minStockAlert);
  const totalStockCount = clothes.reduce((sum, c) => sum + c.stock, 0);
  const totalStockValue = clothes.reduce((sum, c) => sum + c.stock * c.price, 0);

  const filteredClothes = clothes.filter((item) => {
    if (
      selectedCategory !== 'tous' &&
      item.category !== selectedCategory &&
      normalizeCategorySlug(item.category) !== selectedCategory
    ) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const catLabel = formatCategoryLabel(item.category, availableCategories).toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        catLabel.includes(q)
      );
    }
    return true;
  });

  const handleStartEditStock = (item: ClothingItem) => {
    if (!canAdjustStock) return;
    setEditingStockId(item.id);
    setCustomStockValue(item.stock);
  };

  const handleSaveStock = (item: ClothingItem) => {
    if (!canAdjustStock) return;
    const delta = customStockValue - item.stock;
    adjustStock(item.id, delta);
    setEditingStockId(null);
  };

  // Size & global stock management modal state
  const [sizeModalItem, setSizeModalItem] = useState<ClothingItem | null>(null);
  const [sizeModalMode, setSizeModalMode] = useState<'simple' | 'sizes'>('simple');
  const [modalSimpleStock, setModalSimpleStock] = useState<number>(0);
  const [modalSizeStock, setModalSizeStock] = useState<Record<string, number>>({});
  const [modalSizes, setModalSizes] = useState<string[]>([]);
  const [newModalSize, setNewModalSize] = useState('');
  const [isSavingSizeStock, setIsSavingSizeStock] = useState(false);
  const [sizeModalError, setSizeModalError] = useState<string | null>(null);

  const handleOpenSizeModal = (item: ClothingItem) => {
    setSizeModalItem(item);
    setSizeModalError(null);
    const hasDefinedSizes = Array.isArray(item.sizes) && item.sizes.length > 0;
    setSizeModalMode(hasDefinedSizes ? 'sizes' : 'simple');
    setModalSimpleStock(Math.max(0, Number(item.stock) || 0));
    if (hasDefinedSizes) {
      setModalSizes(item.sizes);
      const initialMap: Record<string, number> = {};
      item.sizes.forEach((sz) => {
        initialMap[sz] =
          item.sizeStock?.[sz] ?? Math.max(0, Math.floor(item.stock / item.sizes.length));
      });
      setModalSizeStock(initialMap);
    } else {
      setModalSizes([]);
      setModalSizeStock({});
    }
  };

  const handleModalSizeQtyChange = (size: string, qty: number) => {
    setModalSizeStock((prev) => ({
      ...prev,
      [size]: Math.max(0, qty),
    }));
  };

  const handleModalAddSize = () => {
    const clean = newModalSize.trim().replace(/^T\./i, '');
    if (!clean) return;
    setSizeModalError(null);
    if (!modalSizes.includes(clean)) {
      const updatedSizes = [...modalSizes, clean].sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
      setModalSizes(updatedSizes);
      setModalSizeStock((prev) => ({ ...prev, [clean]: 2 }));
    }
    setNewModalSize('');
  };

  const handleModalRemoveSize = (size: string) => {
    const updatedSizes = modalSizes.filter((s) => s !== size);
    setModalSizes(updatedSizes);
    const updatedMap = { ...modalSizeStock };
    delete updatedMap[size];
    setModalSizeStock(updatedMap);
  };

  const handleSaveModalSizeStock = async () => {
    if (!sizeModalItem) return;
    setSizeModalError(null);
    setIsSavingSizeStock(true);
    try {
      if (sizeModalMode === 'simple' || modalSizes.length === 0) {
        const cleanStock = Math.max(0, Number(modalSimpleStock) || 0);
        await updateClothingItem(sizeModalItem.id, {
          sizes: [],
          sizeStock: undefined,
          stock: cleanStock,
        });
      } else {
        const newTotalStock = modalSizes.reduce(
          (sum, sz) => sum + Math.max(0, Number(modalSizeStock[sz]) || 0),
          0
        );
        await updateClothingItem(sizeModalItem.id, {
          sizes: modalSizes,
          sizeStock: modalSizeStock,
          stock: newTotalStock,
        });
      }
      setSizeModalItem(null);
    } catch (err: any) {
      setSizeModalError(`Erreur lors de l'enregistrement : ${err.message || err}`);
    } finally {
      setIsSavingSizeStock(false);
    }
  };

  // Delete product confirmation modal & feedback state
  const [itemToDelete, setItemToDelete] = useState<ClothingItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!itemToDelete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setItemToDelete(null);
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [itemToDelete, isDeleting]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setActionToast({ type, message });
    setTimeout(() => {
      setActionToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const handleRequestDelete = (item: ClothingItem) => {
    if (!canDeleteProduct) return;
    setDeleteError(null);
    setItemToDelete(item);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete || !canDeleteProduct || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const deletedName = itemToDelete.name;
      const deletedSku = itemToDelete.sku;
      await deleteClothingItem(itemToDelete.id);
      if (editingStockId === itemToDelete.id) {
        setEditingStockId(null);
      }
      if (sizeModalItem?.id === itemToDelete.id) {
        setSizeModalItem(null);
      }
      setItemToDelete(null);
      showToast('success', `L'article « ${deletedName} » (${deletedSku}) a été supprimé du stock et journalisé dans l'audit.`);
    } catch (err: any) {
      let friendlyMsg = "Impossible de supprimer cet article pour le moment. Veuillez vérifier votre connexion ou vos permissions.";
      const rawMsg = err?.message || '';
      if (rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('Missing or insufficient permissions')) {
        friendlyMsg = "Accès refusé : seuls le Propriétaire, l'Administrateur ou le Gérant peuvent supprimer un article du stock.";
      } else if (rawMsg.includes('network') || rawMsg.includes('offline')) {
        friendlyMsg = "Connexion réseau indisponible. Vérifiez votre connexion Internet puis réessayez.";
      }
      setDeleteError(friendlyMsg);
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredDiagRows = useMemo(() => {
    return inventoryDiagnosticReport.rows.filter((row) => {
      if (diagFilter === 'anomalies' && row.status === 'ok') return false;
      if (diagFilter === 'ok' && row.status !== 'ok') return false;
      if (diagSearch.trim()) {
        const q = diagSearch.toLowerCase();
        return (
          row.clothingName.toLowerCase().includes(q) ||
          row.sku.toLowerCase().includes(q) ||
          row.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [inventoryDiagnosticReport.rows, diagFilter, diagSearch]);

  const toggleDiagExpand = (clothingId: string) => {
    setExpandedDiagIds((prev) => ({
      ...prev,
      [clothingId]: !prev[clothingId],
    }));
  };

  const handleAutoFixAll = async () => {
    if (!canAdjustStock || isAutoFixing) return;
    setIsAutoFixing(true);
    try {
      const res = await autoFixInventoryDivergences({
        alignMode: 'align_ledger_to_physical',
      });
      if (res.fixedArticlesCount === 0 && res.createdMovementsCount === 0) {
        showToast('success', 'Aucune divergence résiduelle à corriger : inventaire déjà aligné.');
      } else {
        showToast(
          'success',
          `Correction terminée : ${res.fixedArticlesCount} article(s) traité(s), ${res.fixedSizesCount} répartition(s) taille alignée(s) et ${res.createdMovementsCount} mouvement(s) enregistré(s).`
        );
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Impossible d’appliquer la correction automatique.');
    } finally {
      setIsAutoFixing(false);
    }
  };

  const handleAutoFixArticle = async (
    row: ArticleDiagnosticRow,
    alignMode: 'align_ledger_to_physical' | 'align_physical_to_ledger' = 'align_ledger_to_physical'
  ) => {
    if (!canAdjustStock || fixingClothingId || isAutoFixing) return;
    setFixingClothingId(row.clothingId);
    try {
      const res = await autoFixInventoryDivergences({
        targetClothingIds: [row.clothingId],
        alignMode,
      });
      showToast(
        'success',
        `« ${row.clothingName} » corrigé (${res.createdMovementsCount} mouvement(s) créé(s)${
          res.fixedSizesCount > 0 ? ', tailles alignées' : ''
        }).`
      );
    } catch (err: any) {
      showToast('error', err?.message || `Échec de correction pour « ${row.clothingName} ».`);
    } finally {
      setFixingClothingId(null);
    }
  };

  return (
    <div className="pb-24 lg:pb-12 space-y-6">
      {/* Feedback Toast */}
      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-20 right-4 z-50 max-w-md px-4 py-3 rounded-xl shadow-lg border flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-top-2 ${
            actionToast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {actionToast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="flex-1">{actionToast.message}</span>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            className="p-1 rounded-lg hover:bg-black/5 text-current cursor-pointer"
            aria-label="Fermer la notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Stocks & Inventaire
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Mise à jour en temps réel des stocks à chaque vente en caisse et livraison.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setShowDiagnosticPanel((prev) => {
                const next = !prev;
                if (next && !inventoryDiagnosticReport.hasDiscrepancy) {
                  setDiagFilter('all');
                } else if (next && inventoryDiagnosticReport.hasDiscrepancy) {
                  setDiagFilter('anomalies');
                }
                return next;
              });
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              inventoryDiagnosticReport.hasDiscrepancy
                ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                : showDiagnosticPanel
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {inventoryDiagnosticReport.hasDiscrepancy ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>
              {inventoryDiagnosticReport.hasDiscrepancy
                ? `Diagnostic stock (${inventoryDiagnosticReport.affectedArticlesCount})`
                : 'Diagnostic stock'}
            </span>
          </button>

          {/* Level 2 : Bouton Nouveau vêtement masqué si l'utilisateur n'a pas products.create */}
          {canCreate && (
            <button
              onClick={onOpenNewProduct}
              className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-all active:scale-98 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau vêtement</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-xs font-medium text-slate-600">
            Pièces en stock
          </span>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {totalStockCount}{' '}
            <span className="text-xs font-normal text-slate-600">vêtements</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-1">
            Sur {clothes.length} modèles au catalogue
          </p>
        </div>

        {/* Valeur financière du stock protégée : accessible uniquement si reports.financial */}
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">
              Valeur du stock
            </span>
            {!canViewFinancials && (
              <span className="text-[10px] text-amber-600 font-semibold flex items-center gap-1">
                <Lock className="w-3 h-3" /> Réservé finances
              </span>
            )}
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {canViewFinancials ? (
              <>
                {totalStockValue.toLocaleString('fr-FR')}{' '}
                <span className="text-xs font-normal text-slate-600">FCFA</span>
              </>
            ) : (
              <span className="text-slate-400 font-mono text-xl">•••••• FCFA</span>
            )}
          </p>
          <p className="text-[11px] text-slate-600 mt-1">
            {canViewFinancials ? 'Évaluée au prix de vente boutique' : 'Donnée confidentielle restreinte'}
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-xs font-medium text-slate-600">
            Alertes réassortiment
          </span>
          <p className={`text-2xl font-bold mt-1 tabular-nums ${
            lowStockItems.length > 0 ? 'text-amber-600' : 'text-emerald-600'
          }`}>
            {lowStockItems.length}
          </p>
          <p className="text-[11px] text-slate-600 mt-1">
            {lowStockItems.length > 0 ? 'Articles sous le seuil d’alerte' : 'Tous les stocks sont optimaux'}
          </p>
        </div>
      </div>

      {/* Low stock alert banner */}
      {lowStockItems.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-amber-900">
              Attention : {lowStockItems.length} article(s) nécessitent un réapprovisionnement
            </p>
            <p className="text-amber-700 mt-0.5">
              {lowStockItems
                .map((i) => `${i.name} (${i.stock} restant${i.stock > 1 ? 's' : ''})`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Diagnostic Discrepancy Alert Strip (when panel collapsed) */}
      {inventoryDiagnosticReport.hasDiscrepancy && !showDiagnosticPanel && (
        <div className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-xs">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-rose-900">
                Divergences détectées sur {inventoryDiagnosticReport.affectedArticlesCount} article(s) ({inventoryDiagnosticReport.totalAnomaliesCount} anomalie(s))
              </p>
              <p className="text-rose-800 mt-0.5">
                Écarts relevés entre mouvements de stock, ventes validées, retours clients ou répartition par tailles.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDiagFilter('anomalies');
                setShowDiagnosticPanel(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-800 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
            >
              Voir le rapport
            </button>
            {canAdjustStock && (
              <button
                type="button"
                disabled={isAutoFixing}
                onClick={handleAutoFixAll}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{isAutoFixing ? 'Correction...' : 'Corriger tout'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Full Inventory Diagnostic Report Panel */}
      {showDiagnosticPanel && (
        <section
          aria-label="Rapport de diagnostic inventaire"
          className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs"
        >
          {/* Panel Header */}
          <div className="px-4 py-4 sm:px-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  inventoryDiagnosticReport.hasDiscrepancy
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                }`}
              >
                {inventoryDiagnosticReport.hasDiscrepancy ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Rapport de diagnostic &amp; cohérence inventaire
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Vérification croisée en temps réel : stock catalogue &amp; tailles ↔ ventes validées ↔ retours clients ↔ mouvements de stock.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {inventoryDiagnosticReport.hasDiscrepancy && canAdjustStock ? (
                <button
                  type="button"
                  disabled={isAutoFixing || Boolean(fixingClothingId)}
                  onClick={handleAutoFixAll}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isAutoFixing ? 'animate-spin' : ''}`} />
                  <span>
                    {isAutoFixing
                      ? 'Correction en cours...'
                      : `Corriger automatiquement (${inventoryDiagnosticReport.affectedArticlesCount})`}
                  </span>
                </button>
              ) : !inventoryDiagnosticReport.hasDiscrepancy ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Cohérence 100% vérifiée
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => setShowDiagnosticPanel(false)}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60">
            <div className="p-3.5 sm:px-4">
              <p className="text-[11px] font-medium text-slate-600">Articles contrôlés</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {inventoryDiagnosticReport.checkedArticlesCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {inventoryDiagnosticReport.healthyArticlesCount} conforme(s)
              </p>
            </div>
            <div className="p-3.5 sm:px-4">
              <p className="text-[11px] font-medium text-slate-600">Ventes validées</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {inventoryDiagnosticReport.validatedSalesItemsCount}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">pcs</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Commandes soldées &amp; livrées
              </p>
            </div>
            <div className="p-3.5 sm:px-4">
              <p className="text-[11px] font-medium text-slate-600">Retours articles</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {inventoryDiagnosticReport.returnedItemsCount}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">pcs</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Réintégrations enregistrées
              </p>
            </div>
            <div className="p-3.5 sm:px-4">
              <p className="text-[11px] font-medium text-slate-600">Mouvements tracés</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {inventoryDiagnosticReport.recordedMovementsCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Entrées, sorties &amp; ajustements
              </p>
            </div>
            <div className="p-3.5 sm:px-4 col-span-2 lg:col-span-1">
              <p className="text-[11px] font-medium text-slate-600">Divergences détectées</p>
              <p
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                  inventoryDiagnosticReport.totalAnomaliesCount > 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {inventoryDiagnosticReport.totalAnomaliesCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {inventoryDiagnosticReport.sizeMismatchesCount} taille(s) ·{' '}
                {inventoryDiagnosticReport.saleReturnMismatchesCount} vente/retour ·{' '}
                {inventoryDiagnosticReport.ledgerMismatchesCount} solde(s)
              </p>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
              <button
                type="button"
                onClick={() => setDiagFilter('anomalies')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  diagFilter === 'anomalies'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Divergences ({inventoryDiagnosticReport.affectedArticlesCount})
              </button>
              <button
                type="button"
                onClick={() => setDiagFilter('all')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  diagFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tous ({inventoryDiagnosticReport.checkedArticlesCount})
              </button>
              <button
                type="button"
                onClick={() => setDiagFilter('ok')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  diagFilter === 'ok'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Conformes ({inventoryDiagnosticReport.healthyArticlesCount})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={diagSearch}
                onChange={(e) => setDiagSearch(e.target.value)}
                placeholder="Filtrer un article ou SKU..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {/* Diagnostic Matrix Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200">
                  <th className="py-2.5 px-4">Article</th>
                  <th className="py-2.5 px-3 text-right">Stock actuel</th>
                  <th className="py-2.5 px-3 text-right">Ventes validées</th>
                  <th className="py-2.5 px-3 text-right">Retours</th>
                  <th className="py-2.5 px-3 text-right">Mouvements (E / S / Solde)</th>
                  <th className="py-2.5 px-3">Diagnostic</th>
                  {canAdjustStock && <th className="py-2.5 px-4 text-right">Correction</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDiagRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canAdjustStock ? 7 : 6}
                      className="py-8 px-4 text-center text-xs text-slate-500"
                    >
                      {diagFilter === 'anomalies' && !inventoryDiagnosticReport.hasDiscrepancy
                        ? 'Aucune divergence détectée : tous les stocks, ventes validées, retours et mouvements sont parfaitement cohérents.'
                        : 'Aucun article trouvé pour ce filtre.'}
                    </td>
                  </tr>
                ) : (
                  filteredDiagRows.map((row) => {
                    const isExpanded = Boolean(expandedDiagIds[row.clothingId]);
                    const articleMovements = stockMovements
                      .filter((m) => m.clothingId === row.clothingId)
                      .slice(0, 6);
                    const isRowFixing = fixingClothingId === row.clothingId;
                    const canAlignPhysicalToLedger =
                      row.hasInitialStockMovement &&
                      row.ledgerGap !== 0 &&
                      row.expectedStockAfterSync >= 0;

                    return (
                      <React.Fragment key={row.clothingId}>
                        <tr className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={() => toggleDiagExpand(row.clothingId)}
                              className="flex items-start gap-2 text-left cursor-pointer group"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                              )}
                              <div>
                                <p className="font-semibold text-slate-900 group-hover:text-blue-700">
                                  {row.clothingName}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400">
                                  {row.sku} · {formatCategoryLabel(row.category, availableCategories)}
                                </p>
                              </div>
                            </button>
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <span className="font-bold text-slate-900">{row.recordedStock}</span>
                            {row.hasSizes && (
                              <span
                                className={`block text-[10px] ${
                                  row.sizeGap !== 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'
                                }`}
                              >
                                Tailles : {row.sizeStockTotal}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            <span>{row.validatedSoldQty}</span>
                            {row.pendingReservedQty > 0 && (
                              <span className="block text-[10px] text-amber-700">
                                +{row.pendingReservedQty} en cours
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {row.totalReturnedQty}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <span className="text-emerald-700">+{row.movementsInQty}</span>
                            <span className="text-slate-400"> / </span>
                            <span className="text-rose-700">-{row.movementsOutQty}</span>
                            <span className="text-slate-400"> = </span>
                            <span className="font-bold text-slate-900">{row.movementsNetStock}</span>
                            <span className="block text-[10px] text-slate-400">
                              {row.movementsCount} mvt(s)
                            </span>
                          </td>

                          <td className="py-2.5 px-3">
                            {row.status === 'ok' ? (
                              <span className="text-xs font-semibold text-emerald-700">
                                Conforme
                              </span>
                            ) : (
                              <div>
                                <span
                                  className={`text-xs font-semibold ${
                                    row.status === 'critical' ? 'text-rose-700' : 'text-amber-700'
                                  }`}
                                >
                                  {row.anomalies.length} anomalie(s)
                                  {row.ledgerGap !== 0
                                    ? ` · Écart ${row.ledgerGap > 0 ? '+' : ''}${row.ledgerGap}`
                                    : ''}
                                </span>
                                <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                                  {row.anomalies[0]?.title}
                                </p>
                              </div>
                            )}
                          </td>

                          {canAdjustStock && (
                            <td className="py-2.5 px-4 text-right">
                              {row.status !== 'ok' ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isAutoFixing || isRowFixing}
                                    onClick={() =>
                                      handleAutoFixArticle(row, 'align_ledger_to_physical')
                                    }
                                    className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    title="Synchroniser les mouvements et aligner le stock avec les tailles"
                                  >
                                    {isRowFixing ? '...' : 'Corriger'}
                                  </button>
                                  {canAlignPhysicalToLedger && (
                                    <button
                                      type="button"
                                      disabled={isAutoFixing || isRowFixing}
                                      onClick={() =>
                                        handleAutoFixArticle(row, 'align_physical_to_ledger')
                                      }
                                      className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      title={`Mettre le stock physique à ${row.expectedStockAfterSync} pièce(s) selon le solde des mouvements`}
                                    >
                                      <ArrowRightLeft className="w-3 h-3" />
                                      <span className="font-mono tabular-nums">
                                        → {row.expectedStockAfterSync}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                          )}
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={canAdjustStock ? 7 : 6} className="px-6 py-3 border-t border-slate-200">
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                    Détail des contrôles ({row.anomalies.length})
                                  </p>
                                  {row.anomalies.length === 0 ? (
                                    <p className="text-slate-600">
                                      Toutes les vérifications sont validées pour cet article.
                                    </p>
                                  ) : (
                                    <ul className="space-y-1.5">
                                      {row.anomalies.map((anom) => (
                                        <li
                                          key={anom.id}
                                          className="py-1.5 px-2.5 rounded-lg bg-white border border-slate-200"
                                        >
                                          <p
                                            className={`font-semibold ${
                                              anom.severity === 'critical'
                                                ? 'text-rose-700'
                                                : 'text-amber-700'
                                            }`}
                                          >
                                            {anom.title}
                                          </p>
                                          <p className="text-[11px] text-slate-600 mt-0.5">
                                            {anom.description}
                                          </p>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>

                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                    Derniers mouvements enregistrés ({articleMovements.length})
                                  </p>
                                  {articleMovements.length === 0 ? (
                                    <p className="text-slate-500">
                                      Aucun mouvement enregistré dans le grand livre pour cet article.
                                    </p>
                                  ) : (
                                    <div className="divide-y divide-slate-200 rounded-lg bg-white border border-slate-200">
                                      {articleMovements.map((mov) => (
                                        <div
                                          key={mov.id}
                                          className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-semibold text-slate-800 truncate">
                                              {MOVEMENT_TYPE_LABELS[mov.type]}
                                              {mov.invoiceNumber ? ` · ${mov.invoiceNumber}` : ''}
                                            </p>
                                            <p className="text-slate-500 truncate">
                                              {mov.timestamp} · {mov.actorName}
                                            </p>
                                          </div>
                                          <span
                                            className={`font-mono tabular-nums font-bold shrink-0 ${
                                              mov.quantityDelta >= 0
                                                ? 'text-emerald-700'
                                                : 'text-rose-700'
                                            }`}
                                          >
                                            {mov.quantityDelta > 0
                                              ? `+${mov.quantityDelta}`
                                              : mov.quantityDelta}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Inventory Table with Fast Controls */}
      <div className="bg-white rounded-3xl border border-neutral-200 overflow-hidden shadow-xs">
        {/* Table Filters */}
        <div className="p-4 border-b border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par nom, SKU..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedCategory('tous')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategory === 'tous'
                  ? 'bg-neutral-900 text-white'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              }`}
            >
              Tous
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat.slug
                    ? 'bg-neutral-900 text-white'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Card Layout */}
        <div className="md:hidden divide-y divide-neutral-100">
          {filteredClothes.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-neutral-900">
                {clothes.length === 0
                  ? 'Aucun article enregistré dans le stock'
                  : 'Aucun article ne correspond à votre recherche'}
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                {clothes.length === 0
                  ? 'Ajoutez votre premier vêtement pour démarrer le suivi de votre inventaire.'
                  : 'Essayez de modifier les filtres ou de réinitialiser votre recherche.'}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                {(searchQuery || selectedCategory !== 'tous') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('tous');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Réinitialiser les filtres
                  </button>
                )}
                {canCreate && clothes.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenNewProduct}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Ajouter un vêtement
                  </button>
                )}
              </div>
            </div>
          ) : (
            filteredClothes.map((item) => {
              const costPriceValue = hasCostPrice(item.costPrice) ? item.costPrice : null;
              const margin = costPriceValue !== null ? item.price - costPriceValue : null;
              const marginPct =
                costPriceValue !== null && item.price > 0
                  ? Math.round(((item.price - costPriceValue) / item.price) * 100)
                  : null;
              const isCritical = item.stock <= item.minStockAlert;
              const hasSizes = Array.isArray(item.sizes) && item.sizes.length > 0;
              const categoryLabel = formatCategoryLabel(item.category, availableCategories);

              return (
                <div key={`mobile-${item.id}`} className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={resolveProductImage(item.imageUrl)}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                      }}
                      className="w-14 h-14 rounded-xl object-cover shrink-0 border border-neutral-200 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-neutral-900 truncate">{item.name}</p>
                          <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                            <span className="font-mono">{item.sku}</span> · {categoryLabel}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-xs font-bold font-mono tabular-nums shrink-0 ${
                            item.stock === 0
                              ? 'bg-rose-100 text-rose-800'
                              : isCritical
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-neutral-100 text-neutral-900'
                          }`}
                        >
                          {item.stock} pcs
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-baseline flex-wrap gap-x-3 gap-y-0.5 text-xs">
                        <span className="font-mono tabular-nums font-bold text-neutral-900">
                          {item.price.toLocaleString('fr-FR')} F
                        </span>
                        {canViewFinancials && (
                          <span
                            className={`font-mono tabular-nums text-[11px] font-medium ${
                              margin === null
                                ? 'text-neutral-400'
                                : margin < 0
                                ? 'text-rose-600'
                                : 'text-emerald-700'
                            }`}
                          >
                            {margin !== null
                              ? `Marge ${margin >= 0 ? '+' : ''}${margin.toLocaleString('fr-FR')} F${
                                  marginPct !== null ? ` (${marginPct}%)` : ''
                                }`
                              : "Coût non renseigné"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Sizes summary */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {hasSizes ? (
                      <>
                        {item.sizes.map((s) => {
                          const qty = item.sizeStock?.[s];
                          const isZero = typeof qty === 'number' && qty <= 0;
                          return (
                            <span
                              key={s}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                isZero
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-blue-50 text-blue-900 border-blue-200/80'
                              }`}
                            >
                              <span>T.{s}</span>
                              {typeof qty === 'number' && (
                                <span className="font-mono text-[9px] font-bold">{qty}</span>
                              )}
                            </span>
                          );
                        })}
                        {canAdjustStock && (
                          <button
                            type="button"
                            onClick={() => handleOpenSizeModal(item)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-blue-700 border border-blue-200 bg-white cursor-pointer"
                          >
                            Tailles
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-[11px] text-neutral-500">Stock global · Sans taille</span>
                    )}
                  </div>

                  {/* Touch-friendly mobile actions */}
                  {(canAdjustStock || canEditProduct || canDeleteProduct) && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                      <div className="flex items-center gap-1.5">
                        {canAdjustStock && (
                          <>
                            <button
                              type="button"
                              onClick={() => adjustStock(item.id, -1)}
                              disabled={item.stock <= 0}
                              className="h-9 px-3 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 text-xs font-bold cursor-pointer"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustStock(item.id, 1)}
                              className="h-9 px-3 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 text-xs font-bold cursor-pointer"
                            >
                              +1
                            </button>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canEditProduct && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(item)}
                            className="h-9 px-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Modifier</span>
                          </button>
                        )}
                        {canDeleteProduct && (
                          <button
                            type="button"
                            onClick={() => handleRequestDelete(item)}
                            className="h-9 w-9 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                            aria-label={`Supprimer ${item.name} du stock`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-neutral-50 text-neutral-400 uppercase tracking-wider text-[10px] font-bold border-b border-neutral-200">
                <th className="py-3 px-4">Article</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4">Tailles & Stock par taille</th>
                {canViewFinancials && <th className="py-3 px-4 text-right">Prix Achat</th>}
                <th className="py-3 px-4 text-right">Prix Vente</th>
                {canViewFinancials && <th className="py-3 px-4 text-right">Marge Brute</th>}
                <th className="py-3 px-4 text-center">Stock Actuel</th>
                {(canAdjustStock || canEditProduct || canDeleteProduct) && (
                  <th className="py-3 px-4 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 font-sans">
              {filteredClothes.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      5 +
                      (canViewFinancials ? 2 : 0) +
                      (canAdjustStock || canEditProduct || canDeleteProduct ? 1 : 0)
                    }
                    className="py-12 px-4 text-center"
                  >
                    <p className="text-sm font-semibold text-neutral-900">
                      {clothes.length === 0
                        ? 'Aucun article enregistré dans le stock'
                        : 'Aucun article ne correspond à votre recherche'}
                    </p>
                    <p className="text-xs text-neutral-500 mt-1">
                      {clothes.length === 0
                        ? 'Ajoutez votre premier vêtement pour démarrer le suivi de votre inventaire.'
                        : 'Essayez de modifier les filtres ou de réinitialiser votre recherche.'}
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-2">
                      {(searchQuery || selectedCategory !== 'tous') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedCategory('tous');
                          }}
                          className="px-3.5 py-2 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Réinitialiser les filtres
                        </button>
                      )}
                      {canCreate && clothes.length === 0 && (
                        <button
                          type="button"
                          onClick={onOpenNewProduct}
                          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Ajouter un vêtement
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredClothes.map((item) => {
                const costPriceValue = hasCostPrice(item.costPrice) ? item.costPrice : null;
                const margin = costPriceValue !== null ? item.price - costPriceValue : null;
                const marginPct =
                  costPriceValue !== null && item.price > 0
                    ? Math.round(((item.price - costPriceValue) / item.price) * 100)
                    : null;
                const isCritical = item.stock <= item.minStockAlert;
                const hasSizes = Array.isArray(item.sizes) && item.sizes.length > 0;
                const categoryLabel = formatCategoryLabel(item.category, availableCategories);

                return (
                  <tr key={item.id} className="hover:bg-neutral-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={resolveProductImage(item.imageUrl)}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                          }}
                          className="w-10 h-10 rounded-lg object-cover shrink-0 border border-neutral-200 bg-slate-100"
                        />
                        <div>
                          <p className="font-bold text-neutral-900">{item.name}</p>
                          <p className="text-[10px] font-mono text-neutral-400">{item.sku}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-medium text-neutral-600">
                      {categoryLabel}
                    </td>

                    <td className="py-3 px-4">
                      {hasSizes ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {item.sizes.map((s) => {
                            const qty = item.sizeStock?.[s];
                            const isZero = typeof qty === 'number' && qty <= 0;
                            return (
                              <span
                                key={s}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                  isZero
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-blue-50 text-blue-900 border-blue-200/80'
                                }`}
                                title={
                                  typeof qty === 'number'
                                    ? `Taille ${s} : ${qty} pièces disponibles`
                                    : `Taille ${s}`
                                }
                              >
                                <span>T.{s}</span>
                                {typeof qty === 'number' && (
                                  <span
                                    className={`font-mono text-[9px] px-1 rounded-xs ${
                                      isZero
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-white text-blue-800 font-bold'
                                    }`}
                                  >
                                    {qty}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => handleOpenSizeModal(item)}
                              className="px-1.5 py-0.5 rounded text-[10px] font-bold text-blue-700 hover:text-blue-900 hover:bg-blue-50 border border-blue-200 transition-colors cursor-pointer"
                              title="Gérer les stocks par taille"
                            >
                              Gérer
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                          <span>Stock global · Sans taille</span>
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => handleOpenSizeModal(item)}
                              className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                              title="Modifier le stock global ou ajouter des tailles"
                            >
                              + Tailles
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Prix d'achat masqué si non autorisé ou non renseigné */}
                    {canViewFinancials && (
                      <td className="py-3 px-4 text-right font-mono text-neutral-500 tabular-nums">
                        {costPriceValue !== null ? (
                          `${costPriceValue.toLocaleString('fr-FR')} F`
                        ) : (
                          <span className="font-sans text-[11px] text-neutral-400">
                            Non renseigné
                          </span>
                        )}
                      </td>
                    )}

                    <td className="py-3 px-4 text-right font-mono font-bold text-neutral-900 tabular-nums">
                      {item.price.toLocaleString('fr-FR')} F
                    </td>

                    {/* Marge brute masquée si non autorisé ou prix d'achat non renseigné */}
                    {canViewFinancials && (
                      <td
                        className={`py-3 px-4 text-right font-mono font-medium tabular-nums ${
                          margin === null
                            ? 'text-neutral-400'
                            : margin < 0
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {margin !== null ? (
                          `${margin >= 0 ? '+' : ''}${margin.toLocaleString('fr-FR')} F${
                            marginPct !== null ? ` (${marginPct}%)` : ''
                          }`
                        ) : (
                          <span
                            className="font-sans text-[11px] text-neutral-400"
                            title="Marge masquée car le prix d'achat n'est pas renseigné"
                          >
                            —
                          </span>
                        )}
                      </td>
                    )}

                    <td className="py-3 px-4 text-center">
                      {canAdjustStock && editingStockId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            value={customStockValue}
                            onChange={(e) => setCustomStockValue(parseInt(e.target.value) || 0)}
                            className="w-14 px-2 py-1 border border-neutral-300 rounded font-mono text-xs text-center font-bold"
                          />
                          <button
                            onClick={() => handleSaveStock(item)}
                            className="p-1 rounded bg-neutral-900 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleStartEditStock(item)}
                          disabled={!canAdjustStock}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold font-mono transition-transform ${
                            canAdjustStock ? 'hover:scale-105 cursor-pointer' : 'cursor-default'
                          } ${
                            item.stock === 0
                              ? 'bg-rose-100 text-rose-800'
                              : isCritical
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-neutral-100 text-neutral-900'
                          }`}
                          title={canAdjustStock ? "Cliquer pour modifier directement le stock" : "Stock disponible"}
                        >
                          <span>{item.stock}</span>
                          {canAdjustStock && <Edit3 className="w-2.5 h-2.5 opacity-60" />}
                        </button>
                      )}
                    </td>

                    {/* Actions d'ajustement rapide, édition complète & suppression directe */}
                    {(canAdjustStock || canEditProduct || canDeleteProduct) && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canAdjustStock && (
                            <>
                              <button
                                type="button"
                                onClick={() => adjustStock(item.id, -1)}
                                disabled={item.stock <= 0}
                                className="px-2 py-1 rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 text-xs font-bold cursor-pointer"
                                title="Retirer 1"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustStock(item.id, 1)}
                                className="px-2 py-1 rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-100 text-xs font-bold cursor-pointer"
                                title="Ajouter 1"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustStock(item.id, 5)}
                                className="px-2 py-1 rounded-md bg-neutral-900 text-white hover:bg-neutral-800 text-[11px] font-bold cursor-pointer"
                                title="Réapprovisionner +5"
                              >
                                +5
                              </button>
                            </>
                          )}
                          {canEditProduct && (
                            <button
                              type="button"
                              onClick={() => onEditProduct(item)}
                              className="p-1.5 rounded-md border border-blue-200 text-blue-600 hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer"
                              title="Modifier la fiche complète"
                              aria-label={`Modifier ${item.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteProduct && (
                            <button
                              type="button"
                              onClick={() => handleRequestDelete(item)}
                              className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 transition-colors cursor-pointer"
                              title="Supprimer cet article du stock"
                              aria-label={`Supprimer ${item.name} du stock`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Size Stock Management Modal */}
      {sizeModalItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl animate-in zoom-in-95 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <img
                  src={resolveProductImage(sizeModalItem.imageUrl)}
                  alt={sizeModalItem.name}
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                  }}
                  className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100"
                />
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-400">
                    {sizeModalItem.sku} · {formatCategoryLabel(sizeModalItem.category, availableCategories)}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 leading-tight">
                    {sizeModalItem.name}
                  </h3>
                  <p className="text-xs font-bold text-blue-700 font-mono tabular-nums mt-0.5">
                    {sizeModalItem.price.toLocaleString('fr-FR')} FCFA
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSizeModalItem(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="py-4 space-y-4 overflow-y-auto flex-1">
              {sizeModalError && (
                <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {sizeModalError}
                </div>
              )}

              {/* Mode switch: Stock global vs Par tailles */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      const sumSizes = modalSizes.reduce(
                        (s, sz) => s + Math.max(0, Number(modalSizeStock[sz]) || 0),
                        0
                      );
                      if (sizeModalMode === 'sizes' && modalSizes.length > 0) {
                        setModalSimpleStock(sumSizes);
                      }
                      setSizeModalMode('simple');
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      sizeModalMode === 'simple'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Stock global
                  </button>
                  <button
                    type="button"
                    onClick={() => setSizeModalMode('sizes')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      sizeModalMode === 'sizes'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Par tailles
                  </button>
                </div>

                <div className="text-xs font-mono tabular-nums font-bold text-slate-900 flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {sizeModalMode === 'simple'
                      ? `${modalSimpleStock} pcs`
                      : `${modalSizes.reduce((s, sz) => s + (modalSizeStock[sz] ?? 0), 0)} pcs total`}
                  </span>
                </div>
              </div>

              {sizeModalMode === 'simple' ? (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 text-xs">
                      Stock total disponible (sans tailles)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      L&apos;article sera suivi en stock global sous le libellé « Unique ».
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setModalSimpleStock((v) => Math.max(0, v - 1))}
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={modalSimpleStock}
                      onChange={(e) => setModalSimpleStock(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-mono tabular-nums font-bold text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setModalSimpleStock((v) => v + 1)}
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Hash className="w-4 h-4 text-blue-600" />
                    <span>Répartition par taille</span>
                  </div>

                  {/* Sizes list */}
                  {modalSizes.length > 0 ? (
                    <div className="space-y-2">
                      {modalSizes.map((sz) => {
                        const qty = modalSizeStock[sz] ?? 0;
                        return (
                          <div
                            key={sz}
                            className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50/70"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-lg bg-blue-600 text-white font-bold font-mono tabular-nums text-xs flex items-center justify-center shadow-2xs">
                                {sz}
                              </span>
                              <div>
                                <p className="font-bold text-slate-900 text-xs">Taille {sz}</p>
                                <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                                  {qty > 0 ? `${qty} en stock` : 'Rupture'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleModalSizeQtyChange(sz, Math.max(0, qty - 1))}
                                className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min="0"
                                value={qty}
                                onChange={(e) => handleModalSizeQtyChange(sz, parseInt(e.target.value, 10) || 0)}
                                className="w-14 px-2 py-1 rounded-lg border border-slate-300 bg-white text-center font-mono tabular-nums font-bold text-xs text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => handleModalSizeQtyChange(sz, qty + 1)}
                                className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => handleModalRemoveSize(sz)}
                                className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center ml-1 cursor-pointer"
                                title="Supprimer cette taille"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 py-2">
                      Aucune taille configurée. Ajoutez une taille ci-dessous ou enregistrez pour rester en stock global.
                    </p>
                  )}

                  {/* Add size inline */}
                  <div className="pt-2 border-t border-slate-200 flex items-center gap-2">
                    <input
                      type="text"
                      value={newModalSize}
                      onChange={(e) => setNewModalSize(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleModalAddSize();
                        }
                      }}
                      placeholder="Ajouter une taille (ex: 36, 38, M, L...)"
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs flex-1 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleModalAddSize}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Footer actions */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSizeModalItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isSavingSizeStock}
                onClick={handleSaveModalSizeStock}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{isSavingSizeStock ? 'Enregistrement...' : 'Enregistrer les stocks'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Article Confirmation Modal */}
      {itemToDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeleting) {
              setItemToDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-stock-modal-title"
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="delete-stock-modal-title" className="text-base font-bold text-slate-900">
                    Supprimer cet article du stock ?
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Cette action est définitive et sera enregistrée dans le journal d&apos;audit.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setItemToDelete(null);
                  setDeleteError(null);
                }}
                className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                aria-label="Fermer la fenêtre de confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Article summary */}
            <div className="mt-4 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center gap-3">
              <img
                src={resolveProductImage(itemToDelete.imageUrl)}
                alt={itemToDelete.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                }}
                className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate">{itemToDelete.name}</p>
                <div className="flex items-center gap-2 text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
                  <span>{itemToDelete.sku}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">
                    {formatCategoryLabel(itemToDelete.category, availableCategories)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{itemToDelete.price.toLocaleString('fr-FR')} F</span>
                </div>
                <p className="text-[11px] font-semibold text-slate-700 mt-1 tabular-nums">
                  Stock actuel : {itemToDelete.stock} pièce{itemToDelete.stock > 1 ? 's' : ''}
                </p>
              </div>
            </div>

            {itemToDelete.stock > 0 && (
              <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  Attention : cet article possède encore{' '}
                  <strong className="font-mono tabular-nums">{itemToDelete.stock}</strong> pièce
                  {itemToDelete.stock > 1 ? 's' : ''} en stock. Sa suppression le retirera du stock et du catalogue de vente.
                </p>
              </div>
            )}

            {deleteError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <p>{deleteError}</p>
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setItemToDelete(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Suppression...' : 'Supprimer définitivement'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
