export type UserRole = 
  | 'superadmin'      // Propriétaire & Super Administrateur de la plateforme SaaS
  | 'owner'           // Propriétaire de la boutique (Accès complet, transfert, abonnement)
  | 'admin'           // Administrateur boutique (Gestion opérationnelle, produits, ventes, employés)
  | 'manager'         // Gérant (Ventes, stocks, clients, indicateurs opérationnels)
  | 'cashier'         // Caissier (POS, encaissements, recherche produits, impression reçus)
  | 'seller'          // Vendeur (POS, catalogue, ventes)
  | 'stock_manager'   // Gestionnaire de stock (Mouvements, entrées/sorties, inventaire, réassort)
  | 'delivery'        // Livreur (Tournées, encaissement livraison, statut)
  | 'accountant'      // Comptable (Ventes, dépenses, recettes, rapports financiers, export)
  | 'platform_admin'; // Alias pour Administrateur de la plateforme SaaS

export type PermissionKey =
  // Catalogue & Produits
  | 'products.read'
  | 'products.create'
  | 'products.update'
  | 'products.delete'
  // Catégories
  | 'categories.read'
  | 'categories.create'
  | 'categories.update'
  | 'categories.delete'
  // Inventaire & Mouvements de stock
  | 'inventory.read'
  | 'inventory.receive'
  | 'inventory.adjust'
  | 'inventory.delete_movement'
  // Ventes & Encaissements
  | 'sales.read'
  | 'sales.read_all'
  | 'sales.create'
  | 'sales.cancel'
  | 'sales.refund'
  // Clients & CRM
  | 'customers.read'
  | 'customers.create'
  | 'customers.update'
  | 'customers.delete'
  // Fournisseurs
  | 'suppliers.read'
  | 'suppliers.create'
  | 'suppliers.update'
  | 'suppliers.delete'
  // Dépenses & Trésorerie
  | 'expenses.read'
  | 'expenses.create'
  | 'expenses.update'
  | 'expenses.delete'
  // Rapports & Indicateurs
  | 'reports.operational'
  | 'reports.financial'
  | 'reports.export'
  // Équipe & Membres (RBAC)
  | 'members.read'
  | 'members.invite'
  | 'members.update_role'
  | 'members.suspend'
  | 'members.remove'
  // Paramètres & Facturation Boutique
  | 'store.settings'
  | 'store.billing'
  // Alias de compatibilité ascendante
  | 'view_products'
  | 'create_products'
  | 'edit_products'
  | 'delete_products'
  | 'view_stock'
  | 'adjust_stock'
  | 'create_sale'
  | 'refund_sale'
  | 'view_sales'
  | 'view_financials'
  | 'view_expenses'
  | 'view_clients'
  | 'manage_clients'
  | 'export_data'
  | 'manage_employees'
  | 'edit_employee_roles'
  | 'suspend_member'
  | 'edit_store_settings'
  | 'manage_subscription'
  | 'apply_discounts'
  | 'close_cash_register';

export interface UserSession {
  id: string;
  device: string;
  browser: string;
  ip: string;
  lastActive: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  title: string;
  avatar: string;
  status: 'active' | 'suspended' | 'deactivated';
  emailVerified: boolean;
  verificationCode?: string;
  passwordHash?: string;
  salt?: string;
  resetToken?: string;
  resetTokenExpires?: number;
  failedAttempts?: number;
  lockedUntil?: number;
  activeSessions?: UserSession[];
  storeIds?: string[];
  boutiqueId?: string;
  isSimpleEmployee?: boolean;
  createdAt: string;
}

export interface StoreMember {
  id: string;
  storeId: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  title: string;
  avatar: string;
  customPermissions?: PermissionKey[];
  status: 'active' | 'suspended';
  joinedAt: string;
  invitationId?: string;
}

export type StoreInvitationStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'accepted'
  | 'rejected'
  | 'expired';

export interface StoreInvitation {
  id: string;
  storeId: string;
  storeName: string;
  email?: string;
  phone?: string;
  name: string;
  role: UserRole;
  permissions: PermissionKey[];
  token: string;
  expiresAt: string;
  status: StoreInvitationStatus;
  invitedBy: string;
  createdAt: string;
  requestedByUserId?: string;
  requestedByName?: string;
  requestedByEmail?: string;
  requestedByPhone?: string;
  requestedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
}

export interface InvitationCodeLookup {
  code: string;
  invitationId: string;
  storeId: string;
  storeName: string;
  role: UserRole;
  status: StoreInvitationStatus;
  expiresAt: string;
  requestedByUserId?: string;
  requestedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
}

export type DefaultClothingCategory =
  | 'robes'
  | 'hauts'
  | 'ensembles'
  | 'pantalons'
  | 'combinaisons'
  | 'accessoires';

export type ClothingCategory = 'tous' | DefaultClothingCategory | (string & {});

export interface StoreCategory {
  id: string;
  storeId: string;
  slug: string;
  label: string;
  createdAt: string;
  createdBy?: string;
}

export interface CategoryOption {
  slug: string;
  label: string;
  isDefault?: boolean;
}

export interface ClothingItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number; // in FCFA
  costPrice?: number; // Prix de revient/achat (facultatif)
  stock: number;
  minStockAlert: number;
  sizes: string[]; // Peut être vide [] pour un article en stock global simple
  sizeStock?: Record<string, number>; // Quantité de stock disponible par taille (ex: { "36": 5, "38": 10, "40": 4 })
  colors: string[];
  imageUrl: string;
  description: string;
  boutiqueId?: string;
}

export type StockMovementType =
  | 'initial_stock'
  | 'sale_deduction'
  | 'order_return'
  | 'order_modification'
  | 'order_cancellation'
  | 'order_deletion_restock'
  | 'manual_adjustment'
  | 'diagnostic_correction';

export interface StockMovement {
  id: string;
  boutiqueId: string;
  clothingId: string;
  clothingName: string;
  sku?: string;
  type: StockMovementType;
  quantityDelta: number;
  size?: string;
  sizeDeltas?: Record<string, number>;
  previousStock?: number;
  newStock?: number;
  orderId?: string;
  invoiceNumber?: string;
  returnId?: string;
  reason?: string;
  actorName: string;
  timestamp: string;
}

export type PaymentMethod = 'wave' | 'orange_money' | 'cash';

export type OrderPaymentMethod = PaymentMethod | 'mixte';

export interface PaymentSplit {
  method: PaymentMethod;
  amount: number;
}

export type CashCountingMode = 'direct' | 'denominations';

export type OrderStatus = 'en_cours' | 'livre_paye' | 'annule';

export interface OrderItem {
  clothingId: string;
  clothingName: string;
  category: string;
  size: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  imageUrl: string;
}

export interface OrderReturn {
  id: string;
  clothingId: string;
  clothingName: string;
  size: string;
  quantity: number;
  unitPrice: number;
  reason: string;
  date: string;
  processedBy: string;
  actionType: 'remboursement' | 'echange' | 'avoir';
  refundAmount?: number;
}

export interface OrderDiscount {
  type: 'percentage' | 'fixed';
  value: number; // e.g. 10 (%) or 5000 (FCFA)
  amount: number; // calculated discount in FCFA
  reason: string; // e.g. "Cliente VIP", "Promotion Tabaski", etc.
  authorizedBy?: string; // Nom de la personne ayant autorisé la remise
}

export interface Order {
  id: string;
  invoiceNumber: string;
  clientName: string;
  clientPhone: string;
  deliveryAddress: string;
  isDelivery: boolean;
  deliveryDriverId?: string;
  deliveryDriverName?: string;
  items: OrderItem[];
  subtotalAmount?: number; // Total brut avant remise
  discount?: OrderDiscount; // Remise appliquée le cas échéant
  totalAmount: number;
  paymentMethod: OrderPaymentMethod;
  payments?: PaymentSplit[];
  paymentStatus: 'en_attente' | 'solde';
  status: OrderStatus;
  createdAt: string;
  deliveredAt?: string;
  createdBySellerId: string;
  createdBySellerName: string;
  notes?: string;
  returnsHistory?: OrderReturn[];
  isModified?: boolean;
  updatedAt?: string;
  updatedBy?: string;
  cashSessionId?: string;
  boutiqueId?: string;
}

export interface OrderFullUpdatePayload {
  clientName: string;
  clientPhone: string;
  isDelivery: boolean;
  deliveryAddress: string;
  deliveryDriverId?: string;
  deliveryDriverName?: string;
  items: OrderItem[];
  subtotalAmount?: number;
  discount?: OrderDiscount | null;
  totalAmount: number;
  paymentMethod: OrderPaymentMethod;
  payments?: PaymentSplit[];
  status: 'en_cours' | 'livre_paye';
  notes?: string;
  newReturns?: Array<{
    clothingId: string;
    clothingName: string;
    size: string;
    quantity: number;
    unitPrice: number;
    reason: string;
    actionType: 'remboursement' | 'echange' | 'avoir';
  }>;
  refundPaymentMethod?: PaymentMethod;
  modificationNote?: string;
}

export interface CashCountBreakdown {
  b10000: number; // Quantité de coupures de 10 000 FCFA
  b5000: number;  // Quantité de coupures de 5 000 FCFA
  b2000: number;  // Quantité de coupures de 2 000 FCFA
  b1000: number;  // Quantité de coupures de 1 000 FCFA
  b500: number;   // Quantité de coupures de 500 FCFA
  coinsTotal: number; // Total pièces de monnaie en FCFA
}

export interface CashRegisterSession {
  id: string;
  storeId: string;
  sessionNumber: string; // ex: CS-2026-001
  date: string; // YYYY-MM-DD
  status: 'open' | 'closed';
  openedAt: string; // YYYY-MM-DD HH:mm
  openedByUserId: string;
  openedByUserName: string;
  openedByUserRole: UserRole;
  openingCashFund: number;
  openingInputMode: CashCountingMode;
  openingCountBreakdown?: CashCountBreakdown;
  openingNotes?: string;
  closedAt?: string;
  closedByUserId?: string;
  closedByUserName?: string;
  closingId?: string;
}

export interface ActiveCashSessionSummary {
  openingCashFund: number;
  cashSales: number;
  cashExpenses: number;
  cashRefunds: number;
  expectedCash: number;
  waveSales: number;
  waveExpenses: number;
  waveRefunds: number;
  waveNet: number;
  orangeMoneySales: number;
  orangeMoneyExpenses: number;
  orangeMoneyRefunds: number;
  orangeMoneyNet: number;
  totalSales: number;
  ordersCount: number;
  transactionsCount: number;
}

export interface CashRegisterClosing {
  id: string;
  storeId: string;
  sessionId?: string;
  sessionNumber?: string;
  closingNumber: string; // ex: Z-2026-001
  date: string; // YYYY-MM-DD
  openedAt?: string;
  openedByUserName?: string;
  closedAt: string; // YYYY-MM-DD HH:mm
  closedByUserId: string;
  closedByUserName: string;
  closedByUserRole: UserRole;

  // Fond de caisse initial à l'ouverture
  openingCashFund?: number;
  countingMode?: CashCountingMode;

  // Montants théoriques enregistrés par le système sur la session
  theoreticalCash: number;
  theoreticalCashExpenses?: number;
  theoreticalCashRefunds?: number;
  expectedCashTotal?: number;
  theoreticalWave: number;
  waveExpenses?: number;
  theoreticalOrangeMoney: number;
  orangeMoneyExpenses?: number;
  theoreticalTotalRevenue: number;
  ordersCount: number;

  // Billetage / Comptage physique
  countedCash: CashCountBreakdown;
  actualCashTotal: number;

  // Vérifications mobile money
  waveConfirmed: boolean;
  orangeMoneyConfirmed: boolean;

  // Écart de caisse (Physique - Attendu)
  cashDifference: number; // 0 = équilibré, >0 = excédent, <0 = manquant
  status: 'equilibre' | 'excedent' | 'manquant';

  notes?: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  address: string;
  totalSpent: number; // Total d'achats en FCFA
  ordersCount: number;
  loyaltyTier: 'vip' | 'fidele' | 'nouveau';
  loyaltyPoints: number;
  favoriteCategory?: string;
  notes?: string;
  createdAt: string;
  lastOrderDate?: string;
  boutiqueId?: string;
}

export interface Transaction {
  id: string;
  orderId?: string;
  invoiceNumber?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  clientName?: string;
  clientPhone?: string;
  deliveryDriverName?: string;
  sellerName?: string;
  timestamp: string;
  itemsSummary: string;
  type?: 'vente' | 'remboursement' | 'ajustement' | 'depense';
  expenseCategory?: string; // 'loyer' | 'electricite' | 'salaires' | 'emballages' | 'transport' | 'fournitures' | 'autre'
  cashSessionId?: string;
  isSplitPart?: boolean;
  boutiqueId?: string;
}

export interface SubscriptionPlan {
  id: 'starter' | 'pro' | 'enterprise';
  name: string;
  priceMonthly: number; // in FCFA
  badge?: string;
  description: string;
  features: string[];
  maxOrdersPerMonth: number;
  maxStaff: number;
  maxDrivers: number;
  isPopular?: boolean;
}

export interface BoutiqueTenant {
  id: string;
  name: string;
  city: string;
  country: string;
  phone: string;
  currency: string;
  planId: 'starter' | 'pro' | 'enterprise';
  subscriptionStatus: 'actif' | 'essai_gratuit' | 'expire' | 'suspendu';
  suspensionReason?: string;
  suspendedAt?: string;
  subscriptionExpiresAt: string;
  daysRemaining: number;
  autoRenew: boolean;
  createdAt: string;
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorName: string;
  role: UserRole;
  action: string;
  details: string;
  boutiqueId?: string;
}

export type ActiveTab = 'dashboard' | 'catalogue' | 'commandes' | 'livraisons' | 'clients' | 'comptabilite' | 'inventaire' | 'abonnement';

// ==========================================
// SUPER ADMIN SAAS PLATFORM MODELS
// ==========================================

export type SuperAdminSubTab = 
  | 'overview' 
  | 'boutiques' 
  | 'users' 
  | 'plans' 
  | 'payments' 
  | 'roles' 
  | 'support' 
  | 'audit' 
  | 'settings';

export interface PlatformSettings {
  id: string;
  platformName: string;
  legalEntityName: string;
  supportEmail: string;
  supportPhone: string;
  defaultCurrency: 'FCFA' | 'EUR' | 'USD';
  maintenanceMode: boolean;
  maintenanceMessage?: string;
  publicRegistrationOpen: boolean;
  freeTrialDays: number;
  allowTrialWithoutCard: boolean;
  notifyOnNewSignup: boolean;
  notifyOnPayment: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface PlatformPlan {
  id: string;
  name: string;
  priceMonthly: number; // en FCFA
  priceYearly?: number; // en FCFA
  badge?: string;
  description: string;
  features: string[];
  maxOrdersPerMonth: number;
  maxStaff: number;
  maxDrivers: number;
  maxProducts: number;
  maxBoutiques: number;
  isActive: boolean;
  isPopular?: boolean;
  updatedAt: string;
}

export interface PlatformPayment {
  id: string;
  transactionRef: string;
  boutiqueId: string;
  boutiqueName: string;
  payerName: string;
  payerEmail: string;
  amount: number;
  currency: string;
  paymentDate: string;
  paymentMethod: 'wave' | 'orange_money' | 'card' | 'bank_transfer' | 'cash';
  status: 'confirme' | 'en_attente' | 'echoue' | 'rembourse';
  planId: string;
  planName: string;
  period: string; // ex: "Octobre 2026"
  notes?: string;
}

export interface TicketReply {
  id: string;
  senderName: string;
  senderEmail: string;
  senderRole: 'superadmin' | 'owner' | 'manager' | 'support';
  message: string;
  timestamp: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string; // ex: TCK-2026-001
  boutiqueId: string;
  boutiqueName: string;
  requesterName: string;
  requesterEmail: string;
  subject: string;
  description: string;
  priority: 'urgente' | 'haute' | 'normale' | 'basse';
  status: 'nouveau' | 'en_cours' | 'resolu' | 'ferme';
  createdAt: string;
  updatedAt: string;
  replies: TicketReply[];
}

export interface PlatformAuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  resource: 'boutique' | 'user' | 'plan' | 'payment' | 'support' | 'settings' | 'auth';
  resourceId?: string;
  result: 'success' | 'failure';
  reason?: string;
  details: string;
}

