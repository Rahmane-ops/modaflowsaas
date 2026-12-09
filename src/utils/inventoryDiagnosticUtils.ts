import { ClothingItem, Order, StockMovement } from '../types';

export type InventoryAnomalyType =
  | 'size_total_mismatch'
  | 'missing_sale_movement'
  | 'missing_return_movement'
  | 'cancelled_or_orphan_movement'
  | 'ledger_stock_mismatch'
  | 'uninitialized_ledger';

export interface InventoryAnomaly {
  id: string;
  type: InventoryAnomalyType;
  severity: 'warning' | 'critical';
  clothingId: string;
  clothingName: string;
  title: string;
  description: string;
  delta?: number;
  orderId?: string;
  invoiceNumber?: string;
}

export interface MissingOrderMovementItem {
  id: string;
  clothingId: string;
  clothingName: string;
  orderId: string;
  invoiceNumber: string;
  orderStatus: Order['status'];
  movementKind: 'sale_deduction' | 'order_return' | 'order_cancellation' | 'orphan_compensation';
  quantityDelta: number;
  sizeDeltas?: Record<string, number>;
  timestamp: string;
  reason: string;
}

export interface ArticleDiagnosticRow {
  clothingId: string;
  sku: string;
  clothingName: string;
  category: string;
  recordedStock: number;
  hasSizes: boolean;
  sizeStockTotal: number;
  validatedSoldQty: number;
  pendingReservedQty: number;
  totalReturnedQty: number;
  movementsInQty: number;
  movementsOutQty: number;
  movementsNetStock: number;
  movementsCount: number;
  hasInitialStockMovement: boolean;
  expectedStockAfterSync: number;
  ledgerGap: number;
  sizeGap: number;
  anomalies: InventoryAnomaly[];
  status: 'ok' | 'warning' | 'critical';
}

export interface InventoryDiagnosticReport {
  checkedArticlesCount: number;
  healthyArticlesCount: number;
  affectedArticlesCount: number;
  totalAnomaliesCount: number;
  sizeMismatchesCount: number;
  saleReturnMismatchesCount: number;
  ledgerMismatchesCount: number;
  validatedSalesItemsCount: number;
  returnedItemsCount: number;
  recordedMovementsCount: number;
  rows: ArticleDiagnosticRow[];
  missingOrderMovements: MissingOrderMovementItem[];
  hasDiscrepancy: boolean;
}

const isNonEmptyArray = (arr?: string[]): arr is string[] =>
  Array.isArray(arr) && arr.length > 0;

export const sanitizeSizeStockForItem = (
  item: ClothingItem
): {
  needsSizeFix: boolean;
  alignedStock: number;
  nextSizeStock?: Record<string, number>;
  sizeStockTotal: number;
  hasSizes: boolean;
} => {
  const hasSizes = isNonEmptyArray(item.sizes);
  const currentStock = Math.max(0, Math.round(Number(item.stock) || 0));

  if (!hasSizes) {
    const hasStaleSizeStock = Boolean(item.sizeStock && Object.keys(item.sizeStock).length > 0);
    return {
      needsSizeFix: hasStaleSizeStock || currentStock !== Number(item.stock),
      alignedStock: currentStock,
      nextSizeStock: undefined,
      sizeStockTotal: currentStock,
      hasSizes: false,
    };
  }

  const rawMap = item.sizeStock && typeof item.sizeStock === 'object' ? item.sizeStock : undefined;
  const cleanedMap: Record<string, number> = {};
  let sumSizes = 0;
  let hasMissingKeys = !rawMap;
  let hasNegativeValue = false;

  for (const sz of item.sizes) {
    const rawVal = rawMap?.[sz];
    if (typeof rawVal !== 'number' || Number.isNaN(rawVal)) {
      hasMissingKeys = true;
    }
    if (typeof rawVal === 'number' && rawVal < 0) {
      hasNegativeValue = true;
    }
    const val = Math.max(0, Math.round(Number(rawVal) || 0));
    cleanedMap[sz] = val;
    sumSizes += val;
  }

  const sizeSet = new Set(item.sizes);
  const hasExtraKeys = rawMap ? Object.keys(rawMap).some((k) => !sizeSet.has(k)) : false;

  // Guard: if item.sizeStock was never initialized (all 0) while global stock > 0, preserve stock on first size
  if (!rawMap && currentStock > 0 && item.sizes.length > 0) {
    cleanedMap[item.sizes[0]] = currentStock;
    sumSizes = currentStock;
  }

  const needsSizeFix =
    hasMissingKeys ||
    hasNegativeValue ||
    hasExtraKeys ||
    sumSizes !== currentStock ||
    currentStock !== Number(item.stock);

  return {
    needsSizeFix,
    alignedStock: sumSizes,
    nextSizeStock: cleanedMap,
    sizeStockTotal: sumSizes,
    hasSizes: true,
  };
};

export const buildInventoryDiagnosticReport = (
  clothes: ClothingItem[],
  orders: Order[],
  stockMovements: StockMovement[]
): InventoryDiagnosticReport => {
  const clothesMap = new Map<string, ClothingItem>();
  for (const item of clothes) {
    clothesMap.set(item.id, item);
  }

  const movementsByCloth = new Map<string, StockMovement[]>();
  const movementsByOrderAndCloth = new Map<string, StockMovement[]>();
  const orderIdsFromMovements = new Set<string>();

  for (const m of stockMovements) {
    if (!m.clothingId) continue;
    const clothList = movementsByCloth.get(m.clothingId) || [];
    clothList.push(m);
    movementsByCloth.set(m.clothingId, clothList);

    if (m.orderId) {
      orderIdsFromMovements.add(m.orderId);
      const key = `${m.orderId}::${m.clothingId}`;
      const list = movementsByOrderAndCloth.get(key) || [];
      list.push(m);
      movementsByOrderAndCloth.set(key, list);
    }
  }

  const ordersMap = new Map<string, Order>();
  for (const ord of orders) {
    ordersMap.set(ord.id, ord);
  }

  const validatedSoldByCloth = new Map<string, number>();
  const pendingReservedByCloth = new Map<string, number>();
  const returnedByCloth = new Map<string, number>();

  const anomaliesByCloth = new Map<string, InventoryAnomaly[]>();
  const missingOrderMovements: MissingOrderMovementItem[] = [];

  const pushAnomaly = (clothingId: string, anomaly: InventoryAnomaly) => {
    const list = anomaliesByCloth.get(clothingId) || [];
    list.push(anomaly);
    anomaliesByCloth.set(clothingId, list);
  };

  let validatedSalesItemsCount = 0;
  let returnedItemsCount = 0;

  // 1. Cross-check every Order (validated sales, pending sales, returns, cancellations) against StockMovements
  for (const ord of orders) {
    const orderItemsByCloth = new Map<
      string,
      { qty: number; name: string; sizeDeltas: Record<string, number> }
    >();
    for (const it of ord.items || []) {
      if (!it.clothingId || it.clothingId === 'reconstructed') continue;
      const qty = Math.max(0, Math.round(Number(it.quantity) || 0));
      if (qty <= 0) continue;

      const cur = orderItemsByCloth.get(it.clothingId) || {
        qty: 0,
        name: it.clothingName || clothesMap.get(it.clothingId)?.name || 'Article',
        sizeDeltas: {},
      };
      cur.qty += qty;
      const sz = it.size || 'Unique';
      cur.sizeDeltas[sz] = (cur.sizeDeltas[sz] || 0) - qty;
      orderItemsByCloth.set(it.clothingId, cur);

      if (ord.status === 'livre_paye') {
        validatedSoldByCloth.set(it.clothingId, (validatedSoldByCloth.get(it.clothingId) || 0) + qty);
        validatedSalesItemsCount += qty;
      } else if (ord.status === 'en_cours') {
        pendingReservedByCloth.set(
          it.clothingId,
          (pendingReservedByCloth.get(it.clothingId) || 0) + qty
        );
      }
    }

    const returnsByClothForOrder = new Map<
      string,
      { qty: number; name: string; sizeDeltas: Record<string, number>; lastReason: string }
    >();
    for (const ret of ord.returnsHistory || []) {
      if (!ret.clothingId || ret.clothingId === 'reconstructed') continue;
      const rQty = Math.max(0, Math.round(Number(ret.quantity) || 0));
      if (rQty <= 0) continue;

      const cur = returnsByClothForOrder.get(ret.clothingId) || {
        qty: 0,
        name: ret.clothingName || clothesMap.get(ret.clothingId)?.name || 'Article',
        sizeDeltas: {},
        lastReason: ret.reason || 'Retour client',
      };
      cur.qty += rQty;
      const sz = ret.size || 'Unique';
      cur.sizeDeltas[sz] = (cur.sizeDeltas[sz] || 0) + rQty;
      returnsByClothForOrder.set(ret.clothingId, cur);

      if (ord.status !== 'annule') {
        returnedByCloth.set(ret.clothingId, (returnedByCloth.get(ret.clothingId) || 0) + rQty);
        returnedItemsCount += rQty;
      }
    }

    const touchedClothIds = new Set<string>([
      ...orderItemsByCloth.keys(),
      ...returnsByClothForOrder.keys(),
    ]);

    for (const clothingId of touchedClothIds) {
      // Only audit articles that still exist in catalog (or already have movements)
      if (!clothesMap.has(clothingId) && !movementsByCloth.has(clothingId)) continue;

      const key = `${ord.id}::${clothingId}`;
      const linkedMovements = movementsByOrderAndCloth.get(key) || [];
      const recordedOrderNet = linkedMovements.reduce(
        (sum, m) => sum + (Number(m.quantityDelta) || 0),
        0
      );
      const recordedReturnQty = linkedMovements
        .filter((m) => m.type === 'order_return')
        .reduce((sum, m) => sum + (Number(m.quantityDelta) || 0), 0);

      const itemInfo = orderItemsByCloth.get(clothingId);
      const retInfo = returnsByClothForOrder.get(clothingId);
      const articleName =
        itemInfo?.name || retInfo?.name || clothesMap.get(clothingId)?.name || clothingId;

      if (ord.status === 'annule') {
        if (recordedOrderNet !== 0) {
          const compensatingDelta = -recordedOrderNet;
          missingOrderMovements.push({
            id: `fix-cancel-${ord.id}-${clothingId}`,
            clothingId,
            clothingName: articleName,
            orderId: ord.id,
            invoiceNumber: ord.invoiceNumber,
            orderStatus: ord.status,
            movementKind: 'order_cancellation',
            quantityDelta: compensatingDelta,
            timestamp: ord.updatedAt || ord.createdAt,
            reason: `Régularisation annulation facture ${ord.invoiceNumber}`,
          });
          pushAnomaly(clothingId, {
            id: `anom-cancel-${ord.id}-${clothingId}`,
            type: 'cancelled_or_orphan_movement',
            severity: 'critical',
            clothingId,
            clothingName: articleName,
            orderId: ord.id,
            invoiceNumber: ord.invoiceNumber,
            delta: compensatingDelta,
            title: `Annulation ${ord.invoiceNumber} non compensée`,
            description: `La commande annulée ${ord.invoiceNumber} conserve un impact net de ${recordedOrderNet} unité(s) dans les mouvements.`,
          });
        }
        continue;
      }

      // Active or settled order: check missing return movement first
      let missingReturnQty = 0;
      if (retInfo && retInfo.qty > 0 && recordedReturnQty !== retInfo.qty) {
        missingReturnQty = retInfo.qty - recordedReturnQty;
        missingOrderMovements.push({
          id: `fix-ret-${ord.id}-${clothingId}`,
          clothingId,
          clothingName: articleName,
          orderId: ord.id,
          invoiceNumber: ord.invoiceNumber,
          orderStatus: ord.status,
          movementKind: 'order_return',
          quantityDelta: missingReturnQty,
          sizeDeltas: retInfo.sizeDeltas,
          timestamp: ord.updatedAt || ord.createdAt,
          reason: `Retour client facture ${ord.invoiceNumber} (${retInfo.lastReason})`,
        });
        pushAnomaly(clothingId, {
          id: `anom-ret-${ord.id}-${clothingId}`,
          type: 'missing_return_movement',
          severity: 'critical',
          clothingId,
          clothingName: articleName,
          orderId: ord.id,
          invoiceNumber: ord.invoiceNumber,
          delta: missingReturnQty,
          title: `Retour non tracé (${ord.invoiceNumber})`,
          description: `${retInfo.qty} pièce(s) retournée(s) sur ${ord.invoiceNumber}, ${recordedReturnQty} enregistrée(s) en mouvement de stock.`,
        });
      }

      // Then check net sale deduction vs order.items
      const expectedOrderNet = -(itemInfo?.qty || 0);
      const netAfterReturnSync = recordedOrderNet + missingReturnQty;
      if (netAfterReturnSync !== expectedOrderNet) {
        const missingSaleDelta = expectedOrderNet - netAfterReturnSync;
        const sizeDeltas: Record<string, number> = {};
        if (itemInfo) {
          Object.entries(itemInfo.sizeDeltas).forEach(([sz, d]) => {
            sizeDeltas[sz] = d;
          });
        }
        if (missingReturnQty > 0 && retInfo) {
          Object.entries(retInfo.sizeDeltas).forEach(([sz, d]) => {
            sizeDeltas[sz] = (sizeDeltas[sz] || 0) - d;
          });
        }

        missingOrderMovements.push({
          id: `fix-sale-${ord.id}-${clothingId}`,
          clothingId,
          clothingName: articleName,
          orderId: ord.id,
          invoiceNumber: ord.invoiceNumber,
          orderStatus: ord.status,
          movementKind: 'sale_deduction',
          quantityDelta: missingSaleDelta,
          sizeDeltas: Object.keys(sizeDeltas).length > 0 ? sizeDeltas : undefined,
          timestamp: ord.deliveredAt || ord.createdAt,
          reason: `${ord.status === 'livre_paye' ? 'Vente validée' : 'Commande en cours'} ${ord.invoiceNumber}`,
        });
        pushAnomaly(clothingId, {
          id: `anom-sale-${ord.id}-${clothingId}`,
          type: 'missing_sale_movement',
          severity: ord.status === 'livre_paye' ? 'critical' : 'warning',
          clothingId,
          clothingName: articleName,
          orderId: ord.id,
          invoiceNumber: ord.invoiceNumber,
          delta: missingSaleDelta,
          title: `${ord.status === 'livre_paye' ? 'Vente validée' : 'Commande'} non tracée (${ord.invoiceNumber})`,
          description: `Facture ${ord.invoiceNumber} : impact attendu ${expectedOrderNet} pièce(s), mouvements enregistrés ${netAfterReturnSync}.`,
        });
      }
    }
  }

  // 2. Check movements pointing to orders that no longer exist in `orders`
  for (const orphanOrderId of orderIdsFromMovements) {
    if (ordersMap.has(orphanOrderId)) continue;
    const movementsForDeletedOrder = stockMovements.filter((m) => m.orderId === orphanOrderId);
    const byCloth = new Map<string, StockMovement[]>();
    for (const m of movementsForDeletedOrder) {
      const list = byCloth.get(m.clothingId) || [];
      list.push(m);
      byCloth.set(m.clothingId, list);
    }
    for (const [clothingId, list] of byCloth.entries()) {
      const net = list.reduce((s, m) => s + (Number(m.quantityDelta) || 0), 0);
      if (net !== 0) {
        const compDelta = -net;
        const name = list[0]?.clothingName || clothesMap.get(clothingId)?.name || clothingId;
        const inv = list[0]?.invoiceNumber || orphanOrderId;
        missingOrderMovements.push({
          id: `fix-orphan-${orphanOrderId}-${clothingId}`,
          clothingId,
          clothingName: name,
          orderId: orphanOrderId,
          invoiceNumber: inv,
          orderStatus: 'annule',
          movementKind: 'orphan_compensation',
          quantityDelta: compDelta,
          timestamp: list[0]?.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 16),
          reason: `Compensation mouvement orphelin (${inv})`,
        });
        pushAnomaly(clothingId, {
          id: `anom-orphan-${orphanOrderId}-${clothingId}`,
          type: 'cancelled_or_orphan_movement',
          severity: 'critical',
          clothingId,
          clothingName: name,
          orderId: orphanOrderId,
          invoiceNumber: inv,
          delta: compDelta,
          title: `Mouvement orphelin (${inv})`,
          description: `Des mouvements de stock subsistent pour une commande absente (${inv}, solde ${net} pièce(s)).`,
        });
      }
    }
  }

  // 3. Build row diagnostics for every article in catalog
  let sizeMismatchesCount = 0;
  let saleReturnMismatchesCount = 0;
  let ledgerMismatchesCount = 0;
  let totalAnomaliesCount = 0;

  const missingDeltaByCloth = new Map<string, number>();
  for (const mm of missingOrderMovements) {
    missingDeltaByCloth.set(
      mm.clothingId,
      (missingDeltaByCloth.get(mm.clothingId) || 0) + mm.quantityDelta
    );
  }

  const rows: ArticleDiagnosticRow[] = clothes.map((item) => {
    const itemMovements = movementsByCloth.get(item.id) || [];
    const hasInitialStockMovement = itemMovements.some((m) => m.type === 'initial_stock');
    const movementsInQty = itemMovements
      .filter((m) => m.quantityDelta > 0)
      .reduce((s, m) => s + m.quantityDelta, 0);
    const movementsOutQty = itemMovements
      .filter((m) => m.quantityDelta < 0)
      .reduce((s, m) => s + Math.abs(m.quantityDelta), 0);
    const movementsNetStock = movementsInQty - movementsOutQty;

    const sizeCheck = sanitizeSizeStockForItem(item);
    const recordedStock = Math.max(0, Math.round(Number(item.stock) || 0));
    const sizeGap = sizeCheck.hasSizes ? sizeCheck.sizeStockTotal - recordedStock : 0;

    const itemAnomalies = [...(anomaliesByCloth.get(item.id) || [])];

    if (sizeCheck.needsSizeFix) {
      sizeMismatchesCount += 1;
      itemAnomalies.push({
        id: `anom-size-${item.id}`,
        type: 'size_total_mismatch',
        severity: 'critical',
        clothingId: item.id,
        clothingName: item.name,
        delta: sizeGap,
        title: 'Écart stock global ↔ détail par taille',
        description: sizeCheck.hasSizes
          ? `Somme des tailles : ${sizeCheck.sizeStockTotal} pièce(s) vs stock affiché : ${recordedStock} pièce(s).`
          : 'Données de tailles obsolètes résiduelles sur un article en stock global.',
      });
    }

    const expectedStockAfterSync =
      movementsNetStock + (missingDeltaByCloth.get(item.id) || 0);
    const effectivePhysicalStock = sizeCheck.hasSizes ? sizeCheck.alignedStock : recordedStock;
    const ledgerGap = effectivePhysicalStock - expectedStockAfterSync;

    if (!hasInitialStockMovement && (itemMovements.length === 0 || ledgerGap !== 0)) {
      if (effectivePhysicalStock > 0 || expectedStockAfterSync !== 0) {
        ledgerMismatchesCount += 1;
        itemAnomalies.push({
          id: `anom-init-${item.id}`,
          type: 'uninitialized_ledger',
          severity: 'warning',
          clothingId: item.id,
          clothingName: item.name,
          delta: ledgerGap,
          title: 'Stock initial non tracé dans les mouvements',
          description: `L'article nécessite l'initialisation de son mouvement d'ouverture (${Math.max(0, ledgerGap)} pièce(s)) pour équilibrer le grand livre.`,
        });
      }
    } else if (hasInitialStockMovement && ledgerGap !== 0) {
      ledgerMismatchesCount += 1;
      itemAnomalies.push({
        id: `anom-ledger-${item.id}`,
        type: 'ledger_stock_mismatch',
        severity: 'critical',
        clothingId: item.id,
        clothingName: item.name,
        delta: ledgerGap,
        title: 'Divergence Stock réel ↔ Mouvements',
        description: `Stock physique (${effectivePhysicalStock}) différent du solde calculé des mouvements (${expectedStockAfterSync}), écart de ${ledgerGap > 0 ? '+' : ''}${ledgerGap} pièce(s).`,
      });
    }

    const orderAnomaliesForRow = itemAnomalies.filter(
      (a) =>
        a.type === 'missing_sale_movement' ||
        a.type === 'missing_return_movement' ||
        a.type === 'cancelled_or_orphan_movement'
    );
    if (orderAnomaliesForRow.length > 0) {
      saleReturnMismatchesCount += orderAnomaliesForRow.length;
    }

    totalAnomaliesCount += itemAnomalies.length;

    const status: ArticleDiagnosticRow['status'] = itemAnomalies.some(
      (a) => a.severity === 'critical'
    )
      ? 'critical'
      : itemAnomalies.length > 0
      ? 'warning'
      : 'ok';

    return {
      clothingId: item.id,
      sku: item.sku,
      clothingName: item.name,
      category: item.category,
      recordedStock,
      hasSizes: sizeCheck.hasSizes,
      sizeStockTotal: sizeCheck.sizeStockTotal,
      validatedSoldQty: validatedSoldByCloth.get(item.id) || 0,
      pendingReservedQty: pendingReservedByCloth.get(item.id) || 0,
      totalReturnedQty: returnedByCloth.get(item.id) || 0,
      movementsInQty,
      movementsOutQty,
      movementsNetStock,
      movementsCount: itemMovements.length,
      hasInitialStockMovement,
      expectedStockAfterSync,
      ledgerGap,
      sizeGap,
      anomalies: itemAnomalies,
      status,
    };
  });

  // Sort critical -> warning -> ok, then alphabetical
  const rank = { critical: 0, warning: 1, ok: 2 };
  rows.sort((a, b) => {
    const r = rank[a.status] - rank[b.status];
    if (r !== 0) return r;
    return a.clothingName.localeCompare(b.clothingName, 'fr', { sensitivity: 'base' });
  });

  const healthyArticlesCount = rows.filter((r) => r.status === 'ok').length;
  const affectedArticlesCount = rows.length - healthyArticlesCount;

  return {
    checkedArticlesCount: rows.length,
    healthyArticlesCount,
    affectedArticlesCount,
    totalAnomaliesCount,
    sizeMismatchesCount,
    saleReturnMismatchesCount,
    ledgerMismatchesCount,
    validatedSalesItemsCount,
    returnedItemsCount,
    recordedMovementsCount: stockMovements.length,
    rows,
    missingOrderMovements,
    hasDiscrepancy: totalAnomaliesCount > 0,
  };
};

export interface InventoryAutoFixPlan {
  clothesUpdates: Array<{
    id: string;
    stock: number;
    sizes: string[];
    sizeStock?: Record<string, number>;
    clearSizeStock?: boolean;
  }>;
  stockMovementsToCreate: StockMovement[];
  fixedArticlesCount: number;
  fixedSizesCount: number;
  createdMovementsCount: number;
}

export const buildInventoryAutoFixPlan = (params: {
  clothes: ClothingItem[];
  stockMovements: StockMovement[];
  report: InventoryDiagnosticReport;
  boutiqueId: string;
  actorName: string;
  timestamp: string;
  targetClothingIds?: string[];
  alignMode?: 'align_ledger_to_physical' | 'align_physical_to_ledger';
}): InventoryAutoFixPlan => {
  const {
    clothes,
    stockMovements,
    report,
    boutiqueId,
    actorName,
    timestamp,
    targetClothingIds,
    alignMode = 'align_ledger_to_physical',
  } = params;

  const targetSet = targetClothingIds ? new Set(targetClothingIds) : null;
  const clothesUpdates: InventoryAutoFixPlan['clothesUpdates'] = [];
  const stockMovementsToCreate: StockMovement[] = [];
  const touchedArticles = new Set<string>();
  let fixedSizesCount = 0;

  const randSuffix = () => Math.random().toString(36).substring(2, 7);
  const baseTs = Date.now();
  let seq = 0;

  // 1. Add missing sale, return, cancellation, and orphan compensation movements
  const addedOrderDeltaByCloth = new Map<string, number>();
  for (const mm of report.missingOrderMovements) {
    if (targetSet && !targetSet.has(mm.clothingId)) continue;
    const item = clothes.find((c) => c.id === mm.clothingId);
    seq += 1;
    const mvType: StockMovement['type'] =
      mm.movementKind === 'order_return'
        ? 'order_return'
        : mm.movementKind === 'order_cancellation'
        ? 'order_cancellation'
        : mm.movementKind === 'orphan_compensation'
        ? 'order_deletion_restock'
        : 'sale_deduction';

    stockMovementsToCreate.push({
      id: `mov-sync-${baseTs}-${seq}-${randSuffix()}`,
      boutiqueId,
      clothingId: mm.clothingId,
      clothingName: mm.clothingName,
      ...(item?.sku ? { sku: item.sku } : {}),
      type: mvType,
      quantityDelta: mm.quantityDelta,
      ...(mm.sizeDeltas ? { sizeDeltas: mm.sizeDeltas } : {}),
      orderId: mm.orderId,
      invoiceNumber: mm.invoiceNumber,
      reason: mm.reason,
      actorName,
      timestamp: mm.timestamp || timestamp,
    });
    addedOrderDeltaByCloth.set(
      mm.clothingId,
      (addedOrderDeltaByCloth.get(mm.clothingId) || 0) + mm.quantityDelta
    );
    touchedArticles.add(mm.clothingId);
  }

  // 2. Align sizeStock <-> stock & reconcile ledger vs physical stock per article
  for (const item of clothes) {
    if (targetSet && !targetSet.has(item.id)) continue;

    const existingForItem = stockMovements.filter((m) => m.clothingId === item.id);
    const hasInitial = existingForItem.some((m) => m.type === 'initial_stock');
    const existingNet = existingForItem.reduce(
      (s, m) => s + (Number(m.quantityDelta) || 0),
      0
    );
    const postOrderSyncNet = existingNet + (addedOrderDeltaByCloth.get(item.id) || 0);

    const sizeCheck = sanitizeSizeStockForItem(item);
    let finalStock = sizeCheck.alignedStock;
    let finalSizeStock = sizeCheck.nextSizeStock;
    let needsClothUpdate = sizeCheck.needsSizeFix;

    if (sizeCheck.needsSizeFix) {
      fixedSizesCount += 1;
      touchedArticles.add(item.id);
    }

    if (
      alignMode === 'align_physical_to_ledger' &&
      hasInitial &&
      postOrderSyncNet >= 0 &&
      finalStock !== postOrderSyncNet
    ) {
      // Update physical stock (and sizes if applicable) to match the verified ledger balance
      finalStock = postOrderSyncNet;
      if (sizeCheck.hasSizes && item.sizes.length > 0) {
        const nextSizesMap: Record<string, number> = { ...(finalSizeStock || {}) };
        if (item.sizes.length === 1) {
          nextSizesMap[item.sizes[0]] = finalStock;
        } else {
          const curSum = item.sizes.reduce((s, sz) => s + (nextSizesMap[sz] || 0), 0);
          let diff = finalStock - curSum;
          if (diff > 0) {
            nextSizesMap[item.sizes[0]] = (nextSizesMap[item.sizes[0]] || 0) + diff;
          } else if (diff < 0) {
            for (const sz of item.sizes) {
              if (diff >= 0) break;
              const avail = nextSizesMap[sz] || 0;
              const take = Math.min(avail, Math.abs(diff));
              nextSizesMap[sz] = avail - take;
              diff += take;
            }
          }
        }
        finalSizeStock = nextSizesMap;
      }
      needsClothUpdate = true;
      touchedArticles.add(item.id);
    } else if (!hasInitial && (existingForItem.length === 0 || finalStock !== postOrderSyncNet)) {
      const openingDelta = finalStock - postOrderSyncNet;
      if (openingDelta >= 0) {
        if (openingDelta > 0 || existingForItem.length > 0 || addedOrderDeltaByCloth.has(item.id)) {
          seq += 1;
          stockMovementsToCreate.push({
            id: `mov-init-${baseTs}-${seq}-${randSuffix()}`,
            boutiqueId,
            clothingId: item.id,
            clothingName: item.name,
            sku: item.sku,
            type: 'initial_stock',
            quantityDelta: openingDelta,
            previousStock: 0,
            newStock: openingDelta,
            reason: 'Initialisation du grand livre des mouvements de stock',
            actorName,
            timestamp,
          });
          touchedArticles.add(item.id);
        }
      } else {
        // Rare edge case where postOrderSyncNet > finalStock without initial_stock
        seq += 1;
        stockMovementsToCreate.push({
          id: `mov-init-${baseTs}-${seq}-${randSuffix()}`,
          boutiqueId,
          clothingId: item.id,
          clothingName: item.name,
          sku: item.sku,
          type: 'initial_stock',
          quantityDelta: 0,
          previousStock: 0,
          newStock: 0,
          reason: 'Initialisation grand livre (base 0)',
          actorName,
          timestamp,
        });
        seq += 1;
        stockMovementsToCreate.push({
          id: `mov-fix-${baseTs}-${seq}-${randSuffix()}`,
          boutiqueId,
          clothingId: item.id,
          clothingName: item.name,
          sku: item.sku,
          type: 'diagnostic_correction',
          quantityDelta: openingDelta,
          previousStock: postOrderSyncNet,
          newStock: finalStock,
          reason: 'Alignement automatique grand livre ↔ stock physique',
          actorName,
          timestamp,
        });
        touchedArticles.add(item.id);
      }
    } else if (hasInitial && finalStock !== postOrderSyncNet) {
      const correctionDelta = finalStock - postOrderSyncNet;
      seq += 1;
      stockMovementsToCreate.push({
        id: `mov-fix-${baseTs}-${seq}-${randSuffix()}`,
        boutiqueId,
        clothingId: item.id,
        clothingName: item.name,
        sku: item.sku,
        type: 'diagnostic_correction',
        quantityDelta: correctionDelta,
        previousStock: postOrderSyncNet,
        newStock: finalStock,
        reason: 'Correction automatique écart stock physique ↔ mouvements',
        actorName,
        timestamp,
      });
      touchedArticles.add(item.id);
    }

    if (needsClothUpdate) {
      clothesUpdates.push({
        id: item.id,
        stock: finalStock,
        sizes: sizeCheck.hasSizes ? item.sizes : [],
        sizeStock: sizeCheck.hasSizes ? finalSizeStock : undefined,
        clearSizeStock: !sizeCheck.hasSizes,
      });
    }
  }

  return {
    clothesUpdates,
    stockMovementsToCreate,
    fixedArticlesCount: touchedArticles.size,
    fixedSizesCount,
    createdMovementsCount: stockMovementsToCreate.length,
  };
};
