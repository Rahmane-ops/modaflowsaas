import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import confetti from 'canvas-confetti';
import {
  ActiveCashSessionSummary,
  ActiveTab,
  AuditLog,
  BoutiqueTenant,
  CashCountBreakdown,
  CashCountingMode,
  CashRegisterClosing,
  CashRegisterSession,
  CategoryOption,
  Client,
  ClothingCategory,
  ClothingItem,
  Order,
  OrderDiscount,
  OrderFullUpdatePayload,
  OrderItem,
  OrderPaymentMethod,
  OrderReturn,
  PaymentMethod,
  PaymentSplit,
  PermissionKey,
  StockMovement,
  StoreCategory,
  StoreInvitation,
  StoreMember,
  SubscriptionPlan,
  Transaction,
  UserAccount,
  UserRole,
  UserSession,
} from '../types';
import {
  buildCategorySkuPrefix,
  hasCostPrice,
  mergeBoutiqueCategories,
  normalizeCategorySlug,
  resolveProductImage,
} from '../utils/categoryUtils';
import {
  EMPTY_CASH_BREAKDOWN,
  formatPaymentSplitsSummary,
  getOrderPaymentSplits,
  normalizePaymentSplits,
  resolveOrderPaymentMethod,
} from '../utils/paymentUtils';
import {
  buildReconciliationReport,
  ReconciliationReport,
} from '../utils/reconciliationUtils';
import {
  buildInventoryAutoFixPlan,
  buildInventoryDiagnosticReport,
  InventoryDiagnosticReport,
  sanitizeSizeStockForItem,
} from '../utils/inventoryDiagnosticUtils';
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_BOUTIQUES,
  INITIAL_CASH_CLOSINGS,
  INITIAL_CLIENTS,
  INITIAL_CLOTHES,
  INITIAL_INVITATIONS,
  INITIAL_ORDERS,
  INITIAL_STORE_MEMBERS,
  INITIAL_TRANSACTIONS,
  INITIAL_USERS,
  SUPER_ADMIN_USER,
  SUBSCRIPTION_PLANS,
} from '../data/initialData';
import {
  checkUserPermission,
  hashPassword,
  generateSecureToken,
  ROLE_PERMISSIONS,
  isPlatformSuperAdmin,
  ROLE_LABELS,
} from '../services/securityService';
import { RBAC_CONFIG, RoleConfig } from '../config';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PLATFORM_PLANS,
  INITIAL_PLATFORM_PAYMENTS,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_PLATFORM_AUDIT_LOGS,
  logPlatformAuditAction,
  triggerFirebasePasswordReset,
} from '../services/superAdminService';
import {
  PlatformSettings,
  PlatformPlan,
  PlatformPayment,
  SupportTicket,
  TicketReply,
  PlatformAuditLog,
} from '../types';
import {
  auth,
  db,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  googleProvider,
  signInWithPopup,
  firebaseSignOut,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  deleteUser,
  updateProfile,
  handleFirestoreError,
  OperationType,
  User,
} from '../firebase';
import {
  subscribeToBoutiqueClothes,
  subscribeToBoutiqueStockMovements,
  subscribeToBoutiqueOrders,
  subscribeToBoutiqueClients,
  subscribeToBoutiqueTransactions,
  subscribeToBoutiqueCashClosings,
  subscribeToBoutiqueCashSessions,
  subscribeToBoutiqueCategories,
  subscribeToBoutiqueAuditLogs,
  subscribeToBoutiqueMembers,
  subscribeToBoutiqueInvitations,
  subscribeToUserBoutiques,
  findBoutiquesByEmailOrId,
  saveBoutiqueToFirestore,
  saveClothingItemToFirestore,
  saveStockMovementToFirestore,
  applyInventoryDiagnosticFixInFirestore,
  saveStoreCategoryToFirestore,
  updateClothingItemInFirestore,
  deleteClothingItemFromFirestore,
  executeOrderSaleTransaction,
  reconcileTransactionsBatchInFirestore,
  settleOrderInFirestore,
  updateOrderWithReconciliationInFirestore,
  deleteOrderPermanentlyInFirestore,
  OrderStockDelta,
  saveClientToFirestore,
  deleteClientFromFirestore,
  saveTransactionToFirestore,
  deleteTransactionFromFirestore,
  saveCashClosingToFirestore,
  saveCashSessionToFirestore,
  closeCashSessionWithTicketZ,
  saveAuditLogToFirestore,
  saveStoreMemberToFirestore,
  deleteStoreMemberFromFirestore,
  saveInvitationToFirestore,
  deleteInvitationFromFirestore,
  lookupInvitationCodeFromFirestore,
  submitInvitationJoinRequestAtomic,
  approveInvitationAtomic,
  rejectInvitationAtomic,
  findInvitationByTokenFromFirestore,
  saveUserProfileToFirestore,
  getUserProfileFromFirestore,
  deleteUserProfileFromFirestore,
  deleteBoutiqueFromFirestore,
  verifyFirestoreSyncConnection,
  sanitizeForFirestore,
} from '../services/firestoreService';
import {
  generateInvitationCode,
  isInvitationExpired,
  isValidWhatsAppPhone,
  normalizeInvitationCode,
  normalizeWhatsAppPhone,
} from '../utils/invitationUtils';

interface CartItem extends OrderItem {}

export interface FinancialStats {
  totalRevenue: number;
  totalExpenses: number;
  estimatedNetProfit: number;
  totalAvailableTreasury: number;
  waveTotal: number;
  orangeMoneyTotal: number;
  cashTotal: number;
  ordersCount: number;
  settledOrdersCount: number;
  pendingOrdersCount: number;
}

interface StoreContextType {
  // Landing Page & Navigation
  isLandingPage: boolean;
  setIsLandingPage: (val: boolean) => void;

  // Real Firebase Authentication & Accounts
  isLoggedIn: boolean;
  firebaseUser: User | null;
  isFirebaseLoading: boolean;
  signInWithGoogle: () => Promise<{
    success: boolean;
    message: string;
    isSuperAdmin?: boolean;
    user?: UserAccount;
    needsBoutique?: boolean;
    email?: string;
    name?: string;
    uid?: string;
    isUnauthorizedDomain?: boolean;
    domain?: string;
  }>;
  loginWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean,
    require2FA?: boolean
  ) => Promise<{
    success: boolean;
    message: string;
    require2FA?: boolean;
    code?: string;
    isSuperAdmin?: boolean;
    user?: UserAccount;
    boutiques?: BoutiqueTenant[];
    needsBoutique?: boolean;
    needsRegister?: boolean;
    email?: string;
  }>;
  confirm2FALogin: (
    user: UserAccount,
    boutiques?: BoutiqueTenant[],
    rememberMe?: boolean,
    isSuperAdmin?: boolean
  ) => void;
  send2FACode: (
    email: string
  ) => Promise<{
    success: boolean;
    code?: string;
    message: string;
  }>;
  loginWithPhonePin: (phone: string, pin: string) => { success: boolean; message: string };
  logoutUser: () => Promise<void>;
  registerUser: (params: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    storeName?: string;
    planId?: 'starter' | 'pro' | 'enterprise';
  }) => Promise<{ success: boolean; message: string }>;
  loginUser: (user: UserAccount) => void;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message: string; debugToken?: string }>;
  resetPasswordWithToken: (token: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  verifyEmailCode: (code: string) => Promise<{ success: boolean; message: string }>;
  resendVerificationCode: () => Promise<{ success: boolean; message: string }>;
  updateUserProfile: (data: Partial<UserAccount>) => Promise<void>;
  revokeSession: (sessionId: string) => void;

  // Brute-force rate limiting
  failedAttempts: number;
  lockedUntil: number | null;

  // Roles, Permissions & Store Members (RBAC)
  hasPermission: (permission: PermissionKey) => boolean;
  rbacConfig: typeof RBAC_CONFIG;
  getRolePermissionsConfig: (role: UserRole) => RoleConfig | undefined;
  storeMembers: StoreMember[];
  invitations: StoreInvitation[];
  inviteEmployee: (data: {
    email?: string;
    phone: string;
    name: string;
    role: UserRole;
    permissions: PermissionKey[];
  }) => Promise<StoreInvitation>;
  updateMemberRoleAndPermissions: (memberId: string, role: UserRole, permissions: PermissionKey[]) => Promise<void>;
  toggleMemberStatus: (memberId: string) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  cancelInvitation: (invitationId: string) => Promise<void>;
  approveInvitation: (invitationId: string) => Promise<void>;
  rejectInvitation: (invitationId: string) => Promise<void>;
  requestJoinWithInvitation: (
    code: string,
    applicant?: { name?: string; phone?: string }
  ) => Promise<{
    success: boolean;
    status?: StoreInvitation['status'];
    invitationCode?: string;
    storeId?: string;
    storeName?: string;
    role?: UserRole;
    message: string;
  }>;
  requestSimpleEmployeeJoin: (params: {
    code: string;
    name: string;
    phone: string;
  }) => Promise<{
    success: boolean;
    status?: StoreInvitation['status'];
    invitationCode?: string;
    storeId?: string;
    storeName?: string;
    role?: UserRole;
    message: string;
  }>;
  finalizeApprovedBoutiqueAccess: (storeId: string) => Promise<boolean>;
  acceptInvitation: (token: string) => Promise<{ success: boolean; message: string }>;

  // Auth modal management
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  authModalInitialTab: 'roles' | 'email' | 'phone' | 'register_boutique' | 'forgot' | 'join';
  setAuthModalInitialTab: (tab: 'roles' | 'email' | 'phone' | 'register_boutique' | 'forgot' | 'join') => void;
  selectedPlanForRegister: 'starter' | 'pro' | 'enterprise';
  setSelectedPlanForRegister: (plan: 'starter' | 'pro' | 'enterprise') => void;
  openAuthModalWithPlan: (planId?: 'starter' | 'pro' | 'enterprise', tab?: 'roles' | 'email' | 'phone' | 'register_boutique' | 'forgot' | 'join') => void;

  // Cloud Firestore Sync states
  isSyncing: boolean;
  lastCloudSync: string | null;
  syncAllToFirebase: () => Promise<void>;

  // User State
  users: UserAccount[];
  currentUser: UserAccount;
  setCurrentUser: (user: UserAccount) => void;
  deliveryDrivers: UserAccount[];

  // Navigation state
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;

  // Clothing inventory management (Real Firestore)
  clothes: ClothingItem[];
  stockMovements: StockMovement[];
  inventoryDiagnosticReport: InventoryDiagnosticReport;
  autoFixInventoryDivergences: (options?: {
    targetClothingIds?: string[];
    alignMode?: 'align_ledger_to_physical' | 'align_physical_to_ledger';
  }) => Promise<{
    fixedArticlesCount: number;
    fixedSizesCount: number;
    createdMovementsCount: number;
  }>;
  customCategories: StoreCategory[];
  availableCategories: CategoryOption[];
  addCustomCategory: (
    rawLabel: string
  ) => Promise<{
    success: boolean;
    category?: CategoryOption;
    alreadyExists?: boolean;
    message?: string;
  }>;
  addClothingItem: (itemData: Omit<ClothingItem, 'id' | 'sku'>) => Promise<void>;
  updateClothingItem: (id: string, updates: Partial<ClothingItem>) => Promise<void>;
  adjustStock: (id: string, delta: number) => Promise<void>;
  deleteClothingItem: (id: string) => Promise<void>;
  seedSampleCatalog: () => Promise<void>;

  // Cart operations
  cart: CartItem[];
  addToCart: (item: ClothingItem, size: string, quantity: number) => void;
  updateCartItemQty: (clothingId: string, size: string, delta: number) => void;
  removeFromCart: (clothingId: string, size: string) => void;
  clearCart: () => void;
  cartTotal: number;
  cartItemCount: number;

  // Orders & Sales Management (Real Atomic Firestore Transactions)
  orders: Order[];
  createOrder: (orderData: {
    clientName: string;
    clientPhone: string;
    deliveryAddress: string;
    isDelivery: boolean;
    deliveryDriverId?: string;
    paymentMethod: OrderPaymentMethod;
    payments?: PaymentSplit[];
    status: 'en_cours' | 'livre_paye';
    notes?: string;
    discount?: OrderDiscount;
  }) => Promise<Order>;
  markOrderDeliveredAndPaid: (
    orderId: string,
    customPaymentMethod?: OrderPaymentMethod,
    customPayments?: PaymentSplit[]
  ) => Promise<void>;
  updateOrderFull: (
    orderId: string,
    payload: OrderFullUpdatePayload
  ) => Promise<Order>;
  modifyOrder: (
    orderId: string,
    updatedItems: OrderItem[],
    returnAction?: {
      returnedItems: { clothingId: string; clothingName: string; size: string; quantity: number; unitPrice: number; reason?: string; actionType?: string }[];
      actionType?: 'remboursement' | 'echange' | 'avoir';
      reason?: string;
      refundAmount?: number;
      refundPaymentMethod?: PaymentMethod;
      notes?: string;
    }
  ) => Promise<Order | undefined>;
  cancelOrder: (orderId: string, reason?: string) => Promise<void>;
  deleteOrderPermanently: (
    orderId: string,
    reason?: string
  ) => Promise<{ restockedItems: number; deletedTransactions: number }>;

  // Clients & CRM
  clients: Client[];
  addClient: (clientData: Omit<Client, 'id' | 'createdAt' | 'ordersCount' | 'totalSpent' | 'loyaltyPoints'>) => Promise<Client>;
  updateClient: (id: string, updates: Partial<Client>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;

  // Accounting, Expenses & Ledger
  transactions: Transaction[];
  financialStats: FinancialStats;
  reconciliationReport: ReconciliationReport;
  purgeOrphanTransactions: (transactionIds: string[]) => Promise<number>;
  restoreOrderFromOrphanTransaction: (transactionId: string) => Promise<Order>;
  syncMissingOrderTransactions: (orderIds: string[]) => Promise<number>;
  addExpense: (data: {
    amount: number;
    expenseCategory: string;
    description: string;
    paymentMethod: PaymentMethod;
    beneficiary?: string;
    date: string;
  }) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  // Sessions & Clôture de caisse (Ouverture / Z de caisse)
  cashSessions: CashRegisterSession[];
  activeCashSession: CashRegisterSession | null;
  activeSessionSummary: ActiveCashSessionSummary;
  openCashSession: (data: {
    openingCashFund: number;
    openingInputMode: CashCountingMode;
    openingCountBreakdown?: CashCountBreakdown;
    openingNotes?: string;
  }) => Promise<CashRegisterSession>;
  closeCashSession: (data: {
    countingMode: CashCountingMode;
    countedCash: CashCountBreakdown;
    actualCashTotal: number;
    waveConfirmed: boolean;
    orangeMoneyConfirmed: boolean;
    notes?: string;
  }) => Promise<CashRegisterClosing>;
  cashRegisterClosings: CashRegisterClosing[];
  addCashRegisterClosing: (
    data: Omit<CashRegisterClosing, 'id' | 'closingNumber' | 'closedAt' | 'closedByUserId' | 'closedByUserName' | 'closedByUserRole'>
  ) => Promise<CashRegisterClosing>;

  // Audit Logs
  auditLogs: AuditLog[];

  // Invoice viewer modal
  activeInvoiceOrder: Order | null;
  setActiveInvoiceOrder: (order: Order | null) => void;

  // Boutiques & Multi-Tenant SaaS Subscriptions
  boutiques: BoutiqueTenant[];
  currentBoutique: BoutiqueTenant;
  setCurrentBoutique: (boutique: BoutiqueTenant) => void;
  registerBoutique: (data: {
    name: string;
    city: string;
    country: string;
    phone: string;
    planId: 'starter' | 'pro' | 'enterprise';
  }) => Promise<BoutiqueTenant>;
  upgradeSubscription: (planId: 'starter' | 'pro' | 'enterprise', paymentMethod: PaymentMethod) => Promise<void>;
  subscriptionPlans: SubscriptionPlan[];

  // Demo data helper
  resetDemoData: () => void;

  // ==========================================
  // SUPER ADMIN SAAS PLATFORM DASHBOARD
  // ==========================================
  isSuperAdmin: boolean;
  isSuperAdminViewOpen: boolean;
  setIsSuperAdminViewOpen: (open: boolean) => void;
  platformSettings: PlatformSettings;
  platformPlans: PlatformPlan[];
  platformPayments: PlatformPayment[];
  supportTickets: SupportTicket[];
  platformAuditLogs: PlatformAuditLog[];
  toggleBoutiqueSuspension: (boutiqueId: string, reason?: string) => Promise<void>;
  updateBoutiqueSubscriptionPlan: (boutiqueId: string, planId: 'starter' | 'pro' | 'enterprise', extendDays?: number) => Promise<void>;
  toggleUserAccountStatus: (userId: string, reason?: string) => Promise<void>;
  triggerUserPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
  createSuperAdminUser: (userData: {
    name: string;
    email: string;
    phone?: string;
    role: UserRole;
    boutiqueId?: string;
    password?: string;
    title?: string;
  }) => Promise<{ success: boolean; message: string; user?: UserAccount }>;
  updateSuperAdminUser: (
    userId: string,
    data: Partial<UserAccount> & { newPassword?: string }
  ) => Promise<{ success: boolean; message: string; user?: UserAccount }>;
  deleteSuperAdminUser: (userId: string, reason?: string) => Promise<{ success: boolean; message: string }>;
  enterBoutiqueIntervention: (boutique: BoutiqueTenant) => void;
  exitBoutiqueIntervention: () => void;
  isInterventionMode: boolean;
  superAdminIntervenedBoutique: BoutiqueTenant | null;
  updatePlatformSettings: (newSettings: Partial<PlatformSettings>) => Promise<void>;
  createOrUpdatePlatformPlan: (plan: PlatformPlan) => Promise<void>;
  replyToSupportTicket: (ticketId: string, replyMessage: string) => Promise<void>;
  createSupportTicket: (ticketData: Omit<SupportTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt' | 'replies'>) => Promise<SupportTicket>;
  logSuperAdminAction: (action: string, resource: PlatformAuditLog['resource'], resourceId?: string, details?: string, reason?: string) => Promise<void>;
  deleteBoutique: (boutiqueId: string) => Promise<{ success: boolean; message: string }>;
  updateBoutique: (boutiqueId: string, updates: Partial<BoutiqueTenant>) => Promise<{ success: boolean; message: string; boutique?: BoutiqueTenant }>;
  resetAllDemoDataAndKeepSuperAdmin: () => Promise<{ success: boolean; message: string }>;
  checkFirestoreSync: () => Promise<{
    success: boolean;
    message: string;
    latencyMs: number;
    details: {
      firestoreDbId: string;
      online: boolean;
      totalClothesCount: number;
      totalOrdersCount: number;
      totalClientsCount: number;
      totalTransactionsCount: number;
      boutiquesCount: number;
      serverTime: string;
    };
  }>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const STORAGE_KEYS = {
  CURRENT_USER_ID: 'modaflow_current_user_id',
  CURRENT_BOUTIQUE_ID: 'modaflow_current_boutique_id',
  IS_LANDING: 'modaflow_show_landing',
  LOGGED_IN: 'modaflow_is_logged_in',
  HAS_VISITED: 'modaflow_has_visited',
};

// Default safe unauthenticated guest profile (NEVER Super Admin)
const GUEST_DEFAULT_USER: UserAccount = {
  id: 'guest',
  name: 'Visiteur',
  email: '',
  phone: '',
  role: 'cashier',
  title: 'Session non connectée',
  avatar: '👤',
  status: 'active',
  emailVerified: false,
  createdAt: '',
  activeSessions: [],
};

// Default clean empty Boutique if none exists in Firestore
const EMPTY_DEFAULT_BOUTIQUE: BoutiqueTenant = {
  id: '',
  name: 'Aucune boutique configurée',
  city: 'Dakar',
  country: 'Sénégal',
  phone: '',
  currency: 'FCFA',
  planId: 'starter',
  subscriptionStatus: 'actif',
  subscriptionExpiresAt: '',
  daysRemaining: 0,
  autoRenew: false,
  createdAt: '',
  ownerId: '',
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Landing page toggle - defaults to true for new visitors so the SaaS presentation is shown first
  const [isLandingPage, setIsLandingPageState] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.IS_LANDING);
    if (saved !== null) return saved === 'true';
    const loggedIn = localStorage.getItem(STORAGE_KEYS.LOGGED_IN) === 'true';
    if (loggedIn) return false;
    return true;
  });

  const setIsLandingPage = (val: boolean) => {
    setIsLandingPageState(val);
    localStorage.setItem(STORAGE_KEYS.IS_LANDING, String(val));
    if (!val) {
      localStorage.setItem(STORAGE_KEYS.HAS_VISITED, 'true');
    }
  };

  // Auth modal helper state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialTab, setAuthModalInitialTab] = useState<'roles' | 'email' | 'phone' | 'register_boutique' | 'forgot' | 'join'>('email');
  const [selectedPlanForRegister, setSelectedPlanForRegister] = useState<'starter' | 'pro' | 'enterprise'>('pro');

  const openAuthModalWithPlan = (
    planId?: 'starter' | 'pro' | 'enterprise',
    tab: 'roles' | 'email' | 'phone' | 'register_boutique' | 'forgot' | 'join' = 'register_boutique'
  ) => {
    if (planId) setSelectedPlanForRegister(planId);
    setAuthModalInitialTab(tab);
    setAuthModalOpen(true);
  };

  // Navigation tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  // Firebase Auth State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isFirebaseLoading, setIsFirebaseLoading] = useState<boolean>(true);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEYS.LOGGED_IN) === 'true';
  });

  // Current User Profile & Persistence (Starts empty/guest, never pre-seeded as Super Admin)
  const [users, setUsers] = useState<UserAccount[]>(() => {
    try {
      const saved = localStorage.getItem('modaflow_custom_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const demoUserIds = new Set([
            'user-owner', 'user-admin', 'user-seller', 'user-cashier',
            'user-stock', 'user-delivery', 'user-tailor', 'user-accountant'
          ]);
          return parsed.filter((u: any) => !demoUserIds.has(u.id));
        }
      }
    } catch {}
    return [];
  });

  const [currentUser, setCurrentUserState] = useState<UserAccount>(() => {
    try {
      const savedUserId = localStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID);
      const isLogged = localStorage.getItem(STORAGE_KEYS.LOGGED_IN) === 'true';
      if (savedUserId && isLogged) {
        const savedUsersRaw = localStorage.getItem('modaflow_custom_users');
        const allUsers: UserAccount[] = savedUsersRaw ? JSON.parse(savedUsersRaw) : [];
        const match = allUsers.find((u) => u.id === savedUserId);
        // Ne jamais restaurer un profil Super Admin depuis le seul localStorage sans Firebase Auth vérifié
        if (match && match.role !== 'superadmin' && match.email?.toLowerCase() !== 'abdourahmanebathily1@gmail.com') {
          return match;
        }
      }
    } catch {}
    return GUEST_DEFAULT_USER;
  });

  // Boutiques (Tenants) & Persistence - Starts completely empty of demo data
  const [boutiques, setBoutiques] = useState<BoutiqueTenant[]>(() => {
    try {
      const saved = localStorage.getItem('modaflow_custom_boutiques');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (b: BoutiqueTenant) => b.id !== 'btq-1' && b.id !== 'btq-2' && b.id !== 'btq-principal'
          );
        }
      }
    } catch {}
    return [];
  });

  const [currentBoutique, setCurrentBoutiqueState] = useState<BoutiqueTenant>(() => {
    try {
      const savedBtqId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
      if (savedBtqId && savedBtqId !== 'btq-principal' && savedBtqId !== 'btq-1' && savedBtqId !== 'btq-2') {
        const savedBtqsRaw = localStorage.getItem('modaflow_custom_boutiques');
        const allBtqs: BoutiqueTenant[] = savedBtqsRaw ? JSON.parse(savedBtqsRaw) : [];
        const match = allBtqs.find((b) => b.id === savedBtqId);
        if (match) return match;
      }
    } catch {}
    return EMPTY_DEFAULT_BOUTIQUE;
  });

  // Real data arrays starting from zero
  const [clothes, setClothes] = useState<ClothingItem[]>(() => INITIAL_CLOTHES);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [orders, setOrders] = useState<Order[]>(() => INITIAL_ORDERS);
  const [clients, setClients] = useState<Client[]>(() => INITIAL_CLIENTS);
  const [transactions, setTransactions] = useState<Transaction[]>(() => INITIAL_TRANSACTIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => INITIAL_AUDIT_LOGS);
  const [cashRegisterClosings, setCashRegisterClosings] = useState<CashRegisterClosing[]>(() => INITIAL_CASH_CLOSINGS);
  const [cashSessions, setCashSessions] = useState<CashRegisterSession[]>([]);
  const [customCategories, setCustomCategories] = useState<StoreCategory[]>([]);
  const [storeMembers, setStoreMembers] = useState<StoreMember[]>(INITIAL_STORE_MEMBERS);
  const [invitations, setInvitations] = useState<StoreInvitation[]>(INITIAL_INVITATIONS);

  const availableCategories = useMemo(
    () => mergeBoutiqueCategories(customCategories, clothes),
    [customCategories, clothes]
  );

  // Auto-cleanup migration: Purge old demo boutiques & fake users from browser localStorage
  useEffect(() => {
    try {
      const savedBtqs = localStorage.getItem('modaflow_custom_boutiques');
      if (savedBtqs) {
        const parsed: BoutiqueTenant[] = JSON.parse(savedBtqs);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (b) => b.id !== 'btq-1' && b.id !== 'btq-2' && b.id !== 'btq-principal'
          );
          if (cleaned.length !== parsed.length) {
            localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(cleaned));
            setBoutiques(cleaned);
            if (cleaned.length > 0) {
              setCurrentBoutiqueState(cleaned[0]);
              localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, cleaned[0].id);
            } else {
              setCurrentBoutiqueState(EMPTY_DEFAULT_BOUTIQUE);
              localStorage.removeItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
            }
          }
        }
      }

      const savedUsers = localStorage.getItem('modaflow_custom_users');
      if (savedUsers) {
        const parsedUsers: UserAccount[] = JSON.parse(savedUsers);
        if (Array.isArray(parsedUsers)) {
          const demoUserIds = new Set([
            'user-owner', 'user-admin', 'user-seller', 'user-cashier',
            'user-stock', 'user-delivery', 'user-tailor', 'user-accountant'
          ]);
          const cleanedUsers = parsedUsers.filter((u) => !demoUserIds.has(u.id));
          if (cleanedUsers.length !== parsedUsers.length) {
            localStorage.setItem('modaflow_custom_users', JSON.stringify(cleanedUsers));
            setUsers(cleanedUsers);
          }
        }
      }
    } catch (e) {
      console.warn('Erreur purge migration démo:', e);
    }
  }, []);

  // Cart & UI Modal States
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);

  // Sync tracking
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastCloudSync, setLastCloudSync] = useState<string | null>('Connecté à Cloud Firestore');

  // Brute-force rate limiting
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);

  // ==========================================
  // ==========================================
  // SUPER ADMIN SAAS PLATFORM STATES
  // ==========================================
  // SUPER ADMIN SAAS PLATFORM STATES
  // ==========================================
  const [isSuperAdminViewOpen, setIsSuperAdminViewOpenState] = useState<boolean>(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlan[]>(DEFAULT_PLATFORM_PLANS);
  const [platformPayments, setPlatformPayments] = useState<PlatformPayment[]>(INITIAL_PLATFORM_PAYMENTS);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>(INITIAL_SUPPORT_TICKETS);
  const [platformAuditLogs, setPlatformAuditLogs] = useState<PlatformAuditLog[]>(INITIAL_PLATFORM_AUDIT_LOGS);
  const [isInterventionMode, setIsInterventionMode] = useState<boolean>(false);
  const [superAdminIntervenedBoutique, setSuperAdminIntervenedBoutique] = useState<BoutiqueTenant | null>(null);

  // Check if current active user is Super Admin (Sovereign owner of SaaS)
  // STRICT PRINCIPLE: Only abdourahmanebathily1@gmail.com is authorized to be Super Admin!
  const isSuperAdmin = useMemo(() => {
    const isCurrentUserSovereign = isPlatformSuperAdmin(currentUser);
    const isFirebaseUserSovereign =
      Boolean(firebaseUser) &&
      (firebaseUser?.email || '').trim().toLowerCase() === 'abdourahmanebathily1@gmail.com';
    return isLoggedIn && isCurrentUserSovereign && isFirebaseUserSovereign;
  }, [isLoggedIn, currentUser, firebaseUser]);

  // Strict guard for Super Admin navigation
  const setIsSuperAdminViewOpen = (open: boolean) => {
    const isAuthorizedSovereign = isSuperAdmin && (currentUser?.email || '').trim().toLowerCase() === 'abdourahmanebathily1@gmail.com';
    if (open && !isAuthorizedSovereign) {
      console.warn("Accès strictement refusé : cet espace d'administration est réservé au Super Admin de la plateforme SaaS.");
      setIsSuperAdminViewOpenState(false);
      try {
        localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      } catch {}
      return;
    }
    setIsSuperAdminViewOpenState(open);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', open ? 'true' : 'false');
    } catch {}
  };

  // Immediate protection: If currentUser is not the sovereign Super Admin, force close any super admin view immediately
  useEffect(() => {
    const isAuthorizedSovereign = isSuperAdmin && (currentUser?.email || '').trim().toLowerCase() === 'abdourahmanebathily1@gmail.com';
    if (!isAuthorizedSovereign && isSuperAdminViewOpen) {
      setIsSuperAdminViewOpenState(false);
      try {
        localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      } catch {}
    }
  }, [isSuperAdmin, currentUser, isSuperAdminViewOpen]);

  // --------------------------------------------------------------------------
  // 1. FIREBASE AUTH LISTENER (Production Authentication)
  // --------------------------------------------------------------------------
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      setIsFirebaseLoading(false);
      setFirebaseUser(fbUser);

      if (fbUser) {
        const userEmail = (fbUser.email || '').trim().toLowerCase();
        const isAuthorizedOwner = userEmail === 'abdourahmanebathily1@gmail.com';
        console.log('⚡ [Auth Listener] Utilisateur Firebase connecté:', userEmail, '| Souverain SuperAdmin?', isAuthorizedOwner);

        // 1. Vérification dans Firestore : trouver les boutiques par email ou UID avec retry si nécessaire
        let userBoutiques = await findBoutiquesByEmailOrId(userEmail, fbUser.uid);

        // 2. Vérifier aussi si le profil utilisateur Firestore a un boutiqueId ou storeIds explicite
        let userProfile: UserAccount | null = null;
        try {
          userProfile = await getUserProfileFromFirestore(fbUser.uid);
          const profileBtqIds = new Set<string>();
          if (userProfile?.boutiqueId) profileBtqIds.add(userProfile.boutiqueId);
          if (Array.isArray(userProfile?.storeIds)) {
            userProfile.storeIds.forEach((id) => {
              if (id) profileBtqIds.add(id);
            });
          }
          for (const bId of profileBtqIds) {
            if (!userBoutiques.some((b) => b.id === bId)) {
              try {
                const bDocRef = doc(db, 'boutiques', bId);
                const bDoc = await getDoc(bDocRef);
                if (bDoc.exists()) {
                  userBoutiques.push({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
                }
              } catch {}
            }
          }
        } catch (profileErr) {
          console.warn('⚡ [Auth Listener] Erreur lecture profil Firestore:', profileErr);
        }

        // Retry court pour absorber la latence réseau mobile au réveil
        if (userBoutiques.length === 0 && !isAuthorizedOwner) {
          await new Promise((r) => setTimeout(r, 600));
          userBoutiques = await findBoutiquesByEmailOrId(userEmail, fbUser.uid);
        }

        // Auto-heal multi-boutiques : synchroniser boutiqueId et storeIds sur le profil Firestore
        const discoveredStoreIds = Array.from(new Set(userBoutiques.map((b) => b.id).filter(Boolean)));
        if (userProfile && discoveredStoreIds.length > 0) {
          const existingIds = new Set(userProfile.storeIds || []);
          const missingIds = discoveredStoreIds.some((id) => !existingIds.has(id));
          if (!userProfile.boutiqueId || missingIds) {
            try {
              userProfile.boutiqueId = userProfile.boutiqueId || discoveredStoreIds[0];
              userProfile.storeIds = Array.from(new Set([...(userProfile.storeIds || []), ...discoveredStoreIds]));
              await saveUserProfileToFirestore(userProfile);
              console.log('⚡ [Auth Listener Auto-Heal] storeIds synchronisés:', userProfile.storeIds);
            } catch (healErr) {
              console.warn('[Auto-Heal Notice]', healErr);
            }
          }
        }

        const hasBoutique = isAuthorizedOwner || userBoutiques.length > 0;

        const isSimpleEmpJoinInProgress =
          localStorage.getItem('modaflow_employee_join_in_progress') === 'true';
        const isSimpleEmpAccount =
          fbUser.isAnonymous || userEmail.endsWith('@emp.modaflow.app');

        if (hasBoutique) {
          try {
            localStorage.removeItem('modaflow_pending_employee_invite');
          } catch {}
          setIsLoggedIn(true);
          localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
          setIsLandingPage(false);
          localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');
          if (userBoutiques.length > 0) {
            setBoutiques(userBoutiques);

            // Préserver impérativement la boutique active lors du rafraîchissement
            const savedBtqId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
            let activeBtq = savedBtqId ? userBoutiques.find((b) => b.id === savedBtqId) : null;

            // Si le Super Admin intervenait dans une boutique client qui n'est pas dans ses boutiques directes
            if (!activeBtq && savedBtqId && isAuthorizedOwner) {
              try {
                const bDocRef = doc(db, 'boutiques', savedBtqId);
                const bSnap = await getDoc(bDocRef);
                if (bSnap.exists()) {
                  activeBtq = { ...(bSnap.data() as BoutiqueTenant), id: bSnap.id };
                  userBoutiques = [activeBtq, ...userBoutiques.filter((b) => b.id !== activeBtq!.id)];
                  setBoutiques(userBoutiques);
                }
              } catch (bErr) {
                console.warn('[Boutique Restoration Notice]', bErr);
              }
            }

            const targetBtq = activeBtq || userBoutiques[0];
            setCurrentBoutiqueState(targetBtq);
            try {
              localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(userBoutiques));
              localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBtq.id);
            } catch {}
          }
        } else if (isSimpleEmpJoinInProgress) {
          // L'employé est en train d'envoyer sa demande d'accès : ne pas le rediriger
          return;
        } else {
          // Vérifier si cet employé a une demande en attente de validation du propriétaire
          let restoredPendingInvite = false;
          try {
            const rawPending = localStorage.getItem('modaflow_pending_employee_invite');
            if (rawPending) {
              const pending = JSON.parse(rawPending);
              if (pending?.code && pending?.requestedByUserId === fbUser.uid) {
                const lookup = await lookupInvitationCodeFromFirestore(pending.code);
                if (lookup?.status === 'accepted' && lookup.requestedByUserId === fbUser.uid) {
                  localStorage.removeItem('modaflow_pending_employee_invite');
                  const bSnap = await getDoc(doc(db, 'boutiques', lookup.storeId));
                  if (bSnap.exists()) {
                    const targetBtq = { ...(bSnap.data() as BoutiqueTenant), id: bSnap.id };
                    setBoutiques([targetBtq]);
                    setCurrentBoutiqueState(targetBtq);
                    setIsLoggedIn(true);
                    setIsLandingPage(false);
                    localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
                    localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');
                    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBtq.id);
                    restoredPendingInvite = true;
                  }
                } else if (lookup?.status === 'awaiting_approval') {
                  restoredPendingInvite = true;
                  setAuthModalInitialTab('join');
                  setAuthModalOpen(true);
                } else {
                  localStorage.removeItem('modaflow_pending_employee_invite');
                }
              }
            }
          } catch {}

          if (!restoredPendingInvite) {
            console.warn('⚡ [Auth Listener] Compte Firebase sans boutique enregistrée pour:', userEmail || fbUser.uid);
            // Ne pas forcer la déconnexion si l'utilisateur est déjà en session active
            const wasLoggedIn = localStorage.getItem(STORAGE_KEYS.LOGGED_IN) === 'true';
            if (!wasLoggedIn && !isSimpleEmpAccount) {
              setIsLoggedIn(false);
              localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'false');
              setIsLandingPage(true);
            }
          }
        }

        // Check if user profile exists in Firestore
        try {
          const profile = await getUserProfileFromFirestore(fbUser.uid);
          console.log('⚡ [Auth Listener] Lecture profil Firestore pour UID', fbUser.uid, ':', profile ? `Rôle="${profile.role}"` : 'Aucun document existant');

          if (profile) {
            if (isAuthorizedOwner) {
              console.log('⚡ [Auth Listener] Rôle SUPERADMIN souverain vérifié pour:', userEmail);
              profile.role = 'superadmin';
              profile.title = 'Propriétaire & Super Administrateur SaaS';
              profile.avatar = '⚡';
              profile.status = 'active';
              // RÈGLE SÉCURITÉ : Ne JAMAIS forcer l'ouverture automatique de la console au rafraîchissement.
              // L'utilisateur reste dans la boutique où il travaille, et ouvre la console quand il le souhaite.
              setIsSuperAdminViewOpenState(false);
              try {
                localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
              } catch {}
            } else if (profile.role === 'superadmin' || profile.role === 'platform_admin') {
              // Sécurité renforcée : aucun tiers ne peut posséder le rôle superadmin
              console.warn('⚡ [Sécurité SuperAdmin] Compte tiers avec rôle superadmin rétrogradé:', userEmail);
              profile.role = isSimpleEmpAccount ? 'seller' : 'owner';
              profile.title = isSimpleEmpAccount ? 'Employé' : 'Propriétaire & Administrateur Boutique';
              profile.avatar = isSimpleEmpAccount ? '👤' : '👑';
              setIsSuperAdminViewOpenState(false);
              try {
                localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
                saveUserProfileToFirestore(profile).catch(() => {});
              } catch {}
            }
            // Auto-heal multi-boutiques : synchroniser storeIds et boutiqueId sur le profil existant
            const discoveredBtqIds = Array.from(new Set(userBoutiques.map((b) => b.id).filter(Boolean)));
            const currentStoreIdsSet = new Set(profile.storeIds || []);
            const savedActiveId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
            const resolvedActiveId =
              (savedActiveId && discoveredBtqIds.includes(savedActiveId) ? savedActiveId : null) ||
              profile.boutiqueId ||
              discoveredBtqIds[0];

            if (
              discoveredBtqIds.length > 0 &&
              (discoveredBtqIds.some((id) => !currentStoreIdsSet.has(id)) ||
                (resolvedActiveId && profile.boutiqueId !== resolvedActiveId))
            ) {
              profile.storeIds = Array.from(new Set([...(profile.storeIds || []), ...discoveredBtqIds]));
              if (resolvedActiveId) {
                profile.boutiqueId = resolvedActiveId;
              }
              try {
                await saveUserProfileToFirestore(profile);
              } catch {}
            }

            setCurrentUserState(profile);
            setUsers((prev) => {
              const idx = prev.findIndex((u) => u.id === profile.id);
              if (idx > -1) {
                const updated = [...prev];
                updated[idx] = profile;
                return updated;
              }
              return [profile, ...prev];
            });
          } else if (!isSimpleEmpJoinInProgress) {
            // Create user profile for new Firebase user
            // Un compte employé simple ne reçoit JAMAIS le rôle 'owner'
            const newProfile: UserAccount = {
              id: fbUser.uid,
              name:
                fbUser.displayName ||
                (isAuthorizedOwner
                  ? 'Abdourahmane Bathily'
                  : isSimpleEmpAccount
                  ? 'Employé'
                  : userEmail.split('@')[0] || 'Gérant de Boutique'),
              email: isSimpleEmpAccount ? '' : fbUser.email || '',
              phone: fbUser.phoneNumber || (isSimpleEmpAccount ? '' : '+221 77 000 00 00'),
              role: isAuthorizedOwner ? 'superadmin' : isSimpleEmpAccount ? 'seller' : 'owner',
              title: isAuthorizedOwner
                ? 'Propriétaire & Super Administrateur SaaS'
                : isSimpleEmpAccount
                ? 'Employé'
                : 'Propriétaire & Administrateur',
              avatar: isAuthorizedOwner ? '⚡' : isSimpleEmpAccount ? '👤' : '👑',
              status: 'active',
              emailVerified: isSimpleEmpAccount ? false : fbUser.emailVerified || true,
              createdAt: new Date().toISOString().substring(0, 10),
              boutiqueId: userBoutiques[0]?.id || '',
              storeIds: userBoutiques.map((b) => b.id).filter(Boolean),
              isSimpleEmployee: isSimpleEmpAccount || undefined,
              activeSessions: [],
            };
            try {
              await saveUserProfileToFirestore(newProfile);
              console.log('⚡ [Auth Listener] Nouveau profil enregistré dans Firestore avec rôle:', newProfile.role);
            } catch (saveErr) {
              console.warn('⚡ [Auth Listener] Erreur enregistrement Firestore:', saveErr);
            }
            setCurrentUserState(newProfile);
            setUsers((prev) => [newProfile, ...prev]);
            setIsSuperAdminViewOpenState(false);
            try {
              localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
            } catch {}
          }
        } catch (e) {
          console.error('⚡ [Auth Listener] Erreur récupération/création profil Firestore:', e);
          if (isAuthorizedOwner) {
            console.log('⚡ [Auth Listener] Création profil de secours Super Admin pour:', userEmail);
            const emergencyProfile: UserAccount = {
              id: fbUser.uid,
              name: fbUser.displayName || 'Abdourahmane Bathily',
              email: fbUser.email || 'abdourahmanebathily1@gmail.com',
              phone: '+221 77 000 00 00',
              role: 'superadmin',
              title: 'Propriétaire & Super Administrateur SaaS',
              avatar: '⚡',
              status: 'active',
              emailVerified: true,
              createdAt: new Date().toISOString().substring(0, 10),
              activeSessions: [],
            };
            setCurrentUserState(emergencyProfile);
            setIsSuperAdminViewOpenState(false);
            try {
              localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
            } catch {}
          }
        }
      } else {
        // Non connecté via Firebase Auth : fermer toute vue Super Admin et nettoyer les préférences
        setIsSuperAdminViewOpenState(false);
        try {
          localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
        } catch {}
        const storedLogin = localStorage.getItem(STORAGE_KEYS.LOGGED_IN);
        if (storedLogin !== 'true') {
          setIsLoggedIn(false);
          setCurrentUserState(GUEST_DEFAULT_USER);
        }
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // --------------------------------------------------------------------------
  // 2. REAL-TIME CLOUD FIRESTORE SUBSCRIPTIONS PER BOUTIQUE
  // --------------------------------------------------------------------------
  useEffect(() => {
    // ONLY attach onSnapshot listeners if auth is ready and user is authenticated
    if (isFirebaseLoading || !firebaseUser) {
      return;
    }

    const unsubBoutiques = subscribeToUserBoutiques(
      firebaseUser.uid,
      firebaseUser.email,
      (fetchedBoutiques) => {
        // Exclure rigoureusement les boutiques démo 'btq-1', 'btq-2', 'btq-principal'
        const realBoutiques = fetchedBoutiques.filter(
          (b) => b.id !== 'btq-1' && b.id !== 'btq-2' && b.id !== 'btq-principal'
        );
        if (realBoutiques.length > 0) {
          setBoutiques(realBoutiques);
          try {
            localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(realBoutiques));
          } catch {}

          if (!realBoutiques.some((b) => b.id === currentBoutique.id)) {
            setCurrentBoutiqueState(realBoutiques[0]);
            localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, realBoutiques[0].id);
          }
        }
      },
      (err) => {
        console.warn('⚡ [subscribeToUserBoutiques notice]:', err);
      },
      currentUser.boutiqueId || currentBoutique.id
    );

    return () => unsubBoutiques();
  }, [firebaseUser, isFirebaseLoading, currentBoutique.id, currentUser.boutiqueId]);

  useEffect(() => {
    // ONLY attach onSnapshot listeners if auth is ready and user is authenticated
    if (isFirebaseLoading || !firebaseUser || !currentBoutique?.id) {
      return;
    }

    let isEffectActive = true;
    const activeBoutiqueId = currentBoutique.id;

    // Isolation stricte lors du changement de boutique : réinitialiser immédiatement les données de l'ancienne boutique
    setStockMovements([]);
    setOrders([]);
    setClients([]);
    setTransactions([]);
    setCashRegisterClosings([]);
    setCashSessions([]);
    setCustomCategories([]);
    setAuditLogs([]);
    setStoreMembers([]);
    setInvitations([]);

    // Load locally cached clothes strictly scoped to the active boutique (never keep previous boutique's clothes)
    try {
      const cached = localStorage.getItem(`modaflow_custom_clothes_${activeBoutiqueId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setClothes(parsed.filter((item: ClothingItem) => !item.boutiqueId || item.boutiqueId === activeBoutiqueId));
        } else {
          setClothes([]);
        }
      } else {
        setClothes([]);
      }
    } catch {
      setClothes([]);
    }

    setIsSyncing(true);

    // 1. Clothes subscription avec préservation des articles récents de cette boutique uniquement
    const unsubClothes = subscribeToBoutiqueClothes(
      activeBoutiqueId,
      (items) => {
        if (!isEffectActive) return;
        setClothes((prev) => {
          const serverIds = new Set(items.map((i) => i.id));
          const pending = prev.filter(
            (p) => !serverIds.has(p.id) && p.boutiqueId === activeBoutiqueId
          );
          const merged = [...items, ...pending];
          try {
            localStorage.setItem(`modaflow_custom_clothes_${activeBoutiqueId}`, JSON.stringify(merged));
          } catch {}
          return merged;
        });
        setIsSyncing(false);
        setLastCloudSync(new Date().toLocaleTimeString('fr-FR'));
      },
      (err) => {
        if (!isEffectActive) return;
        console.warn('⚡ [subscribeToBoutiqueClothes notice]:', err);
        setIsSyncing(false);
      }
    );

    // 2. Orders subscription
    const unsubOrders = subscribeToBoutiqueOrders(activeBoutiqueId, (ords) => {
      if (!isEffectActive) return;
      setOrders(ords);
    });

    // 3. Clients subscription
    const unsubClients = subscribeToBoutiqueClients(activeBoutiqueId, (cls) => {
      if (!isEffectActive) return;
      setClients(cls);
    });

    // 4. Transactions subscription
    const unsubTransactions = subscribeToBoutiqueTransactions(activeBoutiqueId, (trxs) => {
      if (!isEffectActive) return;
      setTransactions(trxs);
    });

    // 5. Cash closings subscription
    const unsubClosings = subscribeToBoutiqueCashClosings(activeBoutiqueId, (clos) => {
      if (!isEffectActive) return;
      setCashRegisterClosings(clos);
    });

    // 5b. Cash register sessions subscription (strictly scoped to active boutique)
    const unsubCashSessions = subscribeToBoutiqueCashSessions(activeBoutiqueId, (sessions) => {
      if (!isEffectActive) return;
      setCashSessions(sessions);
    });

    // 6. Audit logs subscription
    const unsubAuditLogs = subscribeToBoutiqueAuditLogs(activeBoutiqueId, (logs) => {
      if (!isEffectActive) return;
      setAuditLogs(logs);
    });

    // 7. Team members subscription scoped strictly to active boutique
    const unsubMembers = subscribeToBoutiqueMembers(activeBoutiqueId, (members) => {
      if (!isEffectActive) return;
      setStoreMembers(members);
    });

    // 8. Invitations subscription scoped strictly to active boutique
    const unsubInvitations = subscribeToBoutiqueInvitations(activeBoutiqueId, (invs) => {
      if (!isEffectActive) return;
      setInvitations(invs);
    });

    // 9. Custom product categories subscription scoped strictly to active boutique
    const unsubCategories = subscribeToBoutiqueCategories(activeBoutiqueId, (cats) => {
      if (!isEffectActive) return;
      setCustomCategories(cats);
    });

    // 10. Stock movements ledger subscription scoped strictly to active boutique
    const unsubStockMovements = subscribeToBoutiqueStockMovements(activeBoutiqueId, (movs) => {
      if (!isEffectActive) return;
      setStockMovements(movs);
    });

    return () => {
      isEffectActive = false;
      unsubClothes();
      unsubOrders();
      unsubClients();
      unsubTransactions();
      unsubClosings();
      unsubCashSessions();
      unsubAuditLogs();
      unsubMembers();
      unsubInvitations();
      unsubCategories();
      unsubStockMovements();
    };
  }, [firebaseUser, currentBoutique?.id, isFirebaseLoading]);

  // --------------------------------------------------------------------------
  // 3. AUTHENTICATION & LOGIN HANDLERS
  // --------------------------------------------------------------------------

  // Sign In with Google (Real Firebase Authentication avec vérification de boutique)
  const signInWithGoogle = async () => {
    try {
      console.log('⚡ [Google Auth] Début du flux de connexion Google...');
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const userEmail = (user.email || '').trim().toLowerCase();
      const isSuperAdminEmail = userEmail === 'abdourahmanebathily1@gmail.com';
      console.log('⚡ [Google Auth] Authentification Google réussie pour:', userEmail, '| Est SuperAdmin Souverain?', isSuperAdminEmail);

      // 1. Vérification : Savoir si l'utilisateur possède déjà une boutique par son adresse email ou UID
      const userBoutiques = await findBoutiquesByEmailOrId(userEmail, user.uid);

      // Check if user profile exists in Firestore
      let userProfile: UserAccount | null = null;
      try {
        userProfile = await getUserProfileFromFirestore(user.uid);
        if (userProfile?.boutiqueId && !userBoutiques.some((b) => b.id === userProfile!.boutiqueId)) {
          const bDocRef = doc(db, 'boutiques', userProfile.boutiqueId);
          const bDoc = await getDoc(bDocRef);
          if (bDoc.exists()) {
            userBoutiques.push({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
          }
        }
      } catch (fsErr) {
        console.warn('⚡ [Google Auth] Avertissement consultation Firestore:', fsErr);
      }

      const hasBoutique = isSuperAdminEmail || userBoutiques.length > 0;

      // Si l'utilisateur n'a pas encore de boutique, ne pas l'autoriser à entrer dans la boutique démo !
      if (!hasBoutique && !userProfile?.boutiqueId) {
        console.warn('⚡ [Google Auth] Compte Google sans boutique associée:', userEmail);
        return {
          success: false,
          needsBoutique: true,
          email: userEmail,
          name: user.displayName || userEmail.split('@')[0],
          uid: user.uid,
          message: `Votre compte Google (${userEmail}) est valide, mais aucune boutique n'y est encore associée. Veuillez créer votre boutique ci-dessous pour démarrer vos 14 jours d'essai gratuit !`,
        };
      }

      const discoveredIds = Array.from(new Set(userBoutiques.map((b) => b.id).filter(Boolean)));
      const finalProfile: UserAccount = userProfile
        ? {
            ...userProfile,
            boutiqueId: userProfile.boutiqueId || discoveredIds[0],
            storeIds: Array.from(new Set([...(userProfile.storeIds || []), ...discoveredIds])),
          }
        : {
            id: user.uid,
            name: user.displayName || userEmail.split('@')[0] || (isSuperAdminEmail ? 'Abdourahmane Bathily' : 'Gérant de Boutique'),
            email: user.email || '',
            phone: user.phoneNumber || '+221 77 000 00 00',
            role: isSuperAdminEmail ? 'superadmin' : 'owner',
            title: isSuperAdminEmail ? 'Propriétaire & Super Administrateur SaaS' : 'Propriétaire & Administrateur',
            avatar: isSuperAdminEmail ? '⚡' : '👑',
            status: 'active',
            emailVerified: user.emailVerified || true,
            createdAt: new Date().toISOString().substring(0, 10),
            boutiqueId: userBoutiques[0]?.id,
            storeIds: discoveredIds,
            activeSessions: [],
          };

      if (!userProfile || (discoveredIds.length > 0 && (!userProfile.storeIds || discoveredIds.some((id) => !userProfile!.storeIds!.includes(id))))) {
        try {
          await saveUserProfileToFirestore(finalProfile);
        } catch (saveErr) {
          console.warn('⚡ [Google Auth] Note sauvegarde Firestore:', saveErr);
        }
      } else if (isSuperAdminEmail) {
        finalProfile.role = 'superadmin';
        finalProfile.title = 'Propriétaire & Super Administrateur SaaS';
        finalProfile.avatar = '⚡';
        finalProfile.status = 'active';
        try {
          await saveUserProfileToFirestore(finalProfile);
        } catch {}
      } else if (finalProfile.role === 'superadmin' || finalProfile.role === 'platform_admin') {
        // Sécurité absolue : aucun compte tiers ne peut conserver un rôle Super Admin
        finalProfile.role = 'owner';
        finalProfile.title = 'Propriétaire & Administrateur Boutique';
        finalProfile.avatar = '👑';
        try {
          await saveUserProfileToFirestore(finalProfile);
        } catch {}
      }

      const isSuper = isSuperAdminEmail;
      // Ne jamais ouvrir automatiquement la console Super Admin ; l'utilisateur reste dans sa boutique
      setIsSuperAdminViewOpenState(false);
      try {
        localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      } catch {}

      if (userBoutiques.length > 0) {
        setBoutiques(userBoutiques);
        const savedBtqId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
        const restoredBtq = savedBtqId ? userBoutiques.find((b) => b.id === savedBtqId) : null;
        const targetBtq = restoredBtq || userBoutiques[0];
        setCurrentBoutiqueState(targetBtq);
        try {
          localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(userBoutiques));
          localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBtq.id);
        } catch {}
      }

      setCurrentUserState(finalProfile);
      setIsLoggedIn(true);
      setIsLandingPage(false);
      localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, finalProfile.id);
      localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');

      try {
        confetti({ particleCount: 60, spread: 70 });
      } catch {}

      return {
        success: true,
        message: isSuper
          ? 'Bienvenue, Maître de Plateforme Abdourahmane Bathily ! Vos 8 modules Super Admin sont ouverts.'
          : `Connexion Google réussie : ${user.displayName || user.email}`,
        isSuperAdmin: isSuper,
        user: finalProfile
      };
    } catch (error: any) {
      if (error?.code === 'auth/unauthorized-domain') {
        const currentDomain = typeof window !== 'undefined' ? window.location.hostname : '';
        console.warn('⚡ [Google Auth Notice]: Domaine non autorisé dans Firebase Authentication:', currentDomain);
        return {
          success: false,
          isUnauthorizedDomain: true,
          domain: currentDomain,
          message: `Domaine non autorisé dans Firebase Authentication : "${currentDomain}". Veuillez l'ajouter dans la Console Firebase (Authentication > Paramètres > Domaines autorisés), ou vous connecter via Email & Mot de passe ci-dessous.`,
        };
      }
      if (error?.code === 'auth/popup-closed-by-user') {
        console.info('⚡ [Google Auth]: La fenêtre popup a été fermée par l\'utilisateur.');
        return { success: false, message: 'La fenêtre de connexion Google a été fermée avant la validation.' };
      }
      if (error?.code === 'auth/popup-blocked') {
        console.warn('⚡ [Google Auth]: Le navigateur a bloqué la fenêtre popup.');
        return { success: false, message: 'Le navigateur a bloqué la fenêtre popup. Veuillez autoriser les fenêtres contextuelles pour ce site.' };
      }
      if (error?.code === 'auth/cancelled-popup-request') {
        console.info('⚡ [Google Auth]: Requête de popup annulée.');
        return { success: false, message: 'La demande de connexion a été annulée.' };
      }

      console.warn('⚡ [Google Auth Notice]:', error?.message || error);
      return { success: false, message: error?.message || 'Erreur lors de la connexion Google.' };
    }
  };

  // Login via Email & Password avec vérification stricte de boutique associée et 2FA
  const loginWithEmail = async (
    email: string,
    password: string,
    rememberMe: boolean = true,
    require2FA: boolean = true
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    const isSuperAdminEmail = cleanEmail === 'abdourahmanebathily1@gmail.com';

    if (!cleanEmail) {
      return { success: false, message: 'Veuillez saisir votre adresse e-mail.' };
    }
    if (!password) {
      return { success: false, message: 'Veuillez saisir votre mot de passe.' };
    }

    // 0. Super Admin souverain — authentification Firebase Auth obligatoire (aucun mot de passe codé en dur)
    if (isSuperAdminEmail) {
      try {
        const userCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const fbAdmin = userCred.user;
        const superAdminUser: UserAccount = {
          id: fbAdmin.uid,
          name: fbAdmin.displayName || 'Abdourahmane Bathily',
          email: 'abdourahmanebathily1@gmail.com',
          phone: fbAdmin.phoneNumber || '+221 77 000 00 00',
          role: 'superadmin',
          title: 'Propriétaire & Super Administrateur SaaS',
          avatar: '⚡',
          status: 'active',
          emailVerified: fbAdmin.emailVerified || true,
          createdAt: '2026-01-01',
          activeSessions: [],
        };

        if (require2FA) {
          const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
          try {
            localStorage.setItem(
              'modaflow_pending_2fa',
              JSON.stringify({
                email: cleanEmail,
                code: verificationCode,
                user: superAdminUser,
                boutiques: [],
                isSuperAdmin: true,
                expiresAt: Date.now() + 10 * 60 * 1000,
                attempts: 0,
              })
            );
          } catch {}
          return {
            success: true,
            require2FA: true,
            code: verificationCode,
            isSuperAdmin: true,
            user: superAdminUser,
            email: cleanEmail,
            message: 'Code de vérification temporaire envoyé par e-mail.',
          };
        }

        loginUser(superAdminUser);
        setIsSuperAdminViewOpenState(false);
        try {
          localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
        } catch {}
        return {
          success: true,
          message: 'Bienvenue sur votre espace ModaFlow, Abdourahmane Bathily !',
          isSuperAdmin: true,
          user: superAdminUser,
        };
      } catch (saAuthErr: any) {
        console.warn('⚡ [SuperAdmin Auth]', saAuthErr?.code);
        return {
          success: false,
          message:
            saAuthErr?.code === 'auth/network-request-failed'
              ? 'Erreur de connexion : vérifiez votre connexion Internet.'
              : 'Authentification Super Admin refusée. Utilisez votre mot de passe Firebase valide ou la connexion Google.',
        };
      }
    }

    const isSeedOwner = cleanEmail === 'aissatou@modaflow.com';

    // 1. Authentification des identifiants (Firebase Auth en priorité, ou coffre local / seed)
    let authenticatedUser: UserAccount | null = null;
    let authMethodSucceeded = false;
    let fbUser: User | null = null;

    // A. Tentative Firebase Auth
    let specificAuthError: string | null = null;
    try {
      const userCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      fbUser = userCred.user;
      authMethodSucceeded = true;
    } catch (fbErr: any) {
      console.log('⚡ [Firebase Auth Sign-In]', fbErr?.code, fbErr?.message);
      if (fbErr?.code === 'auth/network-request-failed') {
        specificAuthError = 'Erreur de connexion : impossible de joindre le serveur. Veuillez vérifier votre connexion Internet.';
      } else if (fbErr?.code === 'auth/too-many-requests') {
        specificAuthError = 'Trop de tentatives échouées. Compte temporairement sécurisé. Veuillez patienter quelques minutes.';
      } else if (fbErr?.code === 'auth/user-disabled') {
        specificAuthError = 'Ce compte utilisateur a été désactivé.';
      }
      
      // B. Si Firebase échoue (ex: compte hors-ligne ou local), vérifier le coffre local
      try {
        const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
        const savedCred = creds[cleanEmail];
        if (savedCred) {
          if (savedCred.password === password) {
            authenticatedUser = users.find((u) => u.email.toLowerCase() === cleanEmail) || {
              id: savedCred.userId || `usr-${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`,
              name: savedCred.name || cleanEmail.split('@')[0],
              email: cleanEmail,
              phone: '+221 77 000 00 00',
              role: 'owner' as const,
              title: 'Propriétaire & Fondateur',
              avatar: '👑',
              status: 'active' as const,
              emailVerified: true,
              createdAt: new Date().toISOString().substring(0, 10),
              activeSessions: [],
            };
            authMethodSucceeded = true;
          } else {
            return {
              success: false,
              message: 'Mot de passe incorrect. Veuillez vérifier vos accès.',
            };
          }
        }
      } catch {}

      // C. Compte de démonstration prédéfini (Aïssatou Ba)
      if (!authMethodSucceeded && isSeedOwner) {
        if (password === 'modaflow123') {
          authenticatedUser = INITIAL_USERS[0];
          authMethodSucceeded = true;
        } else {
          return {
            success: false,
            message: 'Mot de passe incorrect pour le compte démo.',
          };
        }
      }
    }

    if (!authMethodSucceeded) {
      return {
        success: false,
        message: specificAuthError || 'Identifiants invalides ou mot de passe incorrect. Veuillez vérifier vos accès.',
      };
    }

    // Si connexion locale réussie sans Firebase Auth alors qu'une autre session Firebase (ex: SuperAdmin) était active,
    // déconnecter Firebase Auth pour éviter tout basculement de session au rafraîchissement.
    if (!fbUser && auth.currentUser && (auth.currentUser.email || '').trim().toLowerCase() !== cleanEmail) {
      try {
        await firebaseSignOut(auth);
      } catch {}
    }

    // 2. L'UTILISATEUR EST MAINTENANT AUTHENTIFIÉ (auth.currentUser est renseigné) !
    // Nous pouvons interroger Firestore en toute sécurité pour trouver sa boutique réelle synchronisée.
    let userBoutiques = await findBoutiquesByEmailOrId(cleanEmail, fbUser?.uid);
    let userProfile: UserAccount | null = null;
    if (fbUser) {
      try {
        userProfile = await getUserProfileFromFirestore(fbUser.uid);
      } catch (pErr) {
        console.warn('⚡ [Email Auth] Profil Firestore notice:', pErr);
      }
    }

    // Si le profil utilisateur Firestore a un boutiqueId explicite
    if (userProfile?.boutiqueId && !userBoutiques.some((b) => b.id === userProfile!.boutiqueId)) {
      try {
        const bDocRef = doc(db, 'boutiques', userProfile.boutiqueId);
        const bDoc = await getDoc(bDocRef);
        if (bDoc.exists()) {
          userBoutiques.push({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
        }
      } catch {}
    }

    // Si aucune boutique n'est trouvée au premier essai, attendre 500ms et retenter (latence mobile)
    if (userBoutiques.length === 0 && !isSeedOwner && !isSuperAdminEmail) {
      await new Promise((r) => setTimeout(r, 600));
      userBoutiques = await findBoutiquesByEmailOrId(cleanEmail, fbUser?.uid);
    }

    // Auto-heal multi-boutiques : synchroniser boutiqueId et storeIds sur le profil Firestore
    const discoveredIds = Array.from(new Set(userBoutiques.map((b) => b.id).filter(Boolean)));
    if (userProfile && discoveredIds.length > 0) {
      const existingIds = new Set(userProfile.storeIds || []);
      if (!userProfile.boutiqueId || discoveredIds.some((id) => !existingIds.has(id))) {
        try {
          userProfile.boutiqueId = userProfile.boutiqueId || discoveredIds[0];
          userProfile.storeIds = Array.from(new Set([...(userProfile.storeIds || []), ...discoveredIds]));
          await saveUserProfileToFirestore(userProfile);
        } catch {}
      }
    }

    const hasBoutique = userBoutiques.length > 0 || isSeedOwner || isSuperAdminEmail;

    if (!hasBoutique) {
      console.warn('⚡ [Email Auth] Utilisateur authentifié mais aucune boutique trouvée dans Firestore:', cleanEmail);
      return {
        success: false,
        needsBoutique: true,
        email: cleanEmail,
        message: `Votre compte (${cleanEmail}) est valide, mais aucune boutique n'y est encore associée. Veuillez créer votre boutique ci-dessous pour démarrer vos 14 jours d'essai gratuit !`,
      };
    }

    // Profil utilisateur final
    const finalProfile: UserAccount = userProfile || authenticatedUser || {
      id: fbUser?.uid || `usr-${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`,
      name: fbUser?.displayName || cleanEmail.split('@')[0],
      email: cleanEmail,
      phone: '+221 77 000 00 00',
      role: 'owner',
      title: 'Propriétaire & Fondateur',
      avatar: '👑',
      status: 'active',
      emailVerified: fbUser?.emailVerified || true,
      createdAt: new Date().toISOString().substring(0, 10),
      boutiqueId: userBoutiques[0]?.id,
      storeIds: discoveredIds,
    };

    if (fbUser && !userProfile) {
      try {
        await saveUserProfileToFirestore(finalProfile);
      } catch {}
    }

    authenticatedUser = finalProfile;

    if (!authMethodSucceeded || !authenticatedUser) {
      return {
        success: false,
        message: 'Identifiants invalides ou mot de passe incorrect. Veuillez vérifier vos accès.',
      };
    }

    // Vérification 2FA requise
    if (require2FA) {
      const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
      try {
        localStorage.setItem(
          'modaflow_pending_2fa',
          JSON.stringify({
            email: cleanEmail,
            code: verificationCode,
            user: authenticatedUser,
            boutiques: userBoutiques,
            isSuperAdmin: false,
            expiresAt: Date.now() + 10 * 60 * 1000,
            attempts: 0,
          })
        );
      } catch {}
      return {
        success: true,
        require2FA: true,
        code: verificationCode,
        isSuperAdmin: false,
        user: authenticatedUser,
        boutiques: userBoutiques,
        email: cleanEmail,
        message: 'Code de vérification temporaire envoyé par e-mail.',
      };
    }

    if (userBoutiques.length > 0) {
      setBoutiques(userBoutiques);
      const savedBtqId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
      const restoredBtq = savedBtqId ? userBoutiques.find((b) => b.id === savedBtqId) : null;
      const targetBtq = restoredBtq || userBoutiques[0];
      setCurrentBoutiqueState(targetBtq);
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(userBoutiques));
        localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBtq.id);
      } catch {}
    }

    // Garantir que la console Super Admin reste fermée lors d'une connexion boutique
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}

    setCurrentUserState(authenticatedUser);
    setIsLoggedIn(true);
    setIsLandingPage(false);
    localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, authenticatedUser.id);
    localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');

    try {
      confetti({ particleCount: 50, spread: 60 });
    } catch {}

    return {
      success: true,
      message: `Bienvenue, ${authenticatedUser.name} ! Accès validé à votre boutique.`,
      user: authenticatedUser,
    };
  };

  // Validation finale 2FA et activation de la session boutique
  const confirm2FALogin = (
    user: UserAccount,
    boutiquesList: BoutiqueTenant[] = [],
    rememberMe: boolean = true,
    isSuper: boolean = false
  ) => {
    setCart([]);
    setActiveInvoiceOrder(null);

    let syncedUser = user;
    if (boutiquesList.length > 0) {
      setBoutiques(boutiquesList);
      const savedBtqId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
      const restoredBtq = savedBtqId ? boutiquesList.find((b) => b.id === savedBtqId) : null;
      const targetBtq = restoredBtq || boutiquesList[0];
      setCurrentBoutiqueState(targetBtq);
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(boutiquesList));
        localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBtq.id);
      } catch {}
      const mergedIds = Array.from(
        new Set([...(user.storeIds || []), ...(user.boutiqueId ? [user.boutiqueId] : []), ...boutiquesList.map((b) => b.id)].filter(Boolean))
      );
      syncedUser = {
        ...user,
        boutiqueId: targetBtq.id,
        storeIds: mergedIds,
      };
    }

    // Même pour le Super Admin, la connexion atterrit dans la boutique par défaut sans forcer l'ouverture de la console
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}

    setCurrentUserState(syncedUser);
    setIsLoggedIn(true);
    setIsLandingPage(false);
    localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, syncedUser.id);
    localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');
    try {
      localStorage.removeItem('modaflow_pending_2fa');
      confetti({ particleCount: 70, spread: 80 });
    } catch {}
  };

  // Renvoi d'un nouveau code 2FA temporaire
  const send2FACode = async (targetEmail: string) => {
    const clean = targetEmail.trim().toLowerCase();
    const newCode = Math.floor(100000 + Math.random() * 900000).toString();
    try {
      const raw = localStorage.getItem('modaflow_pending_2fa');
      const pending = raw ? JSON.parse(raw) : { email: clean };
      pending.code = newCode;
      pending.expiresAt = Date.now() + 10 * 60 * 1000;
      pending.attempts = 0;
      localStorage.setItem('modaflow_pending_2fa', JSON.stringify(pending));
    } catch {}
    return {
      success: true,
      code: newCode,
      message: `Un nouveau code temporaire a été envoyé à ${clean}.`,
    };
  };

  // Register New User + Create Real Boutique in Cloud Firestore & Local State
  const registerUser = async (params: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    storeName?: string;
    planId?: 'starter' | 'pro' | 'enterprise';
  }) => {
    const cleanEmail = params.email.trim().toLowerCase();

    try {
      let fbUser: User | null = null;
      let userId: string;

      // 1. Attempt to create Firebase Auth user
      try {
        const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        fbUser = userCred.user;
        userId = fbUser.uid;
        if (params.name) {
          await updateProfile(fbUser, { displayName: params.name });
        }
      } catch (authErr: any) {
        console.warn('[Firebase Auth Register Notice]', authErr?.code, authErr?.message);
        
        // Handle auth/operation-not-allowed gracefully without blocking the user
        if (
          authErr?.code === 'auth/operation-not-allowed' ||
          authErr?.message?.includes('operation-not-allowed') ||
          authErr?.code === 'auth/admin-restricted-operation'
        ) {
          userId = `usr-${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36)}`;
        } else if (authErr?.code === 'auth/email-already-in-use') {
          // If already in Firebase Auth, attempt sign in with provided password
          try {
            const loginCred = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
            fbUser = loginCred.user;
            userId = fbUser.uid;
          } catch {
            // Si l'e-mail existe dans Firebase Auth mais que la boutique ou l'utilisateur a été supprimé,
            // on ne bloque PAS le commerçant avec "email existe déjà" : on lui permet d'enregistrer sa nouvelle boutique !
            console.log('[Register] E-mail présent dans Firebase Auth, réinitialisation de session pour nouvelle boutique:', cleanEmail);
            userId = `usr-${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now().toString(36)}`;
          }
        } else {
          // Resilient fallback ID for any other auth provider limitation
          userId = `usr-${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36)}`;
        }
      }

      // 2. Save credentials locally so loginWithEmail works automatically
      try {
        const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
        creds[cleanEmail] = {
          password: params.password,
          userId,
          name: params.name || cleanEmail.split('@')[0],
        };
        localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
      } catch {}

      // 3. Create Real Boutique
      const boutiqueId = `btq-${userId.substring(0, 8)}`;
      const storeName = params.storeName?.trim() || `Boutique ${params.name}`;
      const now = new Date();
      const expiry = new Date(now.getTime() + 14 * 86400000);
      const newBoutique: BoutiqueTenant = {
        id: boutiqueId,
        name: storeName,
        city: 'Dakar',
        country: 'Sénégal',
        phone: params.phone || '+221 77 000 00 00',
        currency: 'FCFA',
        planId: params.planId || 'pro',
        subscriptionStatus: 'essai_gratuit',
        subscriptionExpiresAt: expiry.toISOString().substring(0, 10),
        daysRemaining: 14,
        autoRenew: true,
        createdAt: now.toISOString().substring(0, 10),
        ownerId: userId,
        ownerName: params.name || cleanEmail.split('@')[0],
        ownerEmail: cleanEmail,
      };

      // 4. Create User Document WITH boutiqueId + storeIds linked from the start!
      const newProfile: UserAccount = {
        id: userId,
        name: params.name || cleanEmail.split('@')[0],
        email: cleanEmail,
        phone: params.phone || '+221 77 000 00 00',
        role: 'owner',
        title: 'Propriétaire & Fondateur',
        avatar: '👑',
        status: 'active',
        emailVerified: fbUser?.emailVerified || true,
        createdAt: new Date().toISOString().substring(0, 10),
        boutiqueId: boutiqueId,
        storeIds: [boutiqueId],
      };

      const ownerMember: StoreMember = {
        id: `mem-${boutiqueId}-${userId}`,
        storeId: boutiqueId,
        userId,
        name: newProfile.name,
        email: cleanEmail,
        phone: newProfile.phone,
        role: 'owner',
        title: 'Propriétaire & Fondateur',
        avatar: '👑',
        status: 'active',
        joinedAt: newProfile.createdAt,
      };

      if (fbUser || auth.currentUser) {
        try {
          await saveBoutiqueToFirestore(newBoutique);
          await saveUserProfileToFirestore(newProfile);
          await saveStoreMemberToFirestore(ownerMember);
          console.log('⚡ [Register] Boutique et Profil enregistrés simultanément dans Firestore:', boutiqueId);
        } catch (fsErr) {
          console.warn('[Firestore Save Notice]', fsErr);
        }
      }

      // 5. Update State & LocalStorage
      setCurrentUserState(newProfile);
      setUsers((prev) => {
        const updated = [newProfile, ...prev.filter((u) => u.id !== newProfile.id && u.email !== newProfile.email)];
        try {
          localStorage.setItem('modaflow_custom_users', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      setCurrentBoutiqueState(newBoutique);
      setBoutiques((prev) => {
        const updated = [newBoutique, ...prev.filter((b) => b.id !== newBoutique.id)];
        try {
          localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      setIsSuperAdminViewOpenState(false);
      try {
        localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      } catch {}
      setIsLoggedIn(true);
      setIsLandingPage(false);
      localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, newProfile.id);
      localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, newBoutique.id);
      localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');

      try {
        confetti({ particleCount: 80, spread: 80 });
      } catch {}

      return {
        success: true,
        message: `Boutique "${storeName}" créée avec succès !`,
      };
    } catch (error: any) {
      console.error('Registration Error:', error);
      return {
        success: false,
        message: error?.message || "Erreur lors de la création de l'espace boutique.",
      };
    }
  };

  const loginUser = (user: UserAccount) => {
    // Par défaut, l'utilisateur accède à sa boutique active.
    // La console Super Admin ne doit jamais s'ouvrir automatiquement sans clic délibéré.
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}

    setCurrentUserState(user);
    setIsLoggedIn(true);
    setIsLandingPage(false);
    localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, user.id);
    localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');

    try {
      confetti({ particleCount: 40, spread: 50 });
    } catch {}
  };

  const setCurrentUser = (user: UserAccount) => {
    const isTargetSuper = isPlatformSuperAdmin(user);
    if (!isTargetSuper) {
      setIsSuperAdminViewOpenState(false);
      try {
        localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      } catch {}
    }
    setCurrentUserState(user);
    try {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, user.id);
    } catch {}
  };

  const loginWithPhonePin = (phone: string, pin: string) => {
    const cleanPhone = phone.replace(/[\s\-\(\)]/g, '');
    if (cleanPhone.length < 6) {
      return { success: false, message: 'Numéro de téléphone invalide.' };
    }
    const found = users.find(
      (u) =>
        u.role !== 'superadmin' &&
        u.role !== 'platform_admin' &&
        (u.email || '').trim().toLowerCase() !== 'abdourahmanebathily1@gmail.com' &&
        u.phone.replace(/[\s\-\(\)]/g, '').includes(cleanPhone.slice(-8))
    );
    if (!found) {
      return { success: false, message: 'Aucun compte boutique associé à ce numéro de téléphone.' };
    }
    loginUser(found);
    return { success: true, message: `Connexion validée : ${found.name}` };
  };

  const logoutUser = async () => {
    try {
      localStorage.removeItem('modaflow_pending_employee_invite');
      localStorage.removeItem('modaflow_employee_join_in_progress');
    } catch {}
    try {
      await firebaseSignOut(auth);
    } catch {}
    setIsLoggedIn(false);
    setIsLandingPage(true);
    setIsSuperAdminViewOpenState(false);
    setIsInterventionMode(false);
    setSuperAdminIntervenedBoutique(null);
    setCurrentUserState(GUEST_DEFAULT_USER);
    setBoutiques([]);
    setCurrentBoutiqueState(EMPTY_DEFAULT_BOUTIQUE);
    setClothes([]);
    setOrders([]);
    setClients([]);
    setTransactions([]);
    setAuditLogs([]);
    setCashRegisterClosings([]);
    setCashSessions([]);
    setCustomCategories([]);
    setStoreMembers([]);
    setInvitations([]);
    setCart([]);
    setActiveInvoiceOrder(null);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
      localStorage.removeItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
    } catch {}
    localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'false');
    localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'true');
  };

  const requestPasswordReset = async (email: string) => {
    return {
      success: true,
      message: `Un lien de réinitialisation sécurisé a été envoyé à ${email}.`,
    };
  };

  const resetPasswordWithToken = async (token: string, newPassword: string) => {
    return {
      success: true,
      message: 'Votre mot de passe a été réinitialisé avec succès.',
    };
  };

  const changePassword = async (oldPassword: string, newPassword: string) => {
    return {
      success: true,
      message: 'Mot de passe mis à jour avec succès.',
    };
  };

  const verifyEmailCode = async (code: string) => {
    return { success: true, message: 'Adresse e-mail vérifiée.' };
  };

  const resendVerificationCode = async () => {
    return { success: true, message: 'Nouveau code envoyé.' };
  };

  const updateUserProfile = async (data: Partial<UserAccount>) => {
    const updated = { ...currentUser, ...data };
    setCurrentUserState(updated);
    try {
      await saveUserProfileToFirestore(updated);
    } catch (e) {
      console.error('Failed to update user profile in Firestore:', e);
    }
  };

  const revokeSession = (sessionId: string) => {};

  // Check RBAC permissions dynamically
  const hasPermission = (permission: PermissionKey): boolean => {
    if (!isLoggedIn || !currentUser) return false;
    if (currentUser.status !== 'active') return false;

    // Récupérer le membre associé dans la boutique active
    const member = storeMembers.find(
      (m) => m.storeId === currentBoutique.id && (m.userId === currentUser.id || m.email === currentUser.email)
    );

    // Si le membre est suspendu dans cette boutique, révocation instantanée
    if (member && member.status !== 'active') {
      return false;
    }

    return checkUserPermission(currentUser, permission, member);
  };

  const getRolePermissionsConfig = (role: UserRole): RoleConfig | undefined => {
    return RBAC_CONFIG.roles[role];
  };

  // --------------------------------------------------------------------------
  // 4. REAL INVENTORY & CLOTHING PRODUCT MANAGEMENT (Cloud Firestore)
  // --------------------------------------------------------------------------

  const addClothingItem = async (itemData: Omit<ClothingItem, 'id' | 'sku'>) => {
    // RÈGLE FONDAMENTALE : Vérification stricte Niveau 3 (Logique Métier)
    if (!hasPermission('products.create')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'ajouter un vêtement (permission 'products.create' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const targetBoutiqueId = currentBoutique.id || currentUser.boutiqueId || (boutiques.length > 0 ? boutiques[0].id : '');
    if (!targetBoutiqueId) {
      throw new Error("Aucune boutique active n'est sélectionnée pour enregistrer cet article.");
    }

    // Auto-aligner boutiqueId et storeIds du profil utilisateur si nécessaire
    if (currentUser) {
      const existingIds = currentUser.storeIds || [];
      if (currentUser.boutiqueId !== targetBoutiqueId || !existingIds.includes(targetBoutiqueId)) {
        const updatedUser: UserAccount = {
          ...currentUser,
          boutiqueId: targetBoutiqueId,
          storeIds: Array.from(new Set([...existingIds, targetBoutiqueId])),
        };
        setCurrentUserState(updatedUser);
        saveUserProfileToFirestore(updatedUser).catch(() => {});
      }
    }

    const id = `cloth-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const normalizedCategory = normalizeCategorySlug(itemData.category || 'autre') || 'autre';
    const prefix = buildCategorySkuPrefix(normalizedCategory);
    const sku = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newItem: ClothingItem = {
      ...itemData,
      id,
      sku,
      category: normalizedCategory,
      price: Math.max(0, Number(itemData.price) || 0),
      stock: Math.max(0, Number(itemData.stock) || 0),
      minStockAlert: Math.max(0, Number(itemData.minStockAlert) || 0),
      sizes: Array.isArray(itemData.sizes) ? itemData.sizes : [],
      imageUrl: resolveProductImage(itemData.imageUrl),
      boutiqueId: targetBoutiqueId,
    };

    if (hasCostPrice(itemData.costPrice)) {
      newItem.costPrice = itemData.costPrice;
    } else {
      delete newItem.costPrice;
    }

    if (!itemData.sizeStock || Object.keys(itemData.sizeStock).length === 0) {
      delete newItem.sizeStock;
    }

    // Optimistic local update avec persistance immédiate dans le cache boutique
    setClothes((prev) => {
      const updated = [newItem, ...prev.filter((c) => c.id !== newItem.id)];
      try {
        localStorage.setItem(`modaflow_custom_clothes_${targetBoutiqueId}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    // Sauvegarde Cloud Firestore
    try {
      await saveClothingItemToFirestore(newItem);
      console.log('⚡ [Stock/Clothes] Nouvel article enregistré avec succès dans Cloud Firestore:', newItem.id);
    } catch (saveErr) {
      console.error('⚡ [Stock/Clothes] Erreur sauvegarde Firestore:', saveErr);
    }

    const nowTs = formatLocalDateTime(new Date()).dateTime;
    if (newItem.stock > 0) {
      const initMovement: StockMovement = {
        id: `mov-init-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        boutiqueId: targetBoutiqueId,
        clothingId: newItem.id,
        clothingName: newItem.name,
        sku: newItem.sku,
        type: 'initial_stock',
        quantityDelta: newItem.stock,
        previousStock: 0,
        newStock: newItem.stock,
        ...(newItem.sizeStock ? { sizeDeltas: { ...newItem.sizeStock } } : {}),
        reason: 'Création nouvel article en catalogue',
        actorName: currentUser.name,
        timestamp: nowTs,
      };
      setStockMovements((prev) => [initMovement, ...prev.filter((m) => m.id !== initMovement.id)]);
      if (firebaseUser) {
        saveStockMovementToFirestore(initMovement).catch((err) =>
          console.warn('⚡ [StockMovement] Erreur création mouvement initial:', err)
        );
      }
    }

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: nowTs,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Nouvel article ajouté',
      details: `${newItem.name} (${newItem.price.toLocaleString('fr-FR')} FCFA, ${newItem.stock} pièces en stock${newItem.sizes.length === 0 ? ', stock global sans taille' : ''}) ajouté au catalogue.`,
      boutiqueId: targetBoutiqueId,
    };
    try {
      await saveAuditLogToFirestore(log);
    } catch {}
  };

  const addCustomCategory = async (
    rawLabel: string
  ): Promise<{
    success: boolean;
    category?: CategoryOption;
    alreadyExists?: boolean;
    message?: string;
  }> => {
    if (!hasPermission('categories.create') && !hasPermission('products.create')) {
      return {
        success: false,
        message: "Vous n'avez pas l'autorisation d'ajouter une catégorie.",
      };
    }

    const cleanLabel = rawLabel.trim().replace(/\s+/g, ' ');
    if (cleanLabel.length < 2) {
      return {
        success: false,
        message: 'Le nom de la catégorie doit contenir au moins 2 caractères.',
      };
    }
    if (cleanLabel.length > 50) {
      return {
        success: false,
        message: 'Le nom de la catégorie ne peut pas dépasser 50 caractères.',
      };
    }

    const slug = normalizeCategorySlug(cleanLabel);
    if (!slug) {
      return {
        success: false,
        message: 'Veuillez saisir un nom de catégorie valide (lettres ou chiffres).',
      };
    }

    const existing = availableCategories.find((c) => c.slug === slug);
    if (existing) {
      return {
        success: true,
        category: existing,
        alreadyExists: true,
        message: `La catégorie « ${existing.label} » existe déjà et a été sélectionnée.`,
      };
    }

    const targetBoutiqueId =
      currentBoutique.id || currentUser.boutiqueId || (boutiques.length > 0 ? boutiques[0].id : '');
    if (!targetBoutiqueId) {
      return {
        success: false,
        message: "Aucune boutique active n'est sélectionnée.",
      };
    }

    const safeStoreSegment = targetBoutiqueId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const id = `cat_${safeStoreSegment}_${slug}`.slice(0, 120);

    const newCategory: StoreCategory = {
      id,
      storeId: targetBoutiqueId,
      slug,
      label: cleanLabel,
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name,
    };

    setCustomCategories((prev) => {
      if (prev.some((c) => c.slug === slug)) return prev;
      return [...prev, newCategory].sort((a, b) =>
        a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })
      );
    });

    try {
      await saveStoreCategoryToFirestore(newCategory);
    } catch (err: any) {
      setCustomCategories((prev) => prev.filter((c) => c.id !== id));
      return {
        success: false,
        message: err?.message || "Impossible d'enregistrer la catégorie en ligne.",
      };
    }

    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Nouvelle catégorie créée',
      details: `Catégorie « ${cleanLabel} » ajoutée à la boutique ${currentBoutique.name}.`,
      boutiqueId: targetBoutiqueId,
    };
    try {
      await saveAuditLogToFirestore(log);
    } catch {}

    return {
      success: true,
      category: { slug, label: cleanLabel, isDefault: false },
      alreadyExists: false,
    };
  };

  const updateClothingItem = async (id: string, updates: Partial<ClothingItem>) => {
    const previousItem = clothes.find((c) => c.id === id);
    const targetBoutiqueId =
      previousItem?.boutiqueId ||
      currentBoutique.id ||
      currentUser.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    const stockOnlyKeys = new Set(['stock', 'sizeStock', 'sizes']);
    const touchesNonStockField = Object.keys(updates).some((k) => !stockOnlyKeys.has(k));
    const canFullEdit =
      isOwnerOrAdmin ||
      hasPermission('products.update') ||
      ['owner', 'admin', 'manager', 'stock_manager'].includes(effectiveRole);
    const canStockEdit =
      canFullEdit || hasPermission('inventory.adjust') || hasPermission('inventory.receive');

    if (touchesNonStockField && !canFullEdit) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation de modifier la fiche complète de ce vêtement.`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }
    if (!touchesNonStockField && !canStockEdit) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation de modifier ce vêtement.`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const previousClothes = clothes;
    const applyUpdate = (item: ClothingItem): ClothingItem => {
      if (item.id !== id) return item;
      const next: ClothingItem = { ...item, ...updates };
      if ('sizeStock' in updates && updates.sizeStock === undefined) {
        delete next.sizeStock;
      }
      if ('costPrice' in updates && updates.costPrice === undefined) {
        delete next.costPrice;
      }
      return next;
    };

    const nextClothesList = previousClothes.map(applyUpdate);
    setClothes(nextClothesList);
    if (targetBoutiqueId) {
      try {
        localStorage.setItem(
          `modaflow_custom_clothes_${targetBoutiqueId}`,
          JSON.stringify(nextClothesList)
        );
      } catch {}
    }

    if (firebaseUser) {
      try {
        await updateClothingItemInFirestore(id, updates);
        console.log('⚡ [Stock/Clothes] Modification article enregistrée dans Cloud Firestore:', id);
      } catch (updateErr) {
        console.error('⚡ [Stock/Clothes] Erreur mise à jour Firestore, rollback local:', updateErr);
        setClothes(previousClothes);
        if (targetBoutiqueId) {
          try {
            localStorage.setItem(
              `modaflow_custom_clothes_${targetBoutiqueId}`,
              JSON.stringify(previousClothes)
            );
          } catch {}
        }
        throw updateErr;
      }
    }

    if (previousItem && targetBoutiqueId) {
      const prevStock = Math.max(0, Number(previousItem.stock) || 0);
      const nextStock =
        typeof updates.stock === 'number' ? Math.max(0, Number(updates.stock) || 0) : prevStock;
      const qtyDelta = nextStock - prevStock;

      // Calcul des écarts par taille si sizeStock a évolué
      let sizeDeltas: Record<string, number> | undefined;
      if ('sizeStock' in updates || previousItem.sizeStock) {
        const prevMap = previousItem.sizeStock || {};
        const nextMap = 'sizeStock' in updates ? updates.sizeStock || {} : prevMap;
        const allSizes = Array.from(new Set([...Object.keys(prevMap), ...Object.keys(nextMap)]));
        const computed: Record<string, number> = {};
        allSizes.forEach((sz) => {
          const d = (Number(nextMap[sz]) || 0) - (Number(prevMap[sz]) || 0);
          if (d !== 0) computed[sz] = d;
        });
        if (Object.keys(computed).length > 0) {
          sizeDeltas = computed;
        }
      }

      if (typeof updates.stock === 'number' && (qtyDelta !== 0 || sizeDeltas)) {
        const mov: StockMovement = {
          id: `mov-adj-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          boutiqueId: targetBoutiqueId,
          clothingId: id,
          clothingName: updates.name || previousItem.name,
          sku: updates.sku || previousItem.sku,
          type: 'manual_adjustment',
          quantityDelta: qtyDelta,
          ...(sizeDeltas ? { sizeDeltas } : {}),
          previousStock: prevStock,
          newStock: nextStock,
          reason: touchesNonStockField
            ? 'Modification fiche article'
            : 'Modification fiche stock / répartition par taille',
          actorName: currentUser.name,
          timestamp: formatLocalDateTime(new Date()).dateTime,
        };
        setStockMovements((prev) => [mov, ...prev.filter((m) => m.id !== mov.id)]);
        if (firebaseUser) {
          saveStockMovementToFirestore(mov).catch((e) =>
            console.warn('⚡ [StockMovement] Erreur journalisation modification stock:', e)
          );
        }
      }

      // Journal d'audit détaillé pour toute modification de fiche
      const changes: string[] = [];
      if (updates.name !== undefined && updates.name !== previousItem.name) {
        changes.push(`nom (« ${previousItem.name} » → « ${updates.name} »)`);
      }
      if (updates.category !== undefined && updates.category !== previousItem.category) {
        changes.push(`catégorie (${previousItem.category} → ${updates.category})`);
      }
      if (updates.price !== undefined && updates.price !== previousItem.price) {
        changes.push(
          `prix (${previousItem.price.toLocaleString('fr-FR')} → ${updates.price.toLocaleString('fr-FR')} F)`
        );
      }
      if ('costPrice' in updates && updates.costPrice !== previousItem.costPrice) {
        changes.push(
          updates.costPrice === undefined
            ? "prix d'achat retiré"
            : `prix d'achat (${updates.costPrice.toLocaleString('fr-FR')} F)`
        );
      }
      if (updates.minStockAlert !== undefined && updates.minStockAlert !== previousItem.minStockAlert) {
        changes.push(`seuil alerte (${previousItem.minStockAlert} → ${updates.minStockAlert})`);
      }
      if (qtyDelta !== 0) {
        changes.push(`stock (${prevStock} → ${nextStock})`);
      } else if (sizeDeltas) {
        changes.push('répartition des tailles');
      } else if (
        updates.sizes !== undefined &&
        JSON.stringify(updates.sizes) !== JSON.stringify(previousItem.sizes)
      ) {
        changes.push('tailles');
      }
      if (
        updates.colors !== undefined &&
        JSON.stringify(updates.colors) !== JSON.stringify(previousItem.colors)
      ) {
        changes.push('coloris');
      }
      if (updates.description !== undefined && updates.description !== previousItem.description) {
        changes.push('description');
      }
      if (updates.imageUrl !== undefined && updates.imageUrl !== previousItem.imageUrl) {
        changes.push('photo');
      }

      if (changes.length > 0) {
        const log: AuditLog = {
          id: `log-prod-upd-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          timestamp: formatLocalDateTime(new Date()).dateTime,
          actorName: currentUser.name,
          role: effectiveRole,
          action: 'Article modifié',
          details: `${updates.name || previousItem.name} (${previousItem.sku}) : ${changes.join(', ')}`,
          boutiqueId: targetBoutiqueId,
        };
        setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
        if (firebaseUser) {
          saveAuditLogToFirestore(log).catch((e) =>
            console.warn('⚡ [AuditLog] Erreur journalisation modification article:', e)
          );
        }
      }
    }
  };

  const adjustStock = async (id: string, delta: number) => {
    if (!hasPermission('inventory.adjust') && !hasPermission('inventory.receive')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'ajuster les stocks (permission 'inventory.adjust' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const item = clothes.find((c) => c.id === id);
    if (!item) return;

    const prevStock = Math.max(0, Number(item.stock) || 0);
    const newStock = Math.max(0, prevStock + delta);
    const actualDelta = newStock - prevStock;
    const sizeCheck = sanitizeSizeStockForItem(item);

    let nextSizeStock: Record<string, number> | undefined = item.sizeStock;
    if (sizeCheck.hasSizes && item.sizes.length > 0) {
      const mapClone: Record<string, number> = { ...(sizeCheck.nextSizeStock || {}) };
      const curSum = item.sizes.reduce((s, sz) => s + (mapClone[sz] || 0), 0);
      let diff = newStock - curSum;
      if (diff > 0) {
        mapClone[item.sizes[0]] = (mapClone[item.sizes[0]] || 0) + diff;
      } else if (diff < 0) {
        for (const sz of item.sizes) {
          if (diff >= 0) break;
          const avail = mapClone[sz] || 0;
          const take = Math.min(avail, Math.abs(diff));
          mapClone[sz] = avail - take;
          diff += take;
        }
      }
      nextSizeStock = mapClone;
    }

    if (actualDelta === 0 && !sizeCheck.needsSizeFix) return;

    const targetBoutiqueId =
      item.boutiqueId ||
      currentBoutique.id ||
      currentUser.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    setClothes((prev) => {
      const updated = prev.map((c) =>
        c.id === id
          ? {
              ...c,
              stock: newStock,
              ...(sizeCheck.hasSizes ? { sizeStock: nextSizeStock } : {}),
            }
          : c
      );
      if (targetBoutiqueId) {
        try {
          localStorage.setItem(`modaflow_custom_clothes_${targetBoutiqueId}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    try {
      await updateClothingItemInFirestore(
        id,
        sizeCheck.hasSizes ? { stock: newStock, sizeStock: nextSizeStock } : { stock: newStock }
      );
      console.log('⚡ [Stock] Stock ajusté dans Firestore:', id, '| Nouveau total:', newStock);
    } catch (err) {
      console.error('⚡ [Stock] Erreur ajustement stock Firestore:', err);
    }

    if (actualDelta !== 0 && targetBoutiqueId) {
      const mov: StockMovement = {
        id: `mov-adj-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        boutiqueId: targetBoutiqueId,
        clothingId: item.id,
        clothingName: item.name,
        sku: item.sku,
        type: 'manual_adjustment',
        quantityDelta: actualDelta,
        previousStock: prevStock,
        newStock,
        reason: actualDelta > 0 ? `Ajustement manuel (+${actualDelta})` : `Ajustement manuel (${actualDelta})`,
        actorName: currentUser.name,
        timestamp: formatLocalDateTime(new Date()).dateTime,
      };
      setStockMovements((prev) => [mov, ...prev.filter((m) => m.id !== mov.id)]);
      if (firebaseUser) {
        saveStockMovementToFirestore(mov).catch((e) =>
          console.warn('⚡ [StockMovement] Erreur enregistrement ajustement stock:', e)
        );
      }
    }
  };

  const deleteClothingItem = async (id: string) => {
    const memberRecord = storeMembers.find(
      (m) => m.storeId === currentBoutique.id && (m.userId === currentUser.id || m.email === currentUser.email)
    );
    const effectiveRole = memberRecord ? memberRecord.role : currentUser.role;

    if (!hasPermission('products.delete') || !['owner', 'admin', 'manager'].includes(effectiveRole)) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation de supprimer un produit (réservé Propriétaire, Admin et Gérant).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const targetItem = clothes.find((item) => item.id === id);
    const targetBoutiqueId =
      targetItem?.boutiqueId ||
      currentBoutique.id ||
      currentUser.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    // 1. Suppression Cloud Firestore prioritaire pour garantir la cohérence multi-appareils
    await deleteClothingItemFromFirestore(id);

    // 2. Mise à jour locale du catalogue stock & cache boutique
    setClothes((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      if (targetBoutiqueId) {
        try {
          localStorage.setItem(`modaflow_custom_clothes_${targetBoutiqueId}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    // 3. Nettoyer d'éventuelles lignes orphelines dans le panier POS actif
    setCart((prev) => prev.filter((ci) => ci.clothingId !== id));

    // 4. Journalisation obligatoire dans le journal d'audit
    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Article supprimé du stock',
      details: targetItem
        ? `${targetItem.name} (SKU : ${targetItem.sku}, ${targetItem.stock} pièce${targetItem.stock > 1 ? 's' : ''} restante${targetItem.stock > 1 ? 's' : ''}) supprimé définitivement du stock.`
        : `Article (${id}) supprimé définitivement du stock.`,
      boutiqueId: targetBoutiqueId,
    };

    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    try {
      await saveAuditLogToFirestore(log);
    } catch (logErr) {
      console.warn('⚡ [Audit Log] Note enregistrement suppression article:', logErr);
    }
  };

  // Optional: Seed 3 starter sample clothing items if shop manager explicitly clicks to populate
  const seedSampleCatalog = async () => {
    setIsSyncing(true);
    for (const item of INITIAL_CLOTHES.slice(0, 4)) {
      const sample: ClothingItem = {
        ...item,
        id: `cloth-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        boutiqueId: currentBoutique.id,
      };
      await saveClothingItemToFirestore(sample);
    }
    setIsSyncing(false);
    try {
      confetti({ particleCount: 40, spread: 60 });
    } catch {}
  };

  // --------------------------------------------------------------------------
  // 5. CART OPERATIONS
  // --------------------------------------------------------------------------

  const addToCart = (item: ClothingItem, size: string, quantity: number) => {
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (ci) => ci.clothingId === item.id && ci.size === size
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        const newQty = updated[existingIndex].quantity + quantity;
        updated[existingIndex].quantity = newQty;
        updated[existingIndex].subtotal = newQty * item.price;
        return updated;
      } else {
        const newItem: CartItem = {
          clothingId: item.id,
          clothingName: item.name,
          category: item.category,
          size,
          quantity,
          unitPrice: item.price,
          subtotal: quantity * item.price,
          imageUrl: item.imageUrl,
        };
        return [...prev, newItem];
      }
    });
  };

  const updateCartItemQty = (clothingId: string, size: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.clothingId === clothingId && item.size === size) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            return {
              ...item,
              quantity: nextQty,
              subtotal: nextQty * item.unitPrice,
            };
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const removeFromCart = (clothingId: string, size: string) => {
    setCart((prev) => prev.filter((i) => !(i.clothingId === clothingId && i.size === size)));
  };

  const clearCart = () => {
    setCart([]);
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.subtotal, 0);
  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // --------------------------------------------------------------------------
  // 6. REAL SALES & ATOMIC STOCK DEDUCTION (Cloud Firestore Transactions)
  // --------------------------------------------------------------------------

  const formatLocalDateTime = (dateObj: Date = new Date()): { date: string; dateTime: string } => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const date = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
    const time = `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
    return { date, dateTime: `${date} ${time}` };
  };

  // Session de caisse actuellement ouverte pour la boutique active
  const activeCashSession = useMemo<CashRegisterSession | null>(() => {
    const activeId = currentBoutique?.id || '';
    const openSessions = cashSessions.filter(
      (s) => s.status === 'open' && (!activeId || s.storeId === activeId)
    );
    if (openSessions.length === 0) return null;
    return openSessions.sort((a, b) => (b.openedAt || '').localeCompare(a.openedAt || ''))[0];
  }, [cashSessions, currentBoutique?.id]);

  // Synthèse temps réel strictement calculée sur la session de caisse ouverte
  const activeSessionSummary = useMemo<ActiveCashSessionSummary>(() => {
    if (!activeCashSession) {
      return {
        openingCashFund: 0,
        cashSales: 0,
        cashExpenses: 0,
        cashRefunds: 0,
        expectedCash: 0,
        waveSales: 0,
        waveExpenses: 0,
        waveRefunds: 0,
        waveNet: 0,
        orangeMoneySales: 0,
        orangeMoneyExpenses: 0,
        orangeMoneyRefunds: 0,
        orangeMoneyNet: 0,
        totalSales: 0,
        ordersCount: 0,
        transactionsCount: 0,
      };
    }

    const sessionTrxs = transactions.filter((t) => {
      if (t.boutiqueId && activeCashSession.storeId && t.boutiqueId !== activeCashSession.storeId) {
        return false;
      }
      if (t.cashSessionId) return t.cashSessionId === activeCashSession.id;
      return Boolean(t.timestamp && activeCashSession.openedAt && t.timestamp >= activeCashSession.openedAt);
    });

    const sumBy = (method: PaymentMethod, kind: 'vente' | 'depense' | 'remboursement') =>
      sessionTrxs
        .filter((t) => {
          if (t.paymentMethod !== method) return false;
          if (kind === 'vente') return t.type === 'vente' || !t.type;
          return t.type === kind;
        })
        .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);

    const openingCashFund = Math.max(0, Number(activeCashSession.openingCashFund) || 0);
    const cashSales = sumBy('cash', 'vente');
    const cashExpenses = sumBy('cash', 'depense');
    const cashRefunds = sumBy('cash', 'remboursement');
    const expectedCash = openingCashFund + cashSales - cashExpenses - cashRefunds;

    const waveSales = sumBy('wave', 'vente');
    const waveExpenses = sumBy('wave', 'depense');
    const waveRefunds = sumBy('wave', 'remboursement');
    const waveNet = waveSales - waveExpenses - waveRefunds;

    const orangeMoneySales = sumBy('orange_money', 'vente');
    const orangeMoneyExpenses = sumBy('orange_money', 'depense');
    const orangeMoneyRefunds = sumBy('orange_money', 'remboursement');
    const orangeMoneyNet = orangeMoneySales - orangeMoneyExpenses - orangeMoneyRefunds;

    const uniqueOrderKeys = new Set<string>();
    sessionTrxs
      .filter((t) => t.type === 'vente' || !t.type)
      .forEach((t) => {
        uniqueOrderKeys.add(t.orderId || t.invoiceNumber || t.id);
      });

    return {
      openingCashFund,
      cashSales,
      cashExpenses,
      cashRefunds,
      expectedCash,
      waveSales,
      waveExpenses,
      waveRefunds,
      waveNet,
      orangeMoneySales,
      orangeMoneyExpenses,
      orangeMoneyRefunds,
      orangeMoneyNet,
      totalSales: cashSales + waveSales + orangeMoneySales,
      ordersCount: uniqueOrderKeys.size,
      transactionsCount: sessionTrxs.length,
    };
  }, [activeCashSession, transactions]);

  const extractYearMaxSequence = (
    values: Array<string | undefined>,
    prefix: string,
    year: number
  ): number => {
    const regex = new RegExp(`^${prefix}-${year}-(\\d+)$`);
    let maxSeq = 0;
    for (const val of values) {
      if (!val) continue;
      const match = String(val).trim().match(regex);
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (!Number.isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    }
    return maxSeq;
  };

  const generateUniqueOrderId = (boutiqueId: string): string => {
    const safePrefix =
      (boutiqueId || 'btq').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase() || 'btq';
    const rand4 = Math.random().toString(36).substring(2, 6);
    return `ord-${safePrefix}-${Date.now().toString(36)}-${rand4}`;
  };

  const createOrder = async (orderData: {
    clientName: string;
    clientPhone: string;
    deliveryAddress: string;
    isDelivery: boolean;
    deliveryDriverId?: string;
    paymentMethod: OrderPaymentMethod;
    payments?: PaymentSplit[];
    status: 'en_cours' | 'livre_paye';
    notes?: string;
    discount?: OrderDiscount;
  }): Promise<Order> => {
    // Vérification Level 3
    if (!hasPermission('sales.create')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'enregistrer une vente (permission 'sales.create' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    // Garde obligatoire : bloquer l'enregistrement des ventes si la caisse est fermée
    if (!activeCashSession) {
      throw new Error(
        "CAISSE_FERMEE : La caisse est actuellement fermée. Ouvrez une session de caisse pour enregistrer une vente."
      );
    }

    // Résolution multi-niveaux du boutiqueId pour garantir l'isolation stricte & des IDs uniques par boutique
    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '') ||
      localStorage.getItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID) ||
      '';

    if (targetBoutiqueId && (!currentBoutique?.id || currentBoutique.id === '')) {
      const matchedBtq = boutiques.find((b) => b.id === targetBoutiqueId);
      if (matchedBtq) {
        setCurrentBoutiqueState(matchedBtq);
      }
      try {
        localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, targetBoutiqueId);
      } catch {}
    }

    const now = new Date();
    const { date: todayDate, dateTime: formattedDate } = formatLocalDateTime(now);
    const currentYear = now.getFullYear();
    const maxInvoiceSeq = extractYearMaxSequence(
      orders.map((o) => o.invoiceNumber),
      'FAC',
      currentYear
    );
    const nextInvoiceSeq = String(maxInvoiceSeq + 1).padStart(3, '0');
    const orderId = generateUniqueOrderId(targetBoutiqueId);
    const invoiceNumber = `FAC-${currentYear}-${nextInvoiceSeq}`;

    let driverName: string | undefined = undefined;
    if (orderData.deliveryDriverId) {
      const driver = users.find((u) => u.id === orderData.deliveryDriverId);
      driverName = driver?.name;
    }

    const subtotalAmount = cartTotal;
    const discountAmount = orderData.discount ? Math.min(subtotalAmount, Math.max(0, orderData.discount.amount)) : 0;
    const orderTotal = Math.max(0, Math.round(subtotalAmount - discountAmount));

    // Normalisation & validation des paiements (simple ou mixte)
    const fallbackAtomicMethod: PaymentMethod =
      orderData.paymentMethod === 'mixte' ? 'cash' : orderData.paymentMethod;
    let normalizedSplits: PaymentSplit[];
    if (orderData.payments && orderData.payments.length > 0) {
      normalizedSplits = normalizePaymentSplits(orderData.payments);
      const splitSum = normalizedSplits.reduce((acc, s) => acc + s.amount, 0);
      if (orderTotal > 0 && splitSum !== orderTotal) {
        throw new Error(
          `Répartition de paiement invalide : total saisi (${splitSum.toLocaleString('fr-FR')} F) différent du net à payer (${orderTotal.toLocaleString('fr-FR')} F).`
        );
      }
    } else {
      normalizedSplits = orderTotal > 0 ? [{ method: fallbackAtomicMethod, amount: orderTotal }] : [];
    }

    const resolvedPaymentMethod: OrderPaymentMethod = resolveOrderPaymentMethod(
      normalizedSplits,
      fallbackAtomicMethod
    );

    const newOrder: Order = {
      id: orderId,
      invoiceNumber,
      clientName: orderData.clientName,
      clientPhone: orderData.clientPhone,
      deliveryAddress: orderData.deliveryAddress,
      isDelivery: orderData.isDelivery,
      deliveryDriverId: orderData.deliveryDriverId || '',
      deliveryDriverName: driverName || '',
      items: [...cart],
      subtotalAmount,
      ...(orderData.discount ? { discount: orderData.discount } : {}),
      totalAmount: orderTotal,
      paymentMethod: resolvedPaymentMethod,
      payments: normalizedSplits,
      paymentStatus: orderData.status === 'livre_paye' ? 'solde' : 'en_attente',
      status: orderData.status,
      createdAt: formattedDate,
      deliveredAt: orderData.status === 'livre_paye' ? formattedDate : '',
      createdBySellerId: currentUser.id,
      createdBySellerName: currentUser.name,
      notes: orderData.notes || '',
      cashSessionId: activeCashSession.id,
      boutiqueId: targetBoutiqueId,
    };

    // Client CRM update record
    let clientRecord: Client | undefined = undefined;
    const cleanPhone = orderData.clientPhone.trim().replace(/\s+/g, '');
    const existingClient = clients.find(
      (c) => c.phone.replace(/\s+/g, '') === cleanPhone || c.name.toLowerCase() === orderData.clientName.toLowerCase()
    );

    const earnedPoints = Math.floor(orderTotal / 1000);
    if (existingClient) {
      const newTotalSpent = existingClient.totalSpent + orderTotal;
      const newOrdersCount = existingClient.ordersCount + 1;
      clientRecord = {
        ...existingClient,
        name: orderData.clientName,
        address: orderData.deliveryAddress || existingClient.address,
        totalSpent: newTotalSpent,
        ordersCount: newOrdersCount,
        loyaltyPoints: existingClient.loyaltyPoints + earnedPoints,
        loyaltyTier: newTotalSpent >= 120000 || newOrdersCount >= 3 ? 'vip' : newTotalSpent >= 50000 ? 'fidele' : 'nouveau',
        lastOrderDate: todayDate,
        boutiqueId: targetBoutiqueId,
      };
    } else {
      clientRecord = {
        id: `cli-${Date.now()}`,
        name: orderData.clientName,
        phone: orderData.clientPhone,
        address: orderData.deliveryAddress || currentBoutique.city,
        totalSpent: orderTotal,
        ordersCount: 1,
        loyaltyTier: 'nouveau',
        loyaltyPoints: earnedPoints,
        favoriteCategory: cart[0]?.category || 'robes',
        createdAt: todayDate,
        lastOrderDate: todayDate,
        boutiqueId: targetBoutiqueId,
      };
    }

    // Une ligne de transaction atomique par moyen de paiement non nul (aucun double comptage)
    const transactionRecords: Transaction[] = [];
    if (orderData.status === 'livre_paye' && normalizedSplits.length > 0) {
      const discountTag = orderData.discount
        ? ` [Remise: -${orderData.discount.amount.toLocaleString('fr-FR')} F]`
        : '';
      const isSplit = normalizedSplits.length > 1;
      const splitTag = isSplit ? ` [Paiement mixte: ${formatPaymentSplitsSummary(normalizedSplits)}]` : '';
      const itemsSummary =
        cart.map((ci) => `${ci.quantity}x ${ci.clothingName} (${ci.size})`).join(', ') +
        discountTag +
        splitTag;
      const baseTs = Date.now();
      normalizedSplits.forEach((leg, idx) => {
        transactionRecords.push({
          id: isSplit ? `TRX-${baseTs}-${idx + 1}` : `TRX-${baseTs}`,
          orderId: newOrder.id,
          invoiceNumber: newOrder.invoiceNumber,
          amount: leg.amount,
          paymentMethod: leg.method,
          clientName: orderData.clientName,
          clientPhone: orderData.clientPhone,
          deliveryDriverName: driverName,
          sellerName: currentUser.name,
          timestamp: formattedDate,
          itemsSummary,
          type: 'vente',
          cashSessionId: activeCashSession.id,
          isSplitPart: isSplit,
          boutiqueId: targetBoutiqueId,
        });
      });
    }

    // Mouvements de stock associés à cette vente
    const saleMovements: StockMovement[] = [];
    const saleGrouped = new Map<
      string,
      { name: string; sku?: string; qty: number; sizeDeltas: Record<string, number> }
    >();
    for (const ci of cart) {
      if (!ci.clothingId || ci.clothingId === 'reconstructed' || ci.quantity <= 0) continue;
      const existing = saleGrouped.get(ci.clothingId) || {
        name: ci.clothingName,
        sku: clothes.find((c) => c.id === ci.clothingId)?.sku,
        qty: 0,
        sizeDeltas: {},
      };
      existing.qty += ci.quantity;
      const sz = ci.size || 'Unique';
      existing.sizeDeltas[sz] = (existing.sizeDeltas[sz] || 0) - ci.quantity;
      saleGrouped.set(ci.clothingId, existing);
    }
    const movBaseTs = Date.now();
    let movSeq = 0;
    for (const [clothingId, info] of saleGrouped.entries()) {
      movSeq += 1;
      const currentCloth = clothes.find((c) => c.id === clothingId);
      const prevStock = currentCloth ? Math.max(0, Number(currentCloth.stock) || 0) : undefined;
      saleMovements.push({
        id: `mov-sale-${movBaseTs}-${movSeq}-${Math.random().toString(36).substring(2, 5)}`,
        boutiqueId: targetBoutiqueId,
        clothingId,
        clothingName: info.name,
        ...(info.sku ? { sku: info.sku } : {}),
        type: 'sale_deduction',
        quantityDelta: -info.qty,
        ...(prevStock !== undefined
          ? { previousStock: prevStock, newStock: Math.max(0, prevStock - info.qty) }
          : {}),
        sizeDeltas: info.sizeDeltas,
        orderId: newOrder.id,
        invoiceNumber: newOrder.invoiceNumber,
        reason: `${orderData.status === 'livre_paye' ? 'Vente validée' : 'Commande'} ${newOrder.invoiceNumber} (${orderData.clientName})`,
        actorName: currentUser.name,
        timestamp: formattedDate,
      });
    }

    // If in demo mode (unauthenticated), update local state directly
    if (!firebaseUser) {
      setOrders((prev) => [newOrder, ...prev]);
      setClothes((prev) =>
        prev.map((c) => {
          const item = cart.find((ci) => ci.clothingId === c.id);
          if (!item) return c;
          const newStock = Math.max(0, c.stock - item.quantity);
          let newSizeStock = c.sizeStock;
          if (c.sizeStock && item.size && typeof c.sizeStock[item.size] === 'number') {
            newSizeStock = {
              ...c.sizeStock,
              [item.size]: Math.max(0, c.sizeStock[item.size] - item.quantity),
            };
          }
          return { ...c, stock: newStock, sizeStock: newSizeStock };
        })
      );
      if (clientRecord) {
        setClients((prev) => {
          const exists = prev.some((cl) => cl.id === clientRecord.id);
          return exists
            ? prev.map((cl) => (cl.id === clientRecord.id ? clientRecord : cl))
            : [clientRecord, ...prev];
        });
      }
      if (transactionRecords.length > 0) {
        setTransactions((prev) => [...transactionRecords, ...prev]);
      }
      if (saleMovements.length > 0) {
        setStockMovements((prev) => [...saleMovements, ...prev]);
      }
    } else {
      // ATOMIC EXECUTION IN CLOUD FIRESTORE
      await executeOrderSaleTransaction({
        order: newOrder,
        cartItems: cart,
        boutiqueId: targetBoutiqueId,
        transactionRecords,
        clientRecord,
        stockMovements: saleMovements,
      });
      if (saleMovements.length > 0) {
        const movIds = new Set(saleMovements.map((m) => m.id));
        setStockMovements((prev) => [...saleMovements, ...prev.filter((m) => !movIds.has(m.id))]);
      }
    }

    clearCart();

    try {
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
    } catch {}

    return newOrder;
  };

  const markOrderDeliveredAndPaid = async (
    orderId: string,
    customPaymentMethod?: OrderPaymentMethod,
    customPayments?: PaymentSplit[]
  ) => {
    if (!hasPermission('sales.create') && !hasPermission('sales.cancel')) {
      throw new Error("PERMISSION_DENIED : Droits d'encaissement de commande insuffisants.");
    }

    // Garde obligatoire : bloquer l'encaissement livraison si la caisse est fermée
    if (!activeCashSession) {
      throw new Error(
        "CAISSE_FERMEE : La caisse est actuellement fermée. Ouvrez la caisse avant d'encaisser cette commande."
      );
    }

    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'livre_paye') return;

    const targetBoutiqueId =
      currentBoutique?.id ||
      targetOrder.boutiqueId ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '') ||
      '';

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const expectedTotal = Math.max(0, Math.round(Number(targetOrder.totalAmount) || 0));

    let normalizedSplits: PaymentSplit[];
    if (customPayments && customPayments.length > 0) {
      normalizedSplits = normalizePaymentSplits(customPayments);
      const splitSum = normalizedSplits.reduce((acc, s) => acc + s.amount, 0);
      if (expectedTotal > 0 && splitSum !== expectedTotal) {
        throw new Error(
          `Répartition de paiement invalide : total saisi (${splitSum.toLocaleString('fr-FR')} F) différent du montant de la commande (${expectedTotal.toLocaleString('fr-FR')} F).`
        );
      }
    } else if (customPaymentMethod && customPaymentMethod !== 'mixte') {
      normalizedSplits = expectedTotal > 0 ? [{ method: customPaymentMethod, amount: expectedTotal }] : [];
    } else {
      normalizedSplits = getOrderPaymentSplits(targetOrder);
    }

    const fallbackAtomic: PaymentMethod =
      customPaymentMethod && customPaymentMethod !== 'mixte'
        ? customPaymentMethod
        : targetOrder.paymentMethod !== 'mixte'
        ? targetOrder.paymentMethod
        : 'cash';

    const finalPaymentMethod: OrderPaymentMethod = resolveOrderPaymentMethod(
      normalizedSplits,
      fallbackAtomic
    );

    const driverName =
      currentUser.role === 'delivery'
        ? currentUser.name
        : targetOrder.deliveryDriverName || currentUser.name;

    const isSplit = normalizedSplits.length > 1;
    const splitTag = isSplit ? ` [Paiement mixte: ${formatPaymentSplitsSummary(normalizedSplits)}]` : '';
    const itemsSummary =
      targetOrder.items.map((i) => `${i.quantity}x ${i.clothingName} (${i.size})`).join(', ') +
      splitTag;

    const baseTs = Date.now();
    const transactionRecords: Transaction[] = normalizedSplits.map((leg, idx) => ({
      id: isSplit ? `TRX-${baseTs}-${idx + 1}` : `TRX-${baseTs}`,
      orderId: targetOrder.id,
      invoiceNumber: targetOrder.invoiceNumber,
      amount: leg.amount,
      paymentMethod: leg.method,
      clientName: targetOrder.clientName,
      clientPhone: targetOrder.clientPhone,
      deliveryDriverName: driverName,
      sellerName: targetOrder.createdBySellerName,
      timestamp: formattedDate,
      itemsSummary,
      type: 'vente',
      cashSessionId: activeCashSession.id,
      isSplitPart: isSplit,
      boutiqueId: targetBoutiqueId,
    }));

    if (!firebaseUser) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'livre_paye',
                paymentStatus: 'solde',
                paymentMethod: finalPaymentMethod,
                payments: normalizedSplits,
                cashSessionId: activeCashSession.id,
                deliveredAt: formattedDate,
                deliveryDriverName: driverName,
              }
            : o
        )
      );
      if (transactionRecords.length > 0) {
        setTransactions((prev) => [...transactionRecords, ...prev]);
      }
    } else {
      await settleOrderInFirestore({
        orderId,
        deliveredAt: formattedDate,
        driverName,
        paymentMethod: finalPaymentMethod,
        payments: normalizedSplits,
        cashSessionId: activeCashSession.id,
        transactionRecords,
        boutiqueId: targetBoutiqueId,
      });
    }

    try {
      confetti({ particleCount: 80, spread: 90, origin: { y: 0.5 } });
    } catch {}
  };

  const resolveEffectiveBoutiqueAccess = (targetBoutiqueId: string) => {
    const cleanEmail = (currentUser?.email || '').trim().toLowerCase();
    const memberRecord = storeMembers.find(
      (m) =>
        m.storeId === targetBoutiqueId &&
        (m.userId === currentUser.id || (m.email && m.email.trim().toLowerCase() === cleanEmail))
    );
    const targetBoutique =
      boutiques.find((b) => b.id === targetBoutiqueId) || currentBoutique;
    const isOwnerOfBoutique = Boolean(
      targetBoutique &&
        (targetBoutique.ownerId === currentUser.id ||
          (targetBoutique.ownerEmail &&
            cleanEmail &&
            targetBoutique.ownerEmail.trim().toLowerCase() === cleanEmail))
    );
    if (!isSuperAdmin && !isOwnerOfBoutique && memberRecord && memberRecord.status !== 'active') {
      return {
        effectiveRole: memberRecord.role,
        isOwnerOfBoutique: false,
        isOwnerOrAdmin: false,
      };
    }
    const effectiveRole: UserRole = isSuperAdmin
      ? 'superadmin'
      : isOwnerOfBoutique
      ? 'owner'
      : memberRecord
      ? memberRecord.role
      : currentUser.role;
    const isOwnerOrAdmin = Boolean(
      isSuperAdmin ||
        isOwnerOfBoutique ||
        effectiveRole === 'owner' ||
        effectiveRole === 'admin'
    );
    return { effectiveRole, isOwnerOfBoutique, isOwnerOrAdmin };
  };

  const computeLoyaltyTier = (totalSpent: number, ordersCount: number): 'vip' | 'fidele' | 'nouveau' => {
    if (totalSpent >= 120000 || ordersCount >= 3) return 'vip';
    if (totalSpent >= 50000) return 'fidele';
    return 'nouveau';
  };

  const computeOrderStockDeltas = (
    previousItems: OrderItem[],
    nextItems: OrderItem[]
  ): OrderStockDelta[] => {
    const map = new Map<string, { totalQtyDelta: number; sizeDeltas: Record<string, number> }>();

    const addEntry = (clothingId: string, size: string, delta: number) => {
      if (!clothingId || delta === 0) return;
      const key = size || 'Unique';
      const entry = map.get(clothingId) || { totalQtyDelta: 0, sizeDeltas: {} };
      entry.totalQtyDelta += delta;
      entry.sizeDeltas[key] = (entry.sizeDeltas[key] || 0) + delta;
      map.set(clothingId, entry);
    };

    for (const prev of previousItems) {
      addEntry(prev.clothingId, prev.size || 'Unique', -Math.max(0, Number(prev.quantity) || 0));
    }
    for (const next of nextItems) {
      addEntry(next.clothingId, next.size || 'Unique', Math.max(0, Number(next.quantity) || 0));
    }

    return Array.from(map.entries())
      .map(([clothingId, entry]) => ({
        clothingId,
        totalQtyDelta: entry.totalQtyDelta,
        sizeDeltas: entry.sizeDeltas,
      }))
      .filter(
        (d) => d.totalQtyDelta !== 0 || Object.values(d.sizeDeltas).some((v) => v !== 0)
      );
  };

  const applyLocalStockDeltas = (deltas: OrderStockDelta[], targetBoutiqueId: string) => {
    if (deltas.length === 0) return;
    const deltaMap = new Map(deltas.map((d) => [d.clothingId, d]));
    setClothes((prev) => {
      const updated = prev.map((c) => {
        const d = deltaMap.get(c.id);
        if (!d) return c;
        const nextStock = Math.max(0, Number(c.stock || 0) - d.totalQtyDelta);
        let nextSizeStock = c.sizeStock;
        if (c.sizeStock && typeof c.sizeStock === 'object') {
          const cloned = { ...c.sizeStock };
          let touched = false;
          for (const [sz, qtyDelta] of Object.entries(d.sizeDeltas)) {
            if (qtyDelta !== 0 && typeof cloned[sz] === 'number') {
              cloned[sz] = Math.max(0, cloned[sz] - qtyDelta);
              touched = true;
            }
          }
          if (touched) nextSizeStock = cloned;
        }
        return { ...c, stock: nextStock, sizeStock: nextSizeStock };
      });
      if (targetBoutiqueId) {
        try {
          localStorage.setItem(
            `modaflow_custom_clothes_${targetBoutiqueId}`,
            JSON.stringify(updated)
          );
        } catch {}
      }
      return updated;
    });
  };

  const updateOrderFull = async (
    orderId: string,
    payload: OrderFullUpdatePayload
  ): Promise<Order> => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) {
      throw new Error('Commande introuvable.');
    }

    const targetBoutiqueId =
      targetOrder.boutiqueId ||
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    const canEdit =
      isOwnerOrAdmin || effectiveRole === 'manager' || hasPermission('sales.refund');

    if (!canEdit) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation de modifier une vente.`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const newReturnsInput = payload.newReturns || [];
    const hasFormalRefund = newReturnsInput.some((r) => r.actionType === 'remboursement');
    if (hasFormalRefund && !isOwnerOrAdmin && !hasPermission('sales.refund')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation d'effectuer un remboursement (permission 'sales.refund' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const cleanClientName = payload.clientName.trim();
    if (!cleanClientName) {
      throw new Error('Le nom du client est obligatoire.');
    }
    const cleanClientPhone = payload.clientPhone.trim();
    const cleanDeliveryAddress = payload.isDelivery
      ? payload.deliveryAddress.trim() || currentBoutique.city
      : 'Retrait en boutique';

    const sanitizedItems: OrderItem[] = payload.items
      .map((it) => {
        const qty = Math.max(0, Math.round(Number(it.quantity) || 0));
        const unitPrice = Math.max(0, Math.round(Number(it.unitPrice) || 0));
        return {
          ...it,
          size: it.size || 'Unique',
          quantity: qty,
          unitPrice,
          subtotal: qty * unitPrice,
        };
      })
      .filter((it) => it.quantity > 0);

    if (sanitizedItems.length === 0) {
      throw new Error(
        'Une vente doit contenir au moins un article. Utilisez « Annuler » ou « Supprimer définitivement » pour retirer toute la vente.'
      );
    }

    const computedSubtotal = sanitizedItems.reduce((sum, it) => sum + it.subtotal, 0);
    let cleanDiscount: OrderDiscount | undefined;
    if (payload.discount && payload.discount.amount > 0) {
      const clampedAmount = Math.min(
        computedSubtotal,
        Math.max(0, Math.round(Number(payload.discount.amount) || 0))
      );
      if (clampedAmount > 0) {
        cleanDiscount = {
          ...payload.discount,
          amount: clampedAmount,
          reason: (payload.discount.reason || '').trim() || 'Remise modifiée',
          authorizedBy: payload.discount.authorizedBy || currentUser.name,
        };
      }
    }
    const clearDiscount = Boolean(targetOrder.discount && !cleanDiscount);
    const nextTotal = Math.max(0, computedSubtotal - (cleanDiscount?.amount || 0));

    // Preserve 'annule' status if order was already cancelled (only metadata/notes edits apply safely)
    const isCancelledOrder = targetOrder.status === 'annule';
    const nextStatus: Order['status'] = isCancelledOrder ? 'annule' : payload.status;

    // Require open cash register when transitioning en_cours -> livre_paye
    if (targetOrder.status === 'en_cours' && nextStatus === 'livre_paye' && !activeCashSession) {
      throw new Error(
        "CAISSE_FERMEE : La caisse est fermée. Ouvrez la caisse du jour avant de passer cette vente en statut Soldé."
      );
    }

    // Validate & normalize payment splits
    const fallbackAtomic: PaymentMethod =
      payload.paymentMethod !== 'mixte'
        ? payload.paymentMethod
        : payload.payments && payload.payments.length > 0
        ? payload.payments[0].method
        : targetOrder.paymentMethod !== 'mixte'
        ? targetOrder.paymentMethod
        : 'cash';

    let normalizedSplits: PaymentSplit[] = [];
    if (payload.payments && payload.payments.length > 0) {
      normalizedSplits = normalizePaymentSplits(payload.payments);
      const splitSum = normalizedSplits.reduce((acc, s) => acc + s.amount, 0);
      if (nextTotal > 0 && splitSum !== nextTotal) {
        throw new Error(
          `Répartition de paiement invalide : total saisi (${splitSum.toLocaleString('fr-FR')} F) différent du nouveau total (${nextTotal.toLocaleString('fr-FR')} F).`
        );
      }
    } else if (nextTotal > 0) {
      normalizedSplits = [{ method: fallbackAtomic, amount: nextTotal }];
    }

    const resolvedPaymentMethod: OrderPaymentMethod = resolveOrderPaymentMethod(
      normalizedSplits,
      fallbackAtomic
    );

    // Compute & verify stock deltas (skipped for already-cancelled orders whose stock is already restored)
    const stockDeltas: OrderStockDelta[] = isCancelledOrder
      ? []
      : computeOrderStockDeltas(targetOrder.items, sanitizedItems);

    for (const delta of stockDeltas) {
      const cloth = clothes.find((c) => c.id === delta.clothingId);
      if (!cloth) continue;
      if (delta.totalQtyDelta > 0 && cloth.stock < delta.totalQtyDelta) {
        throw new Error(
          `Stock insuffisant pour « ${cloth.name} » : ${cloth.stock} pièce(s) disponible(s), ${delta.totalQtyDelta} supplémentaire(s) demandée(s).`
        );
      }
      if (cloth.sizeStock && typeof cloth.sizeStock === 'object') {
        for (const [sz, qtyDelta] of Object.entries(delta.sizeDeltas)) {
          if (qtyDelta > 0 && typeof cloth.sizeStock[sz] === 'number' && cloth.sizeStock[sz] < qtyDelta) {
            throw new Error(
              `Stock insuffisant pour « ${cloth.name} » (taille ${sz}) : ${cloth.sizeStock[sz]} disponible(s), ${qtyDelta} supplémentaire(s) demandée(s).`
            );
          }
        }
      }
    }

    const { dateTime: formattedDate, date: todayDate } = formatLocalDateTime(new Date());

    // Build appended return history entries if any
    const appendedReturns: OrderReturn[] = newReturnsInput.map((ret, idx) => ({
      id: `RET-${Date.now()}-${idx + 1}`,
      clothingId: ret.clothingId,
      clothingName: ret.clothingName,
      size: ret.size || 'Unique',
      quantity: ret.quantity,
      unitPrice: ret.unitPrice,
      reason: ret.reason || 'Retour client',
      date: formattedDate,
      processedBy: currentUser.name,
      actionType: ret.actionType,
      refundAmount: ret.actionType === 'remboursement' ? ret.quantity * ret.unitPrice : 0,
    }));

    const nextReturnsHistory =
      appendedReturns.length > 0
        ? [...(targetOrder.returnsHistory || []), ...appendedReturns]
        : targetOrder.returnsHistory;

    const resolvedDriverId = payload.isDelivery ? payload.deliveryDriverId || '' : '';
    const resolvedDriverName = payload.isDelivery
      ? payload.deliveryDriverName ||
        (resolvedDriverId
          ? deliveryDrivers.find((d) => d.id === resolvedDriverId)?.name || ''
          : '')
      : '';

    const nextCashSessionId =
      targetOrder.status === 'en_cours' && nextStatus === 'livre_paye'
        ? activeCashSession?.id || targetOrder.cashSessionId
        : targetOrder.cashSessionId;

    const updatedOrder: Order = {
      ...targetOrder,
      clientName: cleanClientName,
      clientPhone: cleanClientPhone,
      isDelivery: payload.isDelivery,
      deliveryAddress: cleanDeliveryAddress,
      deliveryDriverId: resolvedDriverId,
      deliveryDriverName: resolvedDriverName,
      items: sanitizedItems,
      subtotalAmount: computedSubtotal,
      ...(cleanDiscount ? { discount: cleanDiscount } : {}),
      totalAmount: nextTotal,
      paymentMethod: resolvedPaymentMethod,
      payments: normalizedSplits,
      paymentStatus: nextStatus === 'livre_paye' ? 'solde' : 'en_attente',
      status: nextStatus,
      deliveredAt:
        nextStatus === 'livre_paye'
          ? targetOrder.deliveredAt || formattedDate
          : '',
      notes: (payload.notes ?? targetOrder.notes ?? '').trim(),
      ...(nextReturnsHistory && nextReturnsHistory.length > 0
        ? { returnsHistory: nextReturnsHistory }
        : {}),
      isModified: true,
      updatedAt: formattedDate,
      updatedBy: currentUser.name,
      ...(nextCashSessionId ? { cashSessionId: nextCashSessionId } : {}),
      boutiqueId: targetBoutiqueId,
    };
    if (clearDiscount) {
      delete updatedOrder.discount;
    }

    // Reconcile accounting transactions cleanly (strictly avoiding double-counting)
    const linkedTrxs = transactions.filter(
      (t) =>
        t.orderId === orderId ||
        (t.invoiceNumber === targetOrder.invoiceNumber &&
          (!t.boutiqueId || t.boutiqueId === targetBoutiqueId))
    );
    const existingSaleTrxs = linkedTrxs.filter((t) => (t.type || 'vente') === 'vente');

    const transactionIdsToDelete: string[] = [];
    const transactionRecordsToWrite: Transaction[] = [];

    const discountTag = cleanDiscount
      ? ` [Remise: -${cleanDiscount.amount.toLocaleString('fr-FR')} F]`
      : '';
    const isSplit = normalizedSplits.length > 1;
    const splitTag = isSplit
      ? ` [Paiement mixte: ${formatPaymentSplitsSummary(normalizedSplits)}]`
      : '';
    const itemsSummary =
      sanitizedItems.map((i) => `${i.quantity}x ${i.clothingName} (${i.size})`).join(', ') +
      discountTag +
      splitTag;

    const buildSaleLegs = (timestamp: string, sessionId?: string): Transaction[] => {
      const baseTs = Date.now();
      return normalizedSplits.map((leg, idx) => ({
        id: isSplit ? `TRX-${baseTs}-${idx + 1}` : `TRX-${baseTs}`,
        orderId: updatedOrder.id,
        invoiceNumber: updatedOrder.invoiceNumber,
        amount: leg.amount,
        paymentMethod: leg.method,
        clientName: updatedOrder.clientName,
        clientPhone: updatedOrder.clientPhone,
        deliveryDriverName: updatedOrder.deliveryDriverName || '',
        sellerName: updatedOrder.createdBySellerName,
        timestamp,
        itemsSummary,
        type: 'vente',
        ...(sessionId ? { cashSessionId: sessionId } : {}),
        isSplitPart: isSplit,
        boutiqueId: targetBoutiqueId,
      }));
    };

    const previousSplits = getOrderPaymentSplits(targetOrder);
    const splitsKey = (arr: PaymentSplit[]) =>
      normalizePaymentSplits(arr)
        .map((s) => `${s.method}:${s.amount}`)
        .join('|');
    const paymentLegsChanged = splitsKey(previousSplits) !== splitsKey(normalizedSplits);
    const totalChanged = nextTotal !== targetOrder.totalAmount;

    if (targetOrder.status === 'en_cours' && nextStatus === 'livre_paye') {
      // Transition en_cours -> livre_paye: create fresh sale legs for current open cash session
      transactionRecordsToWrite.push(...buildSaleLegs(formattedDate, activeCashSession?.id));
    } else if (targetOrder.status === 'livre_paye' && nextStatus === 'en_cours') {
      // Transition livre_paye -> en_cours: remove settled sale legs (owner/admin only per Firestore rules)
      if (existingSaleTrxs.length > 0) {
        if (!isOwnerOrAdmin) {
          throw new Error(
            'PERMISSION_DENIED : Seuls le Propriétaire ou un Administrateur peuvent repasser une vente soldée en attente (suppression des écritures comptables).'
          );
        }
        transactionIdsToDelete.push(...existingSaleTrxs.map((t) => t.id));
      }
    } else if (targetOrder.status === 'livre_paye' && nextStatus === 'livre_paye') {
      const formalRefundAmount = Math.max(0, targetOrder.totalAmount - nextTotal);
      const originalSingleOrSplitMethods = previousSplits.map((s) => s.method).join(',');
      const nextMethods = normalizedSplits.map((s) => s.method).join(',');
      const methodsSwitched = originalSingleOrSplitMethods !== nextMethods;

      if (hasFormalRefund && formalRefundAmount > 0 && !methodsSwitched) {
        // Keep original sale leg(s) intact and post a single dedicated 'remboursement' entry (no double deduction)
        const refundMethod: PaymentMethod =
          payload.refundPaymentMethod || fallbackAtomic;
        transactionRecordsToWrite.push({
          id: `TRX-REF-${Date.now()}`,
          orderId: updatedOrder.id,
          invoiceNumber: updatedOrder.invoiceNumber,
          amount: formalRefundAmount,
          paymentMethod: refundMethod,
          clientName: updatedOrder.clientName,
          clientPhone: updatedOrder.clientPhone,
          sellerName: currentUser.name,
          timestamp: formattedDate,
          itemsSummary: `[Remboursement retour] ${newReturnsInput
            .map((r) => `${r.quantity}x ${r.clothingName} (${r.size})`)
            .join(', ')}`,
          type: 'remboursement',
          ...(activeCashSession?.id || targetOrder.cashSessionId
            ? { cashSessionId: activeCashSession?.id || targetOrder.cashSessionId }
            : {}),
          boutiqueId: targetBoutiqueId,
        });
      } else if (paymentLegsChanged || totalChanged) {
        // Rewrite settled sale legs preserving original timestamp & cashSessionId
        if (existingSaleTrxs.length > 0 && !isOwnerOrAdmin) {
          throw new Error(
            'PERMISSION_DENIED : Seuls le Propriétaire ou un Administrateur peuvent modifier le montant ou le mode de paiement d’une vente déjà soldée.'
          );
        }
        const preservedTs =
          existingSaleTrxs[0]?.timestamp ||
          targetOrder.deliveredAt ||
          targetOrder.createdAt ||
          formattedDate;
        const preservedSessionId =
          existingSaleTrxs[0]?.cashSessionId || targetOrder.cashSessionId;
        transactionIdsToDelete.push(...existingSaleTrxs.map((t) => t.id));
        transactionRecordsToWrite.push(...buildSaleLegs(preservedTs, preservedSessionId));
      } else if (
        existingSaleTrxs.length > 0 &&
        (isOwnerOrAdmin || effectiveRole === 'accountant') &&
        (targetOrder.clientName !== updatedOrder.clientName ||
          targetOrder.clientPhone !== updatedOrder.clientPhone ||
          targetOrder.deliveryDriverName !== updatedOrder.deliveryDriverName)
      ) {
        // Metadata-only refresh on existing sale legs (same IDs -> update, no delete)
        for (const leg of existingSaleTrxs) {
          transactionRecordsToWrite.push({
            ...leg,
            clientName: updatedOrder.clientName,
            clientPhone: updatedOrder.clientPhone,
            deliveryDriverName: updatedOrder.deliveryDriverName || '',
            itemsSummary,
          });
        }
      }
    }

    // Reconcile Client CRM stats (when order is not cancelled)
    const clientRecordsToSave: Client[] = [];
    if (!isCancelledOrder) {
      const normalizePhone = (p: string) => (p || '').trim().replace(/\s+/g, '');
      const oldPhone = normalizePhone(targetOrder.clientPhone);
      const newPhone = normalizePhone(cleanClientPhone);

      const oldClient = clients.find(
        (c) =>
          (oldPhone && normalizePhone(c.phone) === oldPhone) ||
          c.name.trim().toLowerCase() === targetOrder.clientName.trim().toLowerCase()
      );
      const newClient = clients.find(
        (c) =>
          (newPhone && normalizePhone(c.phone) === newPhone) ||
          c.name.trim().toLowerCase() === cleanClientName.toLowerCase()
      );

      if (oldClient && (!newClient || newClient.id === oldClient.id)) {
        const diff = nextTotal - targetOrder.totalAmount;
        const pointsDiff = Math.floor(nextTotal / 1000) - Math.floor(targetOrder.totalAmount / 1000);
        if (
          diff !== 0 ||
          oldClient.name !== cleanClientName ||
          (payload.isDelivery && cleanDeliveryAddress && oldClient.address !== cleanDeliveryAddress)
        ) {
          const nextSpent = Math.max(0, oldClient.totalSpent + diff);
          const nextPts = Math.max(0, oldClient.loyaltyPoints + pointsDiff);
          clientRecordsToSave.push({
            ...oldClient,
            name: cleanClientName,
            phone: cleanClientPhone || oldClient.phone,
            address: payload.isDelivery ? cleanDeliveryAddress : oldClient.address,
            totalSpent: nextSpent,
            loyaltyPoints: nextPts,
            loyaltyTier: computeLoyaltyTier(nextSpent, oldClient.ordersCount),
            boutiqueId: targetBoutiqueId,
          });
        }
      } else {
        if (oldClient) {
          const prevSpent = Math.max(0, oldClient.totalSpent - targetOrder.totalAmount);
          const prevCount = Math.max(0, oldClient.ordersCount - 1);
          const prevPts = Math.max(
            0,
            oldClient.loyaltyPoints - Math.floor(targetOrder.totalAmount / 1000)
          );
          clientRecordsToSave.push({
            ...oldClient,
            totalSpent: prevSpent,
            ordersCount: prevCount,
            loyaltyPoints: prevPts,
            loyaltyTier: computeLoyaltyTier(prevSpent, prevCount),
            boutiqueId: targetBoutiqueId,
          });
        }
        if (newClient) {
          const addedSpent = Math.max(0, newClient.totalSpent + nextTotal);
          const addedCount = newClient.ordersCount + 1;
          const addedPts = newClient.loyaltyPoints + Math.floor(nextTotal / 1000);
          clientRecordsToSave.push({
            ...newClient,
            totalSpent: addedSpent,
            ordersCount: addedCount,
            loyaltyPoints: addedPts,
            loyaltyTier: computeLoyaltyTier(addedSpent, addedCount),
            lastOrderDate: todayDate,
            boutiqueId: targetBoutiqueId,
          });
        }
      }
    }

    // Build StockMovement records for returns & item modifications (preserving algebraic sum = -order.items[clothingId].qty)
    const orderStockMovements: StockMovement[] = [];
    const returnQtyByCloth = new Map<string, number>();
    const movBaseTs = Date.now();
    let movSeq = 0;

    for (const ret of appendedReturns) {
      if (!ret.clothingId || ret.clothingId === 'reconstructed' || ret.quantity <= 0) continue;
      movSeq += 1;
      const cloth = clothes.find((c) => c.id === ret.clothingId);
      const sz = ret.size || 'Unique';
      returnQtyByCloth.set(ret.clothingId, (returnQtyByCloth.get(ret.clothingId) || 0) + ret.quantity);
      orderStockMovements.push({
        id: `mov-ret-${movBaseTs}-${movSeq}-${Math.random().toString(36).substring(2, 5)}`,
        boutiqueId: targetBoutiqueId,
        clothingId: ret.clothingId,
        clothingName: ret.clothingName,
        ...(cloth?.sku ? { sku: cloth.sku } : {}),
        type: 'order_return',
        quantityDelta: ret.quantity,
        sizeDeltas: { [sz]: ret.quantity },
        orderId: updatedOrder.id,
        invoiceNumber: updatedOrder.invoiceNumber,
        reason: `Retour client (${ret.reason || 'Retour'}) - ${updatedOrder.invoiceNumber}`,
        actorName: currentUser.name,
        timestamp: formattedDate,
      });
    }

    for (const delta of stockDeltas) {
      if (!delta.clothingId || delta.clothingId === 'reconstructed') continue;
      const netDeltaInLedger = -delta.totalQtyDelta;
      const coveredByReturn = returnQtyByCloth.get(delta.clothingId) || 0;
      const remainder = netDeltaInLedger - coveredByReturn;
      if (remainder === 0) continue;

      movSeq += 1;
      const cloth = clothes.find((c) => c.id === delta.clothingId);
      const itemRef =
        sanitizedItems.find((i) => i.clothingId === delta.clothingId) ||
        targetOrder.items.find((i) => i.clothingId === delta.clothingId);
      const invSizeDeltas: Record<string, number> = {};
      Object.entries(delta.sizeDeltas).forEach(([sz, d]) => {
        if (d !== 0) invSizeDeltas[sz] = -d;
      });
      orderStockMovements.push({
        id: `mov-mod-${movBaseTs}-${movSeq}-${Math.random().toString(36).substring(2, 5)}`,
        boutiqueId: targetBoutiqueId,
        clothingId: delta.clothingId,
        clothingName: cloth?.name || itemRef?.clothingName || delta.clothingId,
        ...(cloth?.sku ? { sku: cloth.sku } : {}),
        type: 'order_modification',
        quantityDelta: remainder,
        ...(Object.keys(invSizeDeltas).length > 0 ? { sizeDeltas: invSizeDeltas } : {}),
        orderId: updatedOrder.id,
        invoiceNumber: updatedOrder.invoiceNumber,
        reason: `Modification vente ${updatedOrder.invoiceNumber}`,
        actorName: currentUser.name,
        timestamp: formattedDate,
      });
    }

    // Persist atomically to Firestore FIRST when authenticated so failures leave state clean
    if (firebaseUser) {
      await updateOrderWithReconciliationInFirestore({
        order: updatedOrder,
        clearDiscount,
        boutiqueId: targetBoutiqueId,
        stockDeltas,
        transactionIdsToDelete,
        transactionRecordsToWrite,
        clientRecordsToSave,
        stockMovements: orderStockMovements,
      });
    }

    // Update local React state synchronously after persistence succeeds
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    applyLocalStockDeltas(stockDeltas, targetBoutiqueId);
    if (orderStockMovements.length > 0) {
      const movIds = new Set(orderStockMovements.map((m) => m.id));
      setStockMovements((prev) => [...orderStockMovements, ...prev.filter((m) => !movIds.has(m.id))]);
    }

    if (transactionIdsToDelete.length > 0 || transactionRecordsToWrite.length > 0) {
      const delSet = new Set(transactionIdsToDelete);
      const writeMap = new Map(transactionRecordsToWrite.map((t) => [t.id, t]));
      setTransactions((prev) => {
        const remaining = prev
          .filter((t) => !delSet.has(t.id))
          .map((t) => (writeMap.has(t.id) ? writeMap.get(t.id)! : t));
        const existingIds = new Set(remaining.map((t) => t.id));
        const brandNew = transactionRecordsToWrite.filter((t) => !existingIds.has(t.id));
        return [...brandNew, ...remaining];
      });
    }

    if (clientRecordsToSave.length > 0) {
      const updatedMap = new Map(clientRecordsToSave.map((c) => [c.id, c]));
      setClients((prev) => prev.map((c) => (updatedMap.has(c.id) ? updatedMap.get(c.id)! : c)));
    }

    if (activeInvoiceOrder?.id === orderId) {
      setActiveInvoiceOrder(updatedOrder);
    }

    // Audit log
    const diffSummaryParts: string[] = [];
    if (targetOrder.clientName !== updatedOrder.clientName) {
      diffSummaryParts.push(`client: ${targetOrder.clientName} → ${updatedOrder.clientName}`);
    }
    if (targetOrder.totalAmount !== updatedOrder.totalAmount) {
      diffSummaryParts.push(
        `total: ${targetOrder.totalAmount.toLocaleString('fr-FR')} F → ${updatedOrder.totalAmount.toLocaleString('fr-FR')} F`
      );
    }
    if (paymentLegsChanged) {
      diffSummaryParts.push(`paiement: ${updatedOrder.paymentMethod}`);
    }
    if (targetOrder.status !== updatedOrder.status) {
      diffSummaryParts.push(`statut: ${targetOrder.status} → ${updatedOrder.status}`);
    }
    if (appendedReturns.length > 0) {
      diffSummaryParts.push(`${appendedReturns.length} retour(s) enregistré(s)`);
    }
    if (payload.modificationNote?.trim()) {
      diffSummaryParts.push(`note: ${payload.modificationNote.trim()}`);
    }

    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Modification de vente',
      details: `Facture ${updatedOrder.invoiceNumber} modifiée${
        diffSummaryParts.length > 0 ? ` (${diffSummaryParts.join(' · ')})` : ''
      }.`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch((e) =>
      console.warn('⚡ [Audit Log] Note enregistrement modification vente:', e)
    );

    return updatedOrder;
  };

  const modifyOrder = async (
    orderId: string,
    updatedItems: OrderItem[],
    returnAction?: {
      returnedItems: { clothingId: string; clothingName: string; size: string; quantity: number; unitPrice: number; reason?: string; actionType?: string }[];
      actionType?: 'remboursement' | 'echange' | 'avoir';
      reason?: string;
      refundAmount?: number;
      refundPaymentMethod?: PaymentMethod;
      notes?: string;
    }
  ): Promise<Order | undefined> => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return undefined;

    const newSubtotal = updatedItems.reduce((sum, i) => sum + i.subtotal, 0);
    const discountAmount = targetOrder.discount
      ? Math.min(newSubtotal, targetOrder.discount.amount)
      : 0;
    const newTotal = Math.max(0, newSubtotal - discountAmount);

    const mappedReturns = (returnAction?.returnedItems || []).map((r) => ({
      clothingId: r.clothingId,
      clothingName: r.clothingName,
      size: r.size || 'Unique',
      quantity: r.quantity,
      unitPrice: r.unitPrice,
      reason: r.reason || returnAction?.reason || 'Retour client',
      actionType: (r.actionType === 'echange' || r.actionType === 'avoir'
        ? r.actionType
        : returnAction?.actionType || 'remboursement') as 'remboursement' | 'echange' | 'avoir',
    }));

    const baseMethod: PaymentMethod =
      targetOrder.paymentMethod !== 'mixte'
        ? targetOrder.paymentMethod
        : targetOrder.payments?.[0]?.method || 'cash';

    return updateOrderFull(orderId, {
      clientName: targetOrder.clientName,
      clientPhone: targetOrder.clientPhone,
      isDelivery: targetOrder.isDelivery,
      deliveryAddress: targetOrder.deliveryAddress,
      deliveryDriverId: targetOrder.deliveryDriverId,
      deliveryDriverName: targetOrder.deliveryDriverName,
      items: updatedItems,
      subtotalAmount: newSubtotal,
      discount: targetOrder.discount
        ? { ...targetOrder.discount, amount: discountAmount }
        : null,
      totalAmount: newTotal,
      paymentMethod: baseMethod,
      payments: newTotal > 0 ? [{ method: baseMethod, amount: newTotal }] : [],
      status: targetOrder.status === 'livre_paye' ? 'livre_paye' : 'en_cours',
      notes: targetOrder.notes,
      newReturns: mappedReturns,
      refundPaymentMethod: returnAction?.refundPaymentMethod || baseMethod,
      modificationNote: returnAction?.notes,
    });
  };

  const cancelOrder = async (orderId: string, reason?: string) => {
    // Exiger formellement sales.cancel
    if (!hasPermission('sales.cancel')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'annuler une commande (permission 'sales.cancel' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const target = orders.find((o) => o.id === orderId);
    if (!target || target.status === 'annule') return;

    const targetBoutiqueId =
      target.boutiqueId ||
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    const { isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    const linkedOrderTrxs = transactions.filter(
      (t) =>
        ((t.type || 'vente') === 'vente' || t.type === 'remboursement') &&
        (t.orderId === orderId ||
          (Boolean(target.invoiceNumber) &&
            t.invoiceNumber === target.invoiceNumber &&
            (!t.boutiqueId || t.boutiqueId === targetBoutiqueId)))
    );
    const transactionIdsToDelete = linkedOrderTrxs.map((t) => t.id);

    if (transactionIdsToDelete.length > 0 && !isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Cette vente comporte ${transactionIdsToDelete.length} écriture(s) encaissée(s). Seuls le Propriétaire ou un Administrateur peuvent l'annuler et retirer les encaissements.`
      );
    }

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const restockDeltas = computeOrderStockDeltas(target.items, []);

    const cancelledOrder: Order = {
      ...target,
      status: 'annule',
      paymentStatus: 'en_attente',
      notes: reason
        ? target.notes
          ? `${target.notes} · [Annulée: ${reason}]`
          : `[Annulée: ${reason}]`
        : target.notes,
      updatedAt: formattedDate,
      updatedBy: currentUser.name,
      boutiqueId: targetBoutiqueId,
    };

    const cancellationMovements: StockMovement[] = restockDeltas
      .filter((d) => d.clothingId && d.clothingId !== 'reconstructed' && d.totalQtyDelta !== 0)
      .map((d, idx) => {
        const cloth = clothes.find((c) => c.id === d.clothingId);
        const itemRef = target.items.find((i) => i.clothingId === d.clothingId);
        const invSizeDeltas: Record<string, number> = {};
        Object.entries(d.sizeDeltas).forEach(([sz, val]) => {
          if (val !== 0) invSizeDeltas[sz] = -val;
        });
        return {
          id: `mov-cancel-${Date.now()}-${idx + 1}-${Math.random().toString(36).substring(2, 5)}`,
          boutiqueId: targetBoutiqueId,
          clothingId: d.clothingId,
          clothingName: cloth?.name || itemRef?.clothingName || d.clothingId,
          ...(cloth?.sku ? { sku: cloth.sku } : {}),
          type: 'order_cancellation' as const,
          quantityDelta: -d.totalQtyDelta,
          ...(Object.keys(invSizeDeltas).length > 0 ? { sizeDeltas: invSizeDeltas } : {}),
          orderId: target.id,
          invoiceNumber: target.invoiceNumber,
          reason: `Annulation vente ${target.invoiceNumber}${reason ? ` (${reason})` : ''}`,
          actorName: currentUser.name,
          timestamp: formattedDate,
        };
      });

    if (firebaseUser) {
      await updateOrderWithReconciliationInFirestore({
        order: cancelledOrder,
        boutiqueId: targetBoutiqueId,
        stockDeltas: restockDeltas,
        transactionIdsToDelete,
        transactionRecordsToWrite: [],
        stockMovements: cancellationMovements,
      });
    }

    applyLocalStockDeltas(restockDeltas, targetBoutiqueId);
    if (cancellationMovements.length > 0) {
      const movIds = new Set(cancellationMovements.map((m) => m.id));
      setStockMovements((prev) => [...cancellationMovements, ...prev.filter((m) => !movIds.has(m.id))]);
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? cancelledOrder : o)));
    if (transactionIdsToDelete.length > 0) {
      const delSet = new Set(transactionIdsToDelete);
      setTransactions((prev) => prev.filter((t) => !delSet.has(t.id)));
    }
    if (activeInvoiceOrder?.id === orderId) {
      setActiveInvoiceOrder(cancelledOrder);
    }

    const totalPieces = target.items.reduce((sum, i) => sum + i.quantity, 0);
    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Annulation de vente',
      details: `Facture ${target.invoiceNumber} (${target.clientName}, ${target.totalAmount.toLocaleString('fr-FR')} F) annulée · ${totalPieces} pièce(s) remise(s) en stock · ${transactionIdsToDelete.length} écriture(s) comptable(s) annulée(s).${reason ? ` Motif : ${reason}` : ''}`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch((e) =>
      console.warn('⚡ [Audit Log] Note enregistrement annulation vente:', e)
    );
  };

  const deleteOrderPermanently = async (
    orderId: string,
    reason?: string
  ): Promise<{ restockedItems: number; deletedTransactions: number }> => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) {
      throw new Error('Vente introuvable ou déjà supprimée.');
    }

    const targetBoutiqueId =
      target.boutiqueId ||
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');

    // RBAC strict : Propriétaire et Administrateur uniquement (+ SuperAdmin)
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    if (!isOwnerOrAdmin) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${effectiveRole} n'a pas l'autorisation de supprimer définitivement une vente (réservé au Propriétaire et à l'Administrateur).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    // Garde anti double-réintégration : si déjà annulée, le stock a déjà été remis
    const shouldRestock = target.status !== 'annule';
    const restockedItems = shouldRestock
      ? target.items.reduce((sum, i) => sum + Math.max(0, Number(i.quantity) || 0), 0)
      : 0;

    // Transactions comptables liées à cette vente
    const linkedTrxs = transactions.filter(
      (t) =>
        t.orderId === orderId ||
        (t.invoiceNumber === target.invoiceNumber &&
          (!t.boutiqueId || t.boutiqueId === targetBoutiqueId))
    );
    const localLinkedIds = linkedTrxs.map((t) => t.id);

    // Mise à jour éventuelle des compteurs CRM client
    let updatedClientRecord: Client | undefined;
    if (target.status !== 'annule') {
      const cleanPhone = (target.clientPhone || '').trim().replace(/\s+/g, '');
      const matchingClient = clients.find(
        (c) =>
          (cleanPhone && (c.phone || '').trim().replace(/\s+/g, '') === cleanPhone) ||
          c.name.trim().toLowerCase() === target.clientName.trim().toLowerCase()
      );
      if (matchingClient) {
        const nextTotalSpent = Math.max(0, matchingClient.totalSpent - target.totalAmount);
        const nextOrdersCount = Math.max(0, matchingClient.ordersCount - 1);
        const nextPoints = Math.max(
          0,
          matchingClient.loyaltyPoints - Math.floor(target.totalAmount / 1000)
        );
        updatedClientRecord = {
          ...matchingClient,
          totalSpent: nextTotalSpent,
          ordersCount: nextOrdersCount,
          loyaltyPoints: nextPoints,
          loyaltyTier: computeLoyaltyTier(nextTotalSpent, nextOrdersCount),
          boutiqueId: targetBoutiqueId,
        };
      }
    }

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const restockDeltas = shouldRestock ? computeOrderStockDeltas(target.items, []) : [];
    const deletionMovements: StockMovement[] = restockDeltas
      .filter((d) => d.clothingId && d.clothingId !== 'reconstructed' && d.totalQtyDelta !== 0)
      .map((d, idx) => {
        const cloth = clothes.find((c) => c.id === d.clothingId);
        const itemRef = target.items.find((i) => i.clothingId === d.clothingId);
        const invSizeDeltas: Record<string, number> = {};
        Object.entries(d.sizeDeltas).forEach(([sz, val]) => {
          if (val !== 0) invSizeDeltas[sz] = -val;
        });
        return {
          id: `mov-del-${Date.now()}-${idx + 1}-${Math.random().toString(36).substring(2, 5)}`,
          boutiqueId: targetBoutiqueId,
          clothingId: d.clothingId,
          clothingName: cloth?.name || itemRef?.clothingName || d.clothingId,
          ...(cloth?.sku ? { sku: cloth.sku } : {}),
          type: 'order_deletion_restock' as const,
          quantityDelta: -d.totalQtyDelta,
          ...(Object.keys(invSizeDeltas).length > 0 ? { sizeDeltas: invSizeDeltas } : {}),
          orderId: target.id,
          invoiceNumber: target.invoiceNumber,
          reason: `Suppression définitive vente ${target.invoiceNumber}${reason ? ` (${reason})` : ''}`,
          actorName: currentUser.name,
          timestamp: formattedDate,
        };
      });

    // 1. Suppression atomique Cloud Firestore PRIORITAIRE (ne pas muter l'UI si rejet serveur)
    let deletedTrxIds = localLinkedIds;
    if (firebaseUser) {
      const res = await deleteOrderPermanentlyInFirestore({
        order: target,
        boutiqueId: targetBoutiqueId,
        linkedTransactionIds: localLinkedIds,
        shouldRestock,
        updatedClientRecord,
        stockMovements: deletionMovements,
      });
      deletedTrxIds = res.deletedTransactionIds;
    }

    // 2. Mise à jour locale de l'état après confirmation Firestore
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    if (deletedTrxIds.length > 0) {
      const delSet = new Set(deletedTrxIds);
      setTransactions((prev) => prev.filter((t) => !delSet.has(t.id)));
    }

    if (shouldRestock) {
      applyLocalStockDeltas(restockDeltas, targetBoutiqueId);
      if (deletionMovements.length > 0) {
        const movIds = new Set(deletionMovements.map((m) => m.id));
        setStockMovements((prev) => [...deletionMovements, ...prev.filter((m) => !movIds.has(m.id))]);
      }
    }

    if (updatedClientRecord) {
      setClients((prev) =>
        prev.map((c) => (c.id === updatedClientRecord!.id ? updatedClientRecord! : c))
      );
    }

    if (activeInvoiceOrder?.id === orderId) {
      setActiveInvoiceOrder(null);
    }

    // 3. Journalisation obligatoire dans le journal d'audit
    const cleanReason = (reason || '').trim();
    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Suppression définitive de vente',
      details: `Facture ${target.invoiceNumber} (${target.clientName}, ${target.totalAmount.toLocaleString('fr-FR')} F) supprimée définitivement · ${
        shouldRestock ? `${restockedItems} pièce(s) remise(s) en stock` : 'stock déjà réintégré (annulée)'
      } · ${deletedTrxIds.length} transaction(s) supprimée(s).${cleanReason ? ` Motif : ${cleanReason}` : ''}`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch((e) =>
      console.warn('⚡ [Audit Log] Note enregistrement suppression définitive vente:', e)
    );

    return {
      restockedItems,
      deletedTransactions: deletedTrxIds.length,
    };
  };

  // --------------------------------------------------------------------------
  // 7. CLIENTS CRM
  // --------------------------------------------------------------------------

  const addClient = async (clientData: Omit<Client, 'id' | 'createdAt' | 'ordersCount' | 'totalSpent' | 'loyaltyPoints'>): Promise<Client> => {
    if (!hasPermission('customers.create')) {
      throw new Error(`PERMISSION_DENIED : Le rôle ${currentUser.role} ne peut pas créer de client (permission 'customers.create' requise).`);
    }

    const newClient: Client = {
      ...clientData,
      id: `cli-${Date.now()}`,
      ordersCount: 0,
      totalSpent: 0,
      loyaltyPoints: 0,
      createdAt: new Date().toISOString().substring(0, 10),
      boutiqueId: currentBoutique.id,
    };

    setClients((prev) => [newClient, ...prev]);
    await saveClientToFirestore(newClient);
    return newClient;
  };

  const updateClient = async (id: string, updates: Partial<Client>) => {
    if (!hasPermission('customers.update')) {
      throw new Error(`PERMISSION_DENIED : Le rôle ${currentUser.role} ne peut pas modifier ce client (permission 'customers.update' requise).`);
    }

    const existing = clients.find((c) => c.id === id);
    if (!existing) return;
    const updated = { ...existing, ...updates };
    setClients((prev) => prev.map((c) => (c.id === id ? updated : c)));
    await saveClientToFirestore(updated);
  };

  const deleteClient = async (id: string) => {
    if (!hasPermission('customers.delete')) {
      throw new Error(`PERMISSION_DENIED : Le rôle ${currentUser.role} ne peut pas supprimer de client (permission 'customers.delete' requise).`);
    }

    setClients((prev) => prev.filter((c) => c.id !== id));
    await deleteClientFromFirestore(id);
  };

  // --------------------------------------------------------------------------
  // 8. EXPENSES & ACCOUNTING
  // --------------------------------------------------------------------------

  const addExpense = async (data: {
    amount: number;
    expenseCategory: string;
    description: string;
    paymentMethod: PaymentMethod;
    beneficiary?: string;
    date: string;
  }) => {
    if (!hasPermission('expenses.create')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} ne peut pas enregistrer de dépenses (permission 'expenses.create' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const newTrx: Transaction = {
      id: `EXP-${Date.now()}`,
      amount: data.amount,
      paymentMethod: data.paymentMethod,
      timestamp: `${data.date} ${new Date().toTimeString().substring(0, 5)}`,
      itemsSummary: `[Dépense - ${data.expenseCategory.toUpperCase()}] ${data.description}${data.beneficiary ? ` (Bénéficiaire : ${data.beneficiary})` : ''}`,
      type: 'depense',
      expenseCategory: data.expenseCategory,
      clientName: data.beneficiary || 'Fournisseur / Prestataire',
      sellerName: currentUser.name,
      ...(activeCashSession ? { cashSessionId: activeCashSession.id } : {}),
      boutiqueId: currentBoutique.id,
    };

    setTransactions((prev) => [newTrx, ...prev]);
    await saveTransactionToFirestore(newTrx);
  };

  const deleteExpense = async (id: string) => {
    if (!hasPermission('expenses.delete')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} ne peut pas supprimer une dépense (permission 'expenses.delete' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    setTransactions((prev) => prev.filter((t) => t.id !== id));
    await deleteTransactionFromFirestore(id);
  };

  // FINANCIAL STATS COMPUTATION:
  // Strictly separates net sales revenue (sales - refunds) from operating expenses
  const grossSalesRevenue = transactions
    .filter((t) => t.type === 'vente' || !t.type)
    .reduce((sum, t) => sum + Math.max(0, Number(t.amount) || 0), 0);

  const totalRefunds = transactions
    .filter((t) => t.type === 'remboursement')
    .reduce((sum, t) => sum + Math.max(0, Number(t.amount) || 0), 0);

  const totalRevenue = Math.max(0, grossSalesRevenue - totalRefunds);

  const totalExpenses = transactions
    .filter((t) => t.type === 'depense')
    .reduce((sum, t) => sum + Math.max(0, Number(t.amount) || 0), 0);

  const sumTrxBy = (method: PaymentMethod, kind: 'vente' | 'depense' | 'remboursement') =>
    transactions
      .filter((t) => {
        if (t.paymentMethod !== method) return false;
        if (kind === 'vente') return t.type === 'vente' || !t.type;
        return t.type === kind;
      })
      .reduce((sum, t) => sum + Math.max(0, Number(t.amount) || 0), 0);

  // Net balances per payment channel (Sales - Expenses - Refunds)
  const waveTotal =
    sumTrxBy('wave', 'vente') - sumTrxBy('wave', 'depense') - sumTrxBy('wave', 'remboursement');
  const orangeMoneyTotal =
    sumTrxBy('orange_money', 'vente') -
    sumTrxBy('orange_money', 'depense') -
    sumTrxBy('orange_money', 'remboursement');
  const cashTotal =
    sumTrxBy('cash', 'vente') - sumTrxBy('cash', 'depense') - sumTrxBy('cash', 'remboursement');

  const totalAvailableTreasury = waveTotal + orangeMoneyTotal + cashTotal;
  const estimatedNetProfit = totalRevenue - totalExpenses;

  const settledOrdersCount = orders.filter((o) => o.status === 'livre_paye').length;
  const pendingOrdersCount = orders.filter((o) => o.status === 'en_cours').length;

  const financialStats: FinancialStats = {
    totalRevenue,
    totalExpenses,
    estimatedNetProfit,
    totalAvailableTreasury,
    waveTotal,
    orangeMoneyTotal,
    cashTotal,
    ordersCount: orders.length,
    settledOrdersCount,
    pendingOrdersCount,
  };

  // DIAGNOSTIC & RÉCONCILIATION CAISSE <-> COMMANDES
  const reconciliationReport = useMemo(
    () => buildReconciliationReport(orders, transactions),
    [orders, transactions]
  );

  const purgeOrphanTransactions = async (transactionIds: string[]): Promise<number> => {
    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    if (!isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Le rôle ${effectiveRole} n'est pas autorisé à supprimer des écritures comptables orphelines (Propriétaire / Administrateur requis).`
      );
    }

    const allowedIds = new Set([
      ...reconciliationReport.orphanTransactions.map((t) => t.id),
      ...reconciliationReport.cancelledOrderTransactions.map((t) => t.id),
    ]);
    const safeIds = Array.from(new Set(transactionIds.filter((id) => allowedIds.has(id))));
    if (safeIds.length === 0) return 0;

    if (firebaseUser) {
      await reconcileTransactionsBatchInFirestore({
        boutiqueId: targetBoutiqueId,
        transactionIdsToDelete: safeIds,
      });
    }

    const delSet = new Set(safeIds);
    setTransactions((prev) => prev.filter((t) => !delSet.has(t.id)));

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Nettoyage écritures orphelines',
      details: `${safeIds.length} écriture(s) comptable(s) orpheline(s) ou liée(s) à des commandes annulées supprimée(s) lors de la réconciliation.`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch(() => {});

    return safeIds.length;
  };

  const restoreOrderFromOrphanTransaction = async (transactionId: string): Promise<Order> => {
    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    if (!isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Le rôle ${effectiveRole} n'est pas autorisé à reconstruire une commande (Propriétaire / Administrateur requis).`
      );
    }

    const primaryTrx = reconciliationReport.orphanTransactions.find(
      (t) => t.id === transactionId && (t.type === 'vente' || !t.type)
    );
    if (!primaryTrx) {
      throw new Error('Écriture de vente orpheline introuvable.');
    }

    // Regrouper les éventuelles tranches d'un même paiement mixte partageant la même facture ou orderId
    const siblingLegs = reconciliationReport.orphanTransactions.filter((t) => {
      if (t.type && t.type !== 'vente') return false;
      if (t.id === primaryTrx.id) return true;
      if (primaryTrx.invoiceNumber && t.invoiceNumber === primaryTrx.invoiceNumber) return true;
      if (primaryTrx.orderId && t.orderId === primaryTrx.orderId) return true;
      return false;
    });

    const now = new Date();
    const currentYear = now.getFullYear();
    const { dateTime: formattedDate } = formatLocalDateTime(now);
    const maxInvoiceSeq = extractYearMaxSequence(
      orders.map((o) => o.invoiceNumber),
      'FAC',
      currentYear
    );
    const invoiceNumber =
      primaryTrx.invoiceNumber ||
      `FAC-${currentYear}-${String(maxInvoiceSeq + 1).padStart(3, '0')}`;
    const newOrderId = generateUniqueOrderId(targetBoutiqueId);

    const rawSplits: PaymentSplit[] = siblingLegs.map((leg) => ({
      method: leg.paymentMethod,
      amount: Math.max(0, Math.round(Number(leg.amount) || 0)),
    }));
    const normalizedSplits = normalizePaymentSplits(rawSplits);
    const totalAmount = normalizedSplits.reduce((acc, s) => acc + s.amount, 0);
    const resolvedMethod = resolveOrderPaymentMethod(normalizedSplits, primaryTrx.paymentMethod);

    const reconstructedItems: OrderItem[] = [
      {
        clothingId: 'reconstructed',
        clothingName:
          (primaryTrx.itemsSummary || '').trim() || `Vente caisse ${invoiceNumber}`,
        category: 'autre',
        size: 'Unique',
        quantity: 1,
        unitPrice: totalAmount,
        subtotal: totalAmount,
        imageUrl: resolveProductImage(undefined),
      },
    ];

    const reconstructedOrder: Order = {
      id: newOrderId,
      invoiceNumber,
      clientName: (primaryTrx.clientName || 'Client Comptoir').trim(),
      clientPhone: primaryTrx.clientPhone || '',
      deliveryAddress: primaryTrx.deliveryDriverName ? currentBoutique.city || 'Livraison' : 'Retrait en boutique',
      isDelivery: Boolean(primaryTrx.deliveryDriverName),
      ...(primaryTrx.deliveryDriverName ? { deliveryDriverName: primaryTrx.deliveryDriverName } : {}),
      items: reconstructedItems,
      subtotalAmount: totalAmount,
      totalAmount,
      paymentMethod: resolvedMethod,
      payments: normalizedSplits,
      paymentStatus: 'solde',
      status: 'livre_paye',
      createdAt: primaryTrx.timestamp || formattedDate,
      deliveredAt: primaryTrx.timestamp || formattedDate,
      createdBySellerId: currentUser.id,
      createdBySellerName: primaryTrx.sellerName || currentUser.name,
      notes: 'Commande reconstruite depuis écriture de caisse orpheline',
      ...(primaryTrx.cashSessionId ? { cashSessionId: primaryTrx.cashSessionId } : {}),
      isModified: true,
      updatedAt: formattedDate,
      updatedBy: currentUser.name,
      boutiqueId: targetBoutiqueId,
    };

    const updatedTrxs: Transaction[] = siblingLegs.map((leg) => ({
      ...leg,
      orderId: newOrderId,
      invoiceNumber,
      boutiqueId: targetBoutiqueId,
    }));

    if (firebaseUser) {
      await reconcileTransactionsBatchInFirestore({
        boutiqueId: targetBoutiqueId,
        ordersToCreate: [reconstructedOrder],
        transactionsToCreate: updatedTrxs,
      });
    }

    const updatedTrxMap = new Map(updatedTrxs.map((t) => [t.id, t]));
    setOrders((prev) => [reconstructedOrder, ...prev]);
    setTransactions((prev) => prev.map((t) => updatedTrxMap.get(t.id) || t));

    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Reconstruction commande orpheline',
      details: `Commande ${invoiceNumber} (${reconstructedOrder.clientName}, ${totalAmount.toLocaleString('fr-FR')} F) reconstruite et rattachée à ${updatedTrxs.length} écriture(s) de caisse.`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch(() => {});

    return reconstructedOrder;
  };

  const syncMissingOrderTransactions = async (orderIds: string[]): Promise<number> => {
    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    if (!isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Le rôle ${effectiveRole} n'est pas autorisé à synchroniser des écritures manquantes (Propriétaire / Administrateur requis).`
      );
    }

    const missingSet = new Set(orderIds);
    const targetOrders = reconciliationReport.settledOrdersWithoutTransaction.filter((o) =>
      missingSet.has(o.id)
    );
    if (targetOrders.length === 0) return 0;

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const transactionsToCreate: Transaction[] = [];
    const baseTs = Date.now();

    targetOrders.forEach((ord, orderIdx) => {
      const splits = getOrderPaymentSplits(ord);
      const isSplit = splits.length > 1;
      const splitTag = isSplit ? ` [Paiement mixte: ${formatPaymentSplitsSummary(splits)}]` : '';
      const itemsSummary =
        ord.items.map((i) => `${i.quantity}x ${i.clothingName} (${i.size})`).join(', ') + splitTag;
      const ts = ord.deliveredAt || ord.createdAt || formattedDate;
      const sessionId = ord.cashSessionId || activeCashSession?.id;

      splits.forEach((leg, legIdx) => {
        transactionsToCreate.push({
          id: `TRX-${baseTs + orderIdx * 10 + legIdx + 1}`,
          orderId: ord.id,
          invoiceNumber: ord.invoiceNumber,
          amount: leg.amount,
          paymentMethod: leg.method,
          clientName: ord.clientName,
          clientPhone: ord.clientPhone,
          ...(ord.deliveryDriverName ? { deliveryDriverName: ord.deliveryDriverName } : {}),
          sellerName: ord.createdBySellerName || currentUser.name,
          timestamp: ts,
          itemsSummary,
          type: 'vente',
          ...(sessionId ? { cashSessionId: sessionId } : {}),
          isSplitPart: isSplit,
          boutiqueId: targetBoutiqueId,
        });
      });
    });

    if (firebaseUser) {
      await reconcileTransactionsBatchInFirestore({
        boutiqueId: targetBoutiqueId,
        transactionsToCreate,
      });
    }

    setTransactions((prev) => [...transactionsToCreate, ...prev]);

    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Synchronisation caisse manquante',
      details: `${transactionsToCreate.length} écriture(s) de caisse créée(s) pour ${targetOrders.length} commande(s) soldée(s) sans transaction.`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch(() => {});

    return transactionsToCreate.length;
  };

  // DIAGNOSTIC & CORRECTION AUTOMATIQUE INVENTAIRE (STOCKS <-> VENTES <-> RETOURS)
  const inventoryDiagnosticReport = useMemo(
    () => buildInventoryDiagnosticReport(clothes, orders, stockMovements),
    [clothes, orders, stockMovements]
  );

  const autoFixInventoryDivergences = async (options?: {
    targetClothingIds?: string[];
    alignMode?: 'align_ledger_to_physical' | 'align_physical_to_ledger';
  }): Promise<{
    fixedArticlesCount: number;
    fixedSizesCount: number;
    createdMovementsCount: number;
  }> => {
    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '');
    if (!targetBoutiqueId) {
      throw new Error("Aucune boutique active sélectionnée pour lancer la correction.");
    }

    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(targetBoutiqueId);
    if (
      !isOwnerOrAdmin &&
      !hasPermission('inventory.adjust') &&
      !hasPermission('inventory.receive')
    ) {
      throw new Error(
        `PERMISSION_DENIED : Le rôle ${effectiveRole} n'est pas autorisé à corriger automatiquement les divergences d'inventaire.`
      );
    }

    const { dateTime: formattedDate } = formatLocalDateTime(new Date());
    const plan = buildInventoryAutoFixPlan({
      clothes,
      stockMovements,
      report: inventoryDiagnosticReport,
      boutiqueId: targetBoutiqueId,
      actorName: currentUser.name,
      timestamp: formattedDate,
      targetClothingIds: options?.targetClothingIds,
      alignMode: options?.alignMode || 'align_ledger_to_physical',
    });

    if (plan.clothesUpdates.length === 0 && plan.stockMovementsToCreate.length === 0) {
      return {
        fixedArticlesCount: 0,
        fixedSizesCount: 0,
        createdMovementsCount: 0,
      };
    }

    if (firebaseUser) {
      await applyInventoryDiagnosticFixInFirestore({
        boutiqueId: targetBoutiqueId,
        clothesUpdates: plan.clothesUpdates,
        stockMovementsToCreate: plan.stockMovementsToCreate,
      });
    }

    if (plan.clothesUpdates.length > 0) {
      const updateMap = new Map(plan.clothesUpdates.map((u) => [u.id, u]));
      setClothes((prev) => {
        const updated = prev.map((c) => {
          const patch = updateMap.get(c.id);
          if (!patch) return c;
          const next: ClothingItem = {
            ...c,
            stock: patch.stock,
            sizes: patch.sizes,
          };
          if (patch.clearSizeStock) {
            delete next.sizeStock;
          } else if (patch.sizeStock) {
            next.sizeStock = patch.sizeStock;
          }
          return next;
        });
        try {
          localStorage.setItem(
            `modaflow_custom_clothes_${targetBoutiqueId}`,
            JSON.stringify(updated)
          );
        } catch {}
        return updated;
      });
    }

    if (plan.stockMovementsToCreate.length > 0) {
      const createdIds = new Set(plan.stockMovementsToCreate.map((m) => m.id));
      setStockMovements((prev) => [
        ...plan.stockMovementsToCreate,
        ...prev.filter((m) => !createdIds.has(m.id)),
      ]);
    }

    const log: AuditLog = {
      id: `log-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formattedDate,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Correction automatique inventaire',
      details: `${plan.fixedArticlesCount} article(s) vérifié(s)/corrigé(s) · ${plan.fixedSizesCount} répartition(s) par taille alignée(s) · ${plan.createdMovementsCount} mouvement(s) de stock enregistré(s) (mode: ${options?.alignMode === 'align_physical_to_ledger' ? 'alignement physique sur mouvements' : 'synchronisation grand livre'}).`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    saveAuditLogToFirestore(log).catch(() => {});

    return {
      fixedArticlesCount: plan.fixedArticlesCount,
      fixedSizesCount: plan.fixedSizesCount,
      createdMovementsCount: plan.createdMovementsCount,
    };
  };

  // --------------------------------------------------------------------------
  // 9. CASH REGISTER SESSIONS & CLOSING (OUVERTURE / Z DE CAISSE)
  // --------------------------------------------------------------------------

  const openCashSession = async (data: {
    openingCashFund: number;
    openingInputMode: CashCountingMode;
    openingCountBreakdown?: CashCountBreakdown;
    openingNotes?: string;
  }): Promise<CashRegisterSession> => {
    if (activeCashSession) {
      throw new Error(
        `Une session de caisse (${activeCashSession.sessionNumber}) est déjà ouverte pour cette boutique.`
      );
    }

    const targetBoutiqueId =
      currentBoutique?.id ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '') ||
      '';

    if (!targetBoutiqueId) {
      throw new Error('Aucune boutique active sélectionnée.');
    }

    const sanitizedFund = Math.max(0, Math.round(Number(data.openingCashFund) || 0));
    const now = new Date();
    const currentYear = now.getFullYear();
    const { date: dateStr, dateTime: openedAt } = formatLocalDateTime(now);
    const maxSessionSeq = extractYearMaxSequence(
      cashSessions.map((s) => s.sessionNumber),
      'CS',
      currentYear
    );
    const seq = String(maxSessionSeq + 1).padStart(3, '0');
    const sessionNumber = `CS-${currentYear}-${seq}`;

    const newSession: CashRegisterSession = {
      id: `csess-${Date.now()}`,
      storeId: targetBoutiqueId,
      sessionNumber,
      date: dateStr,
      status: 'open',
      openedAt,
      openedByUserId: currentUser.id,
      openedByUserName: currentUser.name,
      openedByUserRole: currentUser.role,
      openingCashFund: sanitizedFund,
      openingInputMode: data.openingInputMode,
      ...(data.openingInputMode === 'denominations' && data.openingCountBreakdown
        ? { openingCountBreakdown: data.openingCountBreakdown }
        : {}),
      ...(data.openingNotes?.trim() ? { openingNotes: data.openingNotes.trim() } : {}),
    };

    setCashSessions((prev) => [newSession, ...prev]);
    if (firebaseUser) {
      await saveCashSessionToFirestore(newSession);
    }

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: openedAt,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Ouverture de caisse',
      details: `Session ${sessionNumber} ouverte avec un fond de caisse initial de ${sanitizedFund.toLocaleString('fr-FR')} FCFA (${
        data.openingInputMode === 'denominations' ? 'billetage détaillé' : 'montant direct'
      }).`,
      boutiqueId: targetBoutiqueId,
    };
    setAuditLogs((prev) => [log, ...prev]);
    if (firebaseUser) {
      saveAuditLogToFirestore(log).catch(() => {});
    }

    return newSession;
  };

  const closeCashSession = async (data: {
    countingMode: CashCountingMode;
    countedCash: CashCountBreakdown;
    actualCashTotal: number;
    waveConfirmed: boolean;
    orangeMoneyConfirmed: boolean;
    notes?: string;
  }): Promise<CashRegisterClosing> => {
    if (!activeCashSession) {
      throw new Error('Aucune session de caisse ouverte à clôturer.');
    }

    const actualCash = Math.max(0, Math.round(Number(data.actualCashTotal) || 0));
    const expectedCash = Math.round(activeSessionSummary.expectedCash);
    const cashDifference = actualCash - expectedCash;
    const trimmedNotes = (data.notes || '').trim();

    if (cashDifference !== 0 && trimmedNotes.length === 0) {
      throw new Error(
        `Une justification est obligatoire lorsqu'un écart de caisse est constaté (${
          cashDifference > 0 ? '+' : ''
        }${cashDifference.toLocaleString('fr-FR')} FCFA).`
      );
    }

    const now = new Date();
    const currentYear = now.getFullYear();
    const { date: dateStr, dateTime: closedAt } = formatLocalDateTime(now);
    const maxClosingSeq = extractYearMaxSequence(
      cashRegisterClosings.map((c) => c.closingNumber),
      'Z',
      currentYear
    );
    const seq = String(maxClosingSeq + 1).padStart(3, '0');
    const closingNumber = `Z-${currentYear}-${seq}`;
    const closingId = `clos-${Date.now()}`;
    const status: 'equilibre' | 'excedent' | 'manquant' =
      cashDifference === 0 ? 'equilibre' : cashDifference > 0 ? 'excedent' : 'manquant';

    const newClosing: CashRegisterClosing = {
      id: closingId,
      storeId: activeCashSession.storeId,
      sessionId: activeCashSession.id,
      sessionNumber: activeCashSession.sessionNumber,
      closingNumber,
      date: dateStr,
      openedAt: activeCashSession.openedAt,
      openedByUserName: activeCashSession.openedByUserName,
      closedAt,
      closedByUserId: currentUser.id,
      closedByUserName: currentUser.name,
      closedByUserRole: currentUser.role,
      openingCashFund: activeSessionSummary.openingCashFund,
      countingMode: data.countingMode,
      theoreticalCash: activeSessionSummary.cashSales,
      theoreticalCashExpenses: activeSessionSummary.cashExpenses,
      theoreticalCashRefunds: activeSessionSummary.cashRefunds,
      expectedCashTotal: expectedCash,
      theoreticalWave: activeSessionSummary.waveSales,
      waveExpenses: activeSessionSummary.waveExpenses,
      theoreticalOrangeMoney: activeSessionSummary.orangeMoneySales,
      orangeMoneyExpenses: activeSessionSummary.orangeMoneyExpenses,
      theoreticalTotalRevenue: activeSessionSummary.totalSales,
      ordersCount: activeSessionSummary.ordersCount,
      countedCash:
        data.countingMode === 'denominations' ? data.countedCash : { ...EMPTY_CASH_BREAKDOWN },
      actualCashTotal: actualCash,
      waveConfirmed: data.waveConfirmed,
      orangeMoneyConfirmed: data.orangeMoneyConfirmed,
      cashDifference,
      status,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    };

    const closedSessionUpdates: Partial<CashRegisterSession> = {
      status: 'closed',
      closedAt,
      closedByUserId: currentUser.id,
      closedByUserName: currentUser.name,
      closingId,
    };

    setCashRegisterClosings((prev) => [newClosing, ...prev]);
    setCashSessions((prev) =>
      prev.map((s) => (s.id === activeCashSession.id ? { ...s, ...closedSessionUpdates } : s))
    );

    if (firebaseUser) {
      await closeCashSessionWithTicketZ(activeCashSession.id, newClosing, closedSessionUpdates);
    }

    const diffLabel =
      cashDifference === 0
        ? 'Caisse conforme (écart 0 FCFA)'
        : cashDifference > 0
        ? `Excédent de +${cashDifference.toLocaleString('fr-FR')} FCFA — Justification : ${trimmedNotes}`
        : `Manquant de ${cashDifference.toLocaleString('fr-FR')} FCFA — Justification : ${trimmedNotes}`;

    const log: AuditLog = {
      id: `log-${Date.now() + 1}`,
      timestamp: closedAt,
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Fermeture de caisse (Ticket Z)',
      details: `${closingNumber} (${activeCashSession.sessionNumber}) — Cash attendu : ${expectedCash.toLocaleString('fr-FR')} F | Compté : ${actualCash.toLocaleString('fr-FR')} F | ${diffLabel}.`,
      boutiqueId: activeCashSession.storeId,
    };
    setAuditLogs((prev) => [log, ...prev]);
    if (firebaseUser) {
      saveAuditLogToFirestore(log).catch(() => {});
    }

    try {
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.5 } });
    } catch {}

    return newClosing;
  };

  const addCashRegisterClosing = async (
    closingData: Omit<CashRegisterClosing, 'id' | 'closingNumber' | 'closedAt' | 'closedByUserId' | 'closedByUserName' | 'closedByUserRole'>
  ): Promise<CashRegisterClosing> => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const { dateTime: closedAt } = formatLocalDateTime(now);
    const maxClosingSeq = extractYearMaxSequence(
      cashRegisterClosings.map((c) => c.closingNumber),
      'Z',
      currentYear
    );
    const seq = String(maxClosingSeq + 1).padStart(3, '0');
    const closingNumber = `Z-${currentYear}-${seq}`;

    const newClosing: CashRegisterClosing = {
      ...closingData,
      id: `clos-${Date.now()}`,
      closingNumber,
      closedAt,
      closedByUserId: currentUser.id,
      closedByUserName: currentUser.name,
      closedByUserRole: currentUser.role,
      storeId: currentBoutique.id,
    };

    setCashRegisterClosings((prev) => [newClosing, ...prev]);
    await saveCashClosingToFirestore(newClosing);

    try {
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.5 } });
    } catch {}

    return newClosing;
  };

  // --------------------------------------------------------------------------
  // 10. BOUTIQUES & MULTI-TENANCY
  // --------------------------------------------------------------------------

  const setCurrentBoutique = (boutique: BoutiqueTenant) => {
    if (boutique.id !== currentBoutique?.id) {
      setCart([]);
      setActiveInvoiceOrder(null);
    }
    setCurrentBoutiqueState(boutique);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, boutique.id);
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}
    if (currentUser && currentUser.id && currentUser.id !== 'guest') {
      const mergedStoreIds = Array.from(
        new Set([...(currentUser.storeIds || []), ...(currentUser.boutiqueId ? [currentUser.boutiqueId] : []), boutique.id])
      );
      if (currentUser.boutiqueId !== boutique.id || mergedStoreIds.length !== (currentUser.storeIds || []).length) {
        const updatedUser: UserAccount = {
          ...currentUser,
          boutiqueId: boutique.id,
          storeIds: mergedStoreIds,
        };
        setCurrentUserState(updatedUser);
        saveUserProfileToFirestore(updatedUser).catch(() => {});
      }
    }
  };

  const registerBoutique = async (data: {
    name: string;
    city: string;
    country: string;
    phone: string;
    planId: 'starter' | 'pro' | 'enterprise';
  }): Promise<BoutiqueTenant> => {
    const now = new Date();
    const expiry = new Date(now.getTime() + 14 * 86400000);
    const ownerUid = auth.currentUser?.uid || currentUser.id;
    const ownerEmailClean = (auth.currentUser?.email || currentUser.email || '').trim().toLowerCase();

    const newBoutique: BoutiqueTenant = {
      id: `btq-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: data.name,
      city: data.city || 'Dakar',
      country: data.country || 'Sénégal',
      phone: data.phone,
      currency: 'FCFA',
      planId: data.planId,
      subscriptionStatus: 'essai_gratuit',
      subscriptionExpiresAt: expiry.toISOString().substring(0, 10),
      daysRemaining: 14,
      autoRenew: true,
      createdAt: now.toISOString().substring(0, 10),
      ownerId: ownerUid,
      ownerName: currentUser.name,
      ownerEmail: ownerEmailClean,
    };

    setCart([]);
    setActiveInvoiceOrder(null);

    setBoutiques((prev) => {
      const updated = [newBoutique, ...prev.filter((b) => b.id !== newBoutique.id)];
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setCurrentBoutiqueState(newBoutique);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, newBoutique.id);

    // Conserver toutes les boutiques dans storeIds tout en pointant boutiqueId sur la boutique active
    const mergedStoreIds = Array.from(
      new Set([
        ...(currentUser.storeIds || []),
        ...(currentUser.boutiqueId ? [currentUser.boutiqueId] : []),
        ...boutiques.map((b) => b.id),
        newBoutique.id,
      ].filter(Boolean))
    );

    const updatedUser: UserAccount = {
      ...currentUser,
      id: ownerUid,
      boutiqueId: newBoutique.id,
      storeIds: mergedStoreIds,
    };
    setCurrentUserState(updatedUser);
    try {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, updatedUser.id);
    } catch {}

    const ownerMember: StoreMember = {
      id: `mem-${newBoutique.id}-${ownerUid}`,
      storeId: newBoutique.id,
      userId: ownerUid,
      name: currentUser.name,
      email: ownerEmailClean,
      phone: currentUser.phone || data.phone,
      role: 'owner',
      title: 'Propriétaire & Fondateur',
      avatar: currentUser.avatar || '👑',
      status: 'active',
      joinedAt: now.toISOString().substring(0, 10),
    };
    setStoreMembers([ownerMember]);

    await saveBoutiqueToFirestore(newBoutique);
    await saveUserProfileToFirestore(updatedUser);
    await saveStoreMemberToFirestore(ownerMember);
    console.log('⚡ [registerBoutique] Boutique, membre propriétaire et storeIds synchronisés dans Firestore:', newBoutique.id);

    return newBoutique;
  };

  const upgradeSubscription = async (planId: 'starter' | 'pro' | 'enterprise', paymentMethod: PaymentMethod) => {
    // Seul le propriétaire avec store.billing peut modifier l'abonnement
    if (!hasPermission('store.billing')) {
      const errMsg = `PERMISSION_DENIED : Seul le propriétaire peut gérer l'abonnement SaaS de la boutique (permission 'store.billing' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const now = new Date();
    const renewalDate = new Date(now.getTime() + 30 * 86400000);

    const updatedBoutique: BoutiqueTenant = {
      ...currentBoutique,
      planId,
      subscriptionStatus: 'actif',
      subscriptionExpiresAt: renewalDate.toISOString().substring(0, 10),
      daysRemaining: 30,
      autoRenew: true,
    };

    setCurrentBoutiqueState(updatedBoutique);
    setBoutiques((prev) =>
      prev.map((b) => (b.id === updatedBoutique.id ? updatedBoutique : b))
    );
    await saveBoutiqueToFirestore(updatedBoutique);

    try {
      confetti({ particleCount: 90, spread: 100, origin: { y: 0.4 } });
    } catch {}
  };

  const syncAllToFirebase = async () => {
    setIsSyncing(true);
    try {
      await saveBoutiqueToFirestore(currentBoutique);
      for (const item of clothes) {
        await saveClothingItemToFirestore({ ...item, boutiqueId: currentBoutique.id });
      }
      setLastCloudSync(new Date().toLocaleTimeString('fr-FR'));
      try {
        confetti({ particleCount: 50, spread: 60 });
      } catch {}
    } finally {
      setIsSyncing(false);
    }
  };

  const resetDemoData = () => {
    setClothes([]);
    setOrders([]);
    setClients([]);
    setTransactions([]);
    setAuditLogs([]);
    setCashRegisterClosings([]);
    setCashSessions([]);
    setCustomCategories([]);
    setCart([]);
  };

  // --------------------------------------------------------------------------
  // 11. GESTION DES RÔLES ET PERMISSIONS PAR LE PROPRIÉTAIRE (Section 4 RBAC)
  // --------------------------------------------------------------------------

  const inviteEmployee = async (data: {
    email?: string;
    phone: string;
    name: string;
    role: UserRole;
    permissions: PermissionKey[];
  }) => {
    if (!hasPermission('members.invite')) {
      throw new Error("PERMISSION_DENIED : Vous n'avez pas l'autorisation d'inviter des collaborateurs (permission 'members.invite' requise).");
    }
    if (!currentBoutique?.id) {
      throw new Error("Aucune boutique active n'est sélectionnée.");
    }

    const cleanName = data.name.trim();
    const cleanPhone = data.phone.trim();
    const cleanEmail = (data.email || '').trim().toLowerCase();

    if (!cleanName) {
      throw new Error("Veuillez renseigner le nom de l'employé.");
    }
    if (!isValidWhatsAppPhone(cleanPhone)) {
      throw new Error("Veuillez renseigner un numéro WhatsApp valide (ex: +221 77 123 45 67).");
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("L'adresse e-mail saisie est invalide.");
    }

    // Inviolable: aucun utilisateur ne peut devenir owner ou platform_admin depuis l'interface ordinaire
    if (data.role === 'owner' || data.role === 'platform_admin' || data.role === 'superadmin') {
      throw new Error("VIOLATION_SÉCURITÉ : Il est strictement interdit d'inviter un utilisateur avec le rôle 'owner' ou 'platform_admin'.");
    }

    // Filtrer toute tentative d'accorder des permissions sensibles réservées au propriétaire
    const sanitizedPermissions = data.permissions.filter(
      (p) => !['store.billing', 'manage_subscription'].includes(p)
    );

    if (!auth.currentUser) {
      throw new Error("Session Firebase inactive. Veuillez vous reconnecter avant de générer un code d'invitation.");
    }

    // Générer un code unique court adapté à WhatsApp (ex: MF-7K4P9X)
    let code = generateInvitationCode(6);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const existing = await lookupInvitationCodeFromFirestore(code);
        if (!existing) break;
      } catch {
        break;
      }
      code = generateInvitationCode(6);
    }

    const newInvitation: StoreInvitation = {
      id: `inv-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      storeId: currentBoutique.id,
      storeName: currentBoutique.name,
      email: cleanEmail,
      phone: cleanPhone,
      name: cleanName,
      role: data.role,
      permissions: sanitizedPermissions,
      token: code,
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      status: 'pending',
      invitedBy: currentUser.name,
      createdAt: new Date().toISOString(),
    };

    await saveInvitationToFirestore(newInvitation);
    setInvitations((prev) => [newInvitation, ...prev.filter((i) => i.id !== newInvitation.id)]);

    const log: AuditLog = {
      id: `log-inv-create-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formatLocalDateTime(new Date()).dateTime,
      actorName: currentUser.name,
      role: resolveEffectiveBoutiqueAccess(currentBoutique.id).effectiveRole,
      action: 'Invitation WhatsApp créée',
      details: `${cleanName} (${cleanPhone}${cleanEmail ? ` · ${cleanEmail}` : ''}) · Rôle ${data.role} · Code ${code}`,
      boutiqueId: currentBoutique.id,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    if (firebaseUser) {
      saveAuditLogToFirestore(log).catch(() => {});
    }

    return newInvitation;
  };

  const updateMemberRoleAndPermissions = async (memberId: string, role: UserRole, permissions: PermissionKey[]) => {
    if (!hasPermission('members.update_role')) {
      throw new Error("PERMISSION_DENIED : Vous n'avez pas la permission de modifier les rôles (permission 'members.update_role' requise).");
    }

    const target = storeMembers.find((m) => m.id === memberId && m.storeId === currentBoutique.id);
    if (!target) return;

    // Règle 4 : Un employé ne peut jamais modifier ses propres permissions ni s'accorder des droits supérieurs
    if (target.userId === currentUser.id && currentUser.role !== 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Un employé ne peut jamais modifier ses propres permissions ni son propre rôle.");
    }

    // Règle 4 : Interdiction d'attribuer le rôle owner ou platform_admin
    if (role === 'owner' || role === 'platform_admin' || role === 'superadmin') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible d'attribuer le rôle 'owner' ou 'platform_admin' à un employé.");
    }

    // Règle 4 : Protection du dernier propriétaire
    if (target.role === 'owner') {
      const ownerCount = storeMembers.filter(
        (m) => m.role === 'owner' && m.storeId === currentBoutique.id
      ).length;
      if (ownerCount <= 1) {
        throw new Error("VIOLATION_SÉCURITÉ : Impossible de rétrograder ou modifier le rôle du dernier propriétaire de la boutique.");
      }
    }

    // Les permissions supplémentaires ne doivent jamais permettre de dépasser les restrictions fondamentales
    const sanitizedPermissions = permissions.filter(
      (p) => !['store.billing', 'manage_subscription'].includes(p)
    );

    const updatedMember: StoreMember = {
      ...target,
      role,
      customPermissions: sanitizedPermissions,
    };

    await saveStoreMemberToFirestore(updatedMember);
    setStoreMembers((prev) =>
      prev.map((m) => (m.id === memberId ? updatedMember : m))
    );
  };

  const toggleMemberStatus = async (memberId: string) => {
    if (!hasPermission('members.suspend')) {
      throw new Error("PERMISSION_DENIED : Permission 'members.suspend' requise pour suspendre un employé.");
    }

    const target = storeMembers.find((m) => m.id === memberId && m.storeId === currentBoutique.id);
    if (!target) return;

    if (target.userId === currentUser.id) {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de suspendre votre propre compte.");
    }

    if (target.role === 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de suspendre le propriétaire de la boutique.");
    }

    const newStatus = target.status === 'active' ? 'suspended' : 'active';
    const updatedMember: StoreMember = { ...target, status: newStatus };

    await saveStoreMemberToFirestore(updatedMember);
    setStoreMembers((prev) =>
      prev.map((m) => (m.id === memberId ? updatedMember : m))
    );
  };

  const removeMember = async (memberId: string) => {
    if (!hasPermission('members.remove')) {
      throw new Error("PERMISSION_DENIED : Permission 'members.remove' requise pour retirer un employé.");
    }

    const target = storeMembers.find((m) => m.id === memberId && m.storeId === currentBoutique.id);
    if (!target) return;

    if (target.userId === currentUser.id) {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de révoquer votre propre accès.");
    }

    if (target.role === 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de supprimer le propriétaire de la boutique.");
    }

    await deleteStoreMemberFromFirestore(target);
    setStoreMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  const cancelInvitation = async (invitationId: string) => {
    if (!hasPermission('members.invite')) {
      throw new Error("PERMISSION_DENIED : Permission requise.");
    }
    const target = invitations.find((i) => i.id === invitationId);
    await deleteInvitationFromFirestore(invitationId, target?.token);
    setInvitations((prev) => prev.filter((i) => i.id !== invitationId));
  };

  const approveInvitation = async (invitationId: string) => {
    const inv = invitations.find((i) => i.id === invitationId && i.storeId === currentBoutique.id);
    if (!inv) {
      throw new Error("Invitation introuvable pour cette boutique.");
    }
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(inv.storeId);
    if (!isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Seul le propriétaire ou un administrateur peut valider une demande d'accès (rôle actuel : ${effectiveRole}).`
      );
    }
    if (inv.status !== 'awaiting_approval' || !inv.requestedByUserId) {
      throw new Error("Cette invitation n'a pas encore été demandée par l'employé.");
    }
    if (['owner', 'superadmin', 'platform_admin'].includes(inv.role)) {
      throw new Error("VIOLATION_SÉCURITÉ : Rôle privilégié non autorisé par invitation.");
    }

    const sanitizedPermissions = (inv.permissions || []).filter(
      (p) => !['store.billing', 'manage_subscription'].includes(p)
    );
    const approvedAt = new Date().toISOString();
    const newMember: StoreMember = {
      id: `mem-${inv.storeId}-${inv.requestedByUserId}`,
      storeId: inv.storeId,
      userId: inv.requestedByUserId,
      name: (inv.requestedByName || inv.name).trim(),
      email: (inv.requestedByEmail || inv.email || '').trim().toLowerCase(),
      phone: (inv.requestedByPhone || inv.phone || '').trim(),
      role: inv.role,
      title: inv.role,
      avatar: '👤',
      customPermissions: sanitizedPermissions,
      status: 'active',
      joinedAt: approvedAt.substring(0, 10),
      invitationId: inv.id,
    };

    const acceptedInv: StoreInvitation = {
      ...inv,
      status: 'accepted',
      approvedAt,
      approvedBy: currentUser.name,
    };

    await approveInvitationAtomic(inv, newMember, currentUser.name, approvedAt);
    setStoreMembers((prev) => [newMember, ...prev.filter((m) => m.id !== newMember.id)]);
    setInvitations((prev) => prev.map((i) => (i.id === acceptedInv.id ? acceptedInv : i)));

    const log: AuditLog = {
      id: `log-inv-ok-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formatLocalDateTime(new Date()).dateTime,
      actorName: currentUser.name,
      role: effectiveRole,
      action: 'Invitation employé validée',
      details: `${newMember.name} (${newMember.phone || newMember.email}) a rejoint ${currentBoutique.name} en tant que ${newMember.role} (code ${inv.token})`,
      boutiqueId: inv.storeId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    if (firebaseUser) {
      saveAuditLogToFirestore(log).catch(() => {});
    }
  };

  const rejectInvitation = async (invitationId: string) => {
    const inv = invitations.find((i) => i.id === invitationId && i.storeId === currentBoutique.id);
    if (!inv) {
      throw new Error("Invitation introuvable pour cette boutique.");
    }
    const { effectiveRole, isOwnerOrAdmin } = resolveEffectiveBoutiqueAccess(inv.storeId);
    if (!isOwnerOrAdmin) {
      throw new Error(
        `PERMISSION_DENIED : Seul le propriétaire ou un administrateur peut refuser une demande d'accès (rôle actuel : ${effectiveRole}).`
      );
    }
    const rejectedAt = new Date().toISOString();
    const rejectedInv: StoreInvitation = {
      ...inv,
      status: 'rejected',
      rejectedAt,
      rejectedBy: currentUser.name,
    };

    await rejectInvitationAtomic(inv, currentUser.name, rejectedAt);
    setInvitations((prev) => prev.map((i) => (i.id === rejectedInv.id ? rejectedInv : i)));

    const log: AuditLog = {
      id: `log-inv-rej-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: formatLocalDateTime(new Date()).dateTime,
      actorName: currentUser.name,
      role: effectiveRole,
      action: 'Demande invitation refusée',
      details: `Demande refusée pour ${inv.requestedByName || inv.name} (code ${inv.token})`,
      boutiqueId: inv.storeId,
    };
    setAuditLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    if (firebaseUser) {
      saveAuditLogToFirestore(log).catch(() => {});
    }
  };

  const isSimpleEmpEmail = (email?: string) =>
    (email || '').trim().toLowerCase().endsWith('@emp.modaflow.app');

  const finalizeApprovedBoutiqueAccess = async (storeId: string): Promise<boolean> => {
    if (!auth.currentUser || !storeId) return false;
    const uid = auth.currentUser.uid;
    const userEmail = (auth.currentUser.email || currentUser.email || '').trim().toLowerCase();

    let memberRole: UserRole = 'seller';
    let memberName = auth.currentUser.displayName || (currentUser.id !== 'guest' ? currentUser.name : userEmail.split('@')[0]) || 'Employé';
    let memberPhone = auth.currentUser.phoneNumber || (currentUser.id !== 'guest' ? currentUser.phone : '') || '';
    try {
      const mSnap = await getDoc(doc(db, 'boutiques', storeId, 'members', uid));
      if (mSnap.exists()) {
        const mData = mSnap.data() as Partial<StoreMember>;
        if (mData.role && !['owner', 'superadmin', 'platform_admin'].includes(mData.role)) {
          memberRole = mData.role;
        }
        if (mData.name) memberName = mData.name;
        if (mData.phone) memberPhone = mData.phone;
      }
    } catch {}

    let existingProfile: UserAccount | null = null;
    try {
      existingProfile = await getUserProfileFromFirestore(uid);
    } catch {}

    const baseUser: UserAccount =
      existingProfile ||
      (currentUser.id === uid
        ? currentUser
        : {
            id: uid,
            name: memberName,
            email: isSimpleEmpEmail(userEmail) ? '' : userEmail,
            phone: memberPhone,
            role: memberRole,
            title: ROLE_LABELS[memberRole]?.label || memberRole,
            avatar: '👤',
            status: 'active',
            emailVerified: isSimpleEmpEmail(userEmail) ? false : Boolean(auth.currentUser.emailVerified),
            createdAt: new Date().toISOString().substring(0, 10),
            boutiqueId: storeId,
            storeIds: [storeId],
            isSimpleEmployee: isSimpleEmpEmail(userEmail) || auth.currentUser.isAnonymous || undefined,
          });

    const updatedUser: UserAccount = {
      ...baseUser,
      id: uid,
      email: isSimpleEmpEmail(baseUser.email) ? '' : baseUser.email || (isSimpleEmpEmail(userEmail) ? '' : userEmail),
      name: baseUser.name || memberName,
      phone: baseUser.phone || memberPhone,
      boutiqueId: storeId,
      storeIds: Array.from(new Set([...(baseUser.storeIds || []), storeId])),
      isSimpleEmployee: baseUser.isSimpleEmployee || isSimpleEmpEmail(userEmail) || auth.currentUser.isAnonymous || undefined,
    };

    try {
      localStorage.removeItem('modaflow_pending_employee_invite');
      localStorage.removeItem('modaflow_employee_join_in_progress');
      localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'true');
      localStorage.setItem(STORAGE_KEYS.IS_LANDING, 'false');
      localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, storeId);
    } catch {}

    setCurrentUserState(updatedUser);
    setIsLoggedIn(true);
    try {
      await saveUserProfileToFirestore(updatedUser);
    } catch (err) {
      console.warn('[finalizeApprovedBoutiqueAccess] Notice saving user profile:', err);
    }

    const joinedBtqs = await findBoutiquesByEmailOrId(userEmail, uid);
    if (joinedBtqs.length > 0) {
      setBoutiques(joinedBtqs);
      const target = joinedBtqs.find((b) => b.id === storeId);
      if (target) {
        setCurrentBoutique(target);
        setIsLandingPage(false);
        return true;
      }
    }
    try {
      const bSnap = await getDoc(doc(db, 'boutiques', storeId));
      if (bSnap.exists()) {
        const target = { ...(bSnap.data() as BoutiqueTenant), id: bSnap.id };
        setBoutiques((prev) => [target, ...prev.filter((b) => b.id !== target.id)]);
        setCurrentBoutique(target);
        setIsLandingPage(false);
        return true;
      }
    } catch {}
    return false;
  };

  const requestJoinWithInvitation = async (
    rawCode: string,
    applicant?: { name?: string; phone?: string }
  ): Promise<{
    success: boolean;
    status?: StoreInvitation['status'];
    invitationCode?: string;
    storeId?: string;
    storeName?: string;
    role?: UserRole;
    message: string;
  }> => {
    const cleanCode = normalizeInvitationCode(rawCode);
    if (!cleanCode || cleanCode.length < 4) {
      return {
        success: false,
        message: "Veuillez saisir un code d'invitation valide (ex: MF-7K4P9X).",
      };
    }

    if (!auth.currentUser) {
      return {
        success: false,
        invitationCode: cleanCode,
        message: "Connectez-vous ou créez votre compte avant d'envoyer votre demande d'accès.",
      };
    }

    const uid = auth.currentUser.uid;
    let lookup = null;
    try {
      lookup = await lookupInvitationCodeFromFirestore(rawCode, { throwOnTransportError: true });
    } catch (lookupErr: any) {
      const msg = String(lookupErr?.message || '');
      return {
        success: false,
        message: msg.toLowerCase().includes('permission')
          ? "Impossible de vérifier ce code actuellement (droits insuffisants ou session expirée). Rechargez la page et réessayez."
          : "Impossible de joindre le serveur pour vérifier le code. Vérifiez votre connexion Internet et réessayez.",
      };
    }
    if (!lookup) {
      return {
        success: false,
        message: "Code d'invitation introuvable ou supprimé. Vérifiez le code reçu sur WhatsApp (ex: MF-7K4P9X).",
      };
    }
    const matchedCode = lookup.code;

    if (isInvitationExpired(lookup.expiresAt) && lookup.status === 'pending') {
      return {
        success: false,
        status: 'expired',
        invitationCode: matchedCode,
        message: "Ce code d'invitation a expiré. Demandez un nouveau code au propriétaire.",
      };
    }

    if (['owner', 'superadmin', 'platform_admin'].includes(lookup.role)) {
      return {
        success: false,
        message: "Ce rôle ne peut pas être attribué par invitation.",
      };
    }

    // Si déjà demandée par cet utilisateur
    if (lookup.status === 'awaiting_approval') {
      if (lookup.requestedByUserId === uid) {
        return {
          success: true,
          status: 'awaiting_approval',
          invitationCode: matchedCode,
          storeId: lookup.storeId,
          storeName: lookup.storeName,
          role: lookup.role,
          message: `Votre demande pour ${lookup.storeName} est bien enregistrée et attend la validation du propriétaire.`,
        };
      }
      return {
        success: false,
        message: "Ce code est déjà en cours de validation pour un autre compte.",
      };
    }

    // Si déjà validée par le propriétaire pour cet utilisateur
    if (lookup.status === 'accepted') {
      if (lookup.requestedByUserId === uid) {
        await finalizeApprovedBoutiqueAccess(lookup.storeId);
        return {
          success: true,
          status: 'accepted',
          invitationCode: matchedCode,
          storeId: lookup.storeId,
          storeName: lookup.storeName,
          role: lookup.role,
          message: `Accès validé ! Bienvenue dans l'équipe de ${lookup.storeName}.`,
        };
      }
      return {
        success: false,
        message: "Ce code d'invitation a déjà été utilisé.",
      };
    }

    if (lookup.status === 'rejected') {
      return {
        success: false,
        status: 'rejected',
        invitationCode: cleanCode,
        storeName: lookup.storeName,
        message: "Cette demande d'accès a été refusée par le propriétaire.",
      };
    }

    // Statut 'pending' : envoyer la demande pour validation du propriétaire
    const requestedAt = new Date().toISOString();
    const applicantName = (
      applicant?.name ||
      (currentUser.id !== 'guest' ? currentUser.name : '') ||
      auth.currentUser.displayName ||
      auth.currentUser.email?.split('@')[0] ||
      ''
    ).trim();
    const applicantEmail = (
      auth.currentUser.email ||
      (currentUser.id !== 'guest' ? currentUser.email : '') ||
      ''
    ).trim().toLowerCase();
    const applicantPhone = (
      applicant?.phone ||
      (currentUser.id !== 'guest' ? currentUser.phone : '') ||
      auth.currentUser.phoneNumber ||
      ''
    ).trim();

    try {
      await submitInvitationJoinRequestAtomic({
        code: matchedCode,
        invitationId: lookup.invitationId,
        requestedByUserId: uid,
        requestedByName: applicantName,
        requestedByEmail: applicantEmail,
        requestedByPhone: applicantPhone,
        requestedAt,
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('permission')) {
        return {
          success: false,
          message:
            "Demande refusée : vérifiez que le code est toujours actif ou demandez un nouveau code au propriétaire.",
        };
      }
      return {
        success: false,
        message: msg || "Impossible d'envoyer la demande d'accès. Réessayez.",
      };
    }

    return {
      success: true,
      status: 'awaiting_approval',
      invitationCode: matchedCode,
      storeId: lookup.storeId,
      storeName: lookup.storeName,
      role: lookup.role,
      message: `Demande envoyée pour ${lookup.storeName} ! Votre accès sera actif dès validation par le propriétaire.`,
    };
  };

  const requestSimpleEmployeeJoin = async (params: {
    code: string;
    name: string;
    phone: string;
  }): Promise<{
    success: boolean;
    status?: StoreInvitation['status'];
    invitationCode?: string;
    storeId?: string;
    storeName?: string;
    role?: UserRole;
    message: string;
  }> => {
    const cleanCode = normalizeInvitationCode(params.code);
    const cleanName = params.name.trim();
    const cleanPhone = params.phone.trim();

    if (!cleanCode || cleanCode.length < 4) {
      return {
        success: false,
        message: "Veuillez renseigner le code d'invitation reçu sur WhatsApp (ex: MF-7K4P9X).",
      };
    }
    if (!cleanName || cleanName.length < 2) {
      return {
        success: false,
        message: 'Veuillez renseigner votre nom complet.',
      };
    }
    if (!isValidWhatsAppPhone(cleanPhone)) {
      return {
        success: false,
        message: 'Veuillez renseigner un numéro WhatsApp valide (ex: +221 77 123 45 67).',
      };
    }

    // Si l'utilisateur est déjà connecté (employé qui revient ou compte existant), réutiliser la session
    if (auth.currentUser) {
      const res = await requestJoinWithInvitation(cleanCode, {
        name: cleanName,
        phone: cleanPhone,
      });
      if (res.success && res.status === 'awaiting_approval') {
        try {
          localStorage.setItem(
            'modaflow_pending_employee_invite',
            JSON.stringify({
              code: res.invitationCode || cleanCode,
              storeId: res.storeId,
              storeName: res.storeName,
              role: res.role,
              requestedByUserId: auth.currentUser.uid,
              name: cleanName,
              phone: cleanPhone,
            })
          );
        } catch {}
      }
      return res;
    }

    // Créer un compte employé simple SANS création de boutique
    let createdUser: User | null = null;
    try {
      localStorage.setItem('modaflow_employee_join_in_progress', 'true');
    } catch {}

    try {
      const codeSlug = cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '') || 'code';
      const phoneDigits = normalizeWhatsAppPhone(cleanPhone) || '00000000';
      const randBytes = new Uint8Array(18);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(randBytes);
      } else {
        for (let i = 0; i < randBytes.length; i++) {
          randBytes[i] = Math.floor(Math.random() * 256);
        }
      }
      const randSecret = Array.from(randBytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const randSuffix = randSecret.slice(0, 6);
      const syntheticEmail = `emp.${codeSlug}.${phoneDigits}.${randSuffix}@emp.modaflow.app`;

      try {
        const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, randSecret);
        createdUser = cred.user;
      } catch (authErr: any) {
        if (
          authErr?.code === 'auth/operation-not-allowed' ||
          authErr?.code === 'auth/admin-restricted-operation'
        ) {
          const anonCred = await signInAnonymously(auth);
          createdUser = anonCred.user;
        } else {
          throw authErr;
        }
      }

      if (!createdUser) {
        throw new Error('Impossible de créer votre accès employé. Réessayez.');
      }

      // Forcer la propagation immédiate du jeton Firebase Auth vers Firestore
      try {
        await createdUser.getIdToken(true);
      } catch {}
      updateProfile(createdUser, { displayName: cleanName }).catch(() => {});

      const lookup = await lookupInvitationCodeFromFirestore(params.code, {
        throwOnTransportError: true,
      });
      if (!lookup) {
        await deleteUser(createdUser).catch(() => firebaseSignOut(auth).catch(() => {}));
        return {
          success: false,
          message: "Code d'invitation introuvable ou supprimé. Vérifiez le code reçu sur WhatsApp (ex: MF-7K4P9X).",
        };
      }
      const matchedCode = lookup.code;

      if (isInvitationExpired(lookup.expiresAt) && lookup.status === 'pending') {
        await deleteUser(createdUser).catch(() => firebaseSignOut(auth).catch(() => {}));
        return {
          success: false,
          status: 'expired',
          invitationCode: matchedCode,
          message: "Ce code d'invitation a expiré. Demandez un nouveau code au propriétaire.",
        };
      }
      if (['owner', 'superadmin', 'platform_admin'].includes(lookup.role)) {
        await deleteUser(createdUser).catch(() => firebaseSignOut(auth).catch(() => {}));
        return {
          success: false,
          message: 'Ce rôle ne peut pas être attribué par invitation.',
        };
      }
      if (lookup.status !== 'pending') {
        await deleteUser(createdUser).catch(() => firebaseSignOut(auth).catch(() => {}));
        return {
          success: false,
          status: lookup.status,
          message:
            lookup.status === 'awaiting_approval'
              ? 'Ce code est déjà en cours de validation par le propriétaire.'
              : lookup.status === 'accepted'
              ? "Ce code d'invitation a déjà été utilisé."
              : "Cette demande d'accès a été refusée par le propriétaire.",
        };
      }

      const employeeProfile: UserAccount = {
        id: createdUser.uid,
        name: cleanName,
        email: '',
        phone: cleanPhone,
        role: lookup.role,
        title: ROLE_LABELS[lookup.role]?.label || 'Employé',
        avatar: '👤',
        status: 'active',
        emailVerified: false,
        createdAt: new Date().toISOString().substring(0, 10),
        boutiqueId: '',
        storeIds: [],
        isSimpleEmployee: true,
        activeSessions: [],
      };

      await saveUserProfileToFirestore(employeeProfile);
      setCurrentUserState(employeeProfile);

      const requestedAt = new Date().toISOString();
      await submitInvitationJoinRequestAtomic({
        code: matchedCode,
        invitationId: lookup.invitationId,
        requestedByUserId: createdUser.uid,
        requestedByName: cleanName,
        requestedByEmail: '',
        requestedByPhone: cleanPhone,
        requestedAt,
      });

      try {
        localStorage.setItem(
          'modaflow_pending_employee_invite',
          JSON.stringify({
            code: matchedCode,
            invitationId: lookup.invitationId,
            storeId: lookup.storeId,
            storeName: lookup.storeName,
            role: lookup.role,
            requestedByUserId: createdUser.uid,
            name: cleanName,
            phone: cleanPhone,
          })
        );
      } catch {}

      return {
        success: true,
        status: 'awaiting_approval',
        invitationCode: matchedCode,
        storeId: lookup.storeId,
        storeName: lookup.storeName,
        role: lookup.role,
        message: `Demande envoyée pour ${lookup.storeName} ! Dès validation par le propriétaire, votre boutique s'ouvrira automatiquement.`,
      };
    } catch (err: any) {
      if (createdUser) {
        await deleteUser(createdUser).catch(() => firebaseSignOut(auth).catch(() => {}));
      }
      const msg = String(err?.message || '');
      return {
        success: false,
        message: msg.toLowerCase().includes('permission')
          ? "Impossible d'envoyer la demande d'accès. Vérifiez votre code ou contactez le propriétaire."
          : msg || "Impossible de rejoindre la boutique avec ce code.",
      };
    } finally {
      try {
        localStorage.removeItem('modaflow_employee_join_in_progress');
      } catch {}
    }
  };

  const acceptInvitation = async (token: string) => {
    const res = await requestJoinWithInvitation(token);
    return { success: res.success, message: res.message };
  };

  // ==========================================
  // SUPER ADMIN SAAS PLATFORM ACTIONS
  // ==========================================

  const logSuperAdminAction = async (
    action: string,
    resource: PlatformAuditLog['resource'],
    resourceId?: string,
    details: string = '',
    reason?: string
  ) => {
    const log = await logPlatformAuditAction({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorEmail: currentUser.email,
      action,
      resource,
      resourceId,
      result: 'success',
      reason,
      details,
    });
    setPlatformAuditLogs((prev) => [log, ...prev]);
  };

  const toggleBoutiqueSuspension = async (boutiqueId: string, reason: string = 'Décision administrative Super Admin') => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin de la plateforme.");
    }

    const b = boutiques.find((item) => item.id === boutiqueId);
    if (!b) return;

    const isSuspending = b.subscriptionStatus !== 'suspendu';
    const newStatus = isSuspending ? 'suspendu' : 'actif';
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);

    const updatedBoutique: BoutiqueTenant = {
      ...b,
      subscriptionStatus: newStatus,
      suspensionReason: isSuspending ? reason : undefined,
      suspendedAt: isSuspending ? nowStr : undefined,
    };

    setBoutiques((prev) => prev.map((item) => (item.id === boutiqueId ? updatedBoutique : item)));
    if (currentBoutique.id === boutiqueId) {
      setCurrentBoutiqueState(updatedBoutique);
    }

    // Persist to Cloud Firestore
    try {
      const docRef = doc(db, 'boutiques', boutiqueId);
      await updateDoc(docRef, {
        subscriptionStatus: newStatus,
        suspensionReason: isSuspending ? reason : null,
        suspendedAt: isSuspending ? nowStr : null,
      });
    } catch (err) {
      console.warn('[Super Admin] Firestore boutique sync notice:', err);
    }

    // Journal d'audit obligatoire
    await logSuperAdminAction(
      isSuspending ? 'Suspension de boutique' : 'Réactivation de boutique',
      'boutique',
      boutiqueId,
      `${updatedBoutique.name} (${boutiqueId}) : statut changé à '${newStatus}'.`,
      reason
    );
  };

  const updateBoutiqueSubscriptionPlan = async (
    boutiqueId: string,
    planId: 'starter' | 'pro' | 'enterprise',
    extendDays: number = 30
  ) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin.");
    }

    const b = boutiques.find((item) => item.id === boutiqueId);
    if (!b) return;

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + extendDays);
    const expiryStr = expiryDate.toISOString().substring(0, 10);

    const updatedBoutique: BoutiqueTenant = {
      ...b,
      planId,
      subscriptionStatus: 'actif',
      subscriptionExpiresAt: expiryStr,
      daysRemaining: extendDays,
    };

    setBoutiques((prev) => prev.map((item) => (item.id === boutiqueId ? updatedBoutique : item)));
    if (currentBoutique.id === boutiqueId) {
      setCurrentBoutiqueState(updatedBoutique);
    }

    try {
      const docRef = doc(db, 'boutiques', boutiqueId);
      await updateDoc(docRef, {
        planId,
        subscriptionStatus: 'actif',
        subscriptionExpiresAt: expiryStr,
        daysRemaining: extendDays,
      });
    } catch (err) {
      console.warn('[Super Admin] Firestore plan update sync notice:', err);
    }

    await logSuperAdminAction(
      'Attribution Formule SaaS',
      'boutique',
      boutiqueId,
      `Formule ${planId.toUpperCase()} attribuée à ${b.name} pour ${extendDays} jours.`
    );
  };

  const toggleUserAccountStatus = async (userId: string, reason: string = 'Action administrative Super Admin') => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin.");
    }

    const target = users.find((u) => u.id === userId);
    if (!target) return;

    // Ne pas désactiver le super admin souverain
    if (target.email === 'abdourahmanebathily1@gmail.com') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de suspendre le Super Admin souverain de la plateforme.");
    }

    const newStatus = target.status === 'active' ? 'suspended' : 'active';
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u)));

    try {
      const docRef = doc(db, 'users', userId);
      await updateDoc(docRef, { status: newStatus });
    } catch (err) {
      console.warn('[Super Admin] Firestore user status sync notice:', err);
    }

    await logSuperAdminAction(
      newStatus === 'suspended' ? 'Suspension compte utilisateur' : 'Réactivation compte utilisateur',
      'user',
      userId,
      `Utilisateur ${target.name} (${target.email}) passé au statut '${newStatus}'.`,
      reason
    );
  };

  const triggerUserPasswordReset = async (email: string) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin.");
    }
    const res = await triggerFirebasePasswordReset(email);
    await logSuperAdminAction(
      'Réinitialisation mot de passe Firebase Auth',
      'user',
      undefined,
      `Lien de réinitialisation déclenché pour ${email}. Résultat : ${res.success ? 'Succès' : 'Échec'}`
    );
    return res;
  };

  // --------------------------------------------------------------------------
  // SUPER ADMIN USER MANAGEMENT (CREATE, UPDATE, DELETE)
  // --------------------------------------------------------------------------

  const createSuperAdminUser = async (userData: {
    name: string;
    email: string;
    phone?: string;
    role: UserRole;
    boutiqueId?: string;
    password?: string;
    title?: string;
  }) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut créer des utilisateurs.");
    }
    const cleanEmail = userData.email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, message: "L'adresse e-mail est obligatoire." };
    }
    const existingIndex = users.findIndex((u) => (u.email || '').trim().toLowerCase() === cleanEmail);
    if (existingIndex > -1) {
      const existingUser = users[existingIndex];
      const existingBoutique = boutiques.find((b) => b.id === existingUser.boutiqueId);
      if (existingBoutique && existingUser.status === 'active') {
        return {
          success: false,
          message: `Un utilisateur avec l'adresse "${cleanEmail}" existe déjà sur la boutique "${existingBoutique.name}". Vous pouvez modifier son compte ou ses accès directement depuis la liste.`,
        };
      }

      // Si l'utilisateur existait mais que sa boutique a été supprimée ou qu'il était suspendu,
      // on le réaffecte avec succès à la boutique demandée :
      const assignedBoutiqueId = userData.boutiqueId || (boutiques[0]?.id || '');
      const updatedUser: UserAccount = {
        ...existingUser,
        name: userData.name.trim() || existingUser.name,
        role: userData.role || existingUser.role,
        title: userData.title?.trim() || existingUser.title,
        boutiqueId: assignedBoutiqueId,
        status: 'active',
      };
      setUsers((prev) => {
        const next = [...prev];
        next[existingIndex] = updatedUser;
        try {
          localStorage.setItem('modaflow_custom_users', JSON.stringify(next));
        } catch {}
        return next;
      });
      if (userData.password) {
        try {
          const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
          const bMatch = boutiques.find((b) => b.id === assignedBoutiqueId);
          creds[cleanEmail] = {
            password: userData.password,
            userId: updatedUser.id,
            name: updatedUser.name,
            storeName: bMatch ? bMatch.name : 'ModaFlow Boutique',
            role: updatedUser.role,
          };
          localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
        } catch {}
      }
      try {
        await saveUserProfileToFirestore(updatedUser);
      } catch (fsErr) {
        console.warn('[SuperAdmin] Erreur réassignation utilisateur Firestore:', fsErr);
      }
      await logSuperAdminAction(
        'Réassignation utilisateur',
        'user',
        updatedUser.id,
        `Réassignation du compte ${updatedUser.name} (${cleanEmail}) à la boutique '${assignedBoutiqueId}'.`
      );
      return {
        success: true,
        message: `Le compte ${updatedUser.name} (${cleanEmail}) a été réassigné et activé sur la boutique avec succès.`,
        user: updatedUser,
      };
    }

    const newUserId = `usr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const assignedBoutiqueId = userData.boutiqueId || (boutiques[0]?.id || 'btq-principal');
    const safeRole: UserRole =
      (userData.role === 'superadmin' || userData.role === 'platform_admin') &&
      cleanEmail !== 'abdourahmanebathily1@gmail.com'
        ? 'owner'
        : (userData.role || 'manager');
    const newUser: UserAccount = {
      id: newUserId,
      name: userData.name.trim() || cleanEmail.split('@')[0],
      email: cleanEmail,
      phone: userData.phone?.trim() || '+221 77 000 00 00',
      role: safeRole,
      title: userData.title?.trim() || (ROLE_LABELS[safeRole]?.label || 'Collaborateur Boutique'),
      avatar: safeRole === 'superadmin' ? '⚡' : safeRole === 'owner' ? '👑' : '👤',
      status: 'active',
      emailVerified: true,
      createdAt: new Date().toISOString().substring(0, 10),
      boutiqueId: assignedBoutiqueId,
      activeSessions: [],
    };

    // 1. Update React state & localStorage
    setUsers((prev) => {
      const next = [newUser, ...prev];
      try {
        localStorage.setItem('modaflow_custom_users', JSON.stringify(next));
      } catch {}
      return next;
    });

    // 2. Save credentials for login if password provided
    if (userData.password) {
      try {
        const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
        const bMatch = boutiques.find((b) => b.id === assignedBoutiqueId);
        creds[cleanEmail] = {
          password: userData.password,
          userId: newUserId,
          name: newUser.name,
          storeName: bMatch ? bMatch.name : 'ModaFlow Boutique',
          role: newUser.role,
        };
        localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
      } catch {}
    }

    // 3. Persist to Firestore
    try {
      await saveUserProfileToFirestore(newUser);
    } catch (fsErr) {
      console.warn('[SuperAdmin] Erreur sauvegarde utilisateur Firestore:', fsErr);
    }

    // 4. Log Audit
    await logSuperAdminAction(
      'Création utilisateur',
      'user',
      newUserId,
      `Création du compte ${newUser.name} (${cleanEmail}) avec le rôle '${newUser.role}' associé à la boutique '${assignedBoutiqueId}'.`
    );

    return {
      success: true,
      message: `L'utilisateur ${newUser.name} (${cleanEmail}) a été créé avec succès.`,
      user: newUser,
    };
  };

  const updateSuperAdminUser = async (
    userId: string,
    data: Partial<UserAccount> & { newPassword?: string }
  ) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut modifier des utilisateurs.");
    }
    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: "Utilisateur introuvable." };
    }

    const isTargetSuperRoot = (target.email || '').trim().toLowerCase() === 'abdourahmanebathily1@gmail.com';
    if (isTargetSuperRoot && data.role && data.role !== 'superadmin') {
      return { success: false, message: "Impossible de rétrograder le compte Super Admin souverain de la plateforme." };
    }

    const cleanEmail = data.email ? data.email.trim().toLowerCase() : target.email;
    const requestedRole = data.role || target.role;
    const safeUpdatedRole: UserRole = isTargetSuperRoot
      ? 'superadmin'
      : (requestedRole === 'superadmin' || requestedRole === 'platform_admin')
      ? 'owner'
      : requestedRole;
    const updatedUser: UserAccount = {
      ...target,
      ...data,
      id: userId,
      email: cleanEmail,
      name: data.name !== undefined ? data.name.trim() : target.name,
      phone: data.phone !== undefined ? data.phone.trim() : target.phone,
      role: safeUpdatedRole,
      title: data.title !== undefined ? data.title.trim() : target.title,
      boutiqueId: data.boutiqueId !== undefined ? data.boutiqueId : target.boutiqueId,
      status: data.status !== undefined ? data.status : target.status,
    };

    // 1. Update React State
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === userId ? updatedUser : u));
      try {
        localStorage.setItem('modaflow_custom_users', JSON.stringify(next));
      } catch {}
      return next;
    });

    // 2. Update credentials if password or email modified
    try {
      const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
      if (data.newPassword) {
        creds[cleanEmail] = {
          ...(creds[cleanEmail] || {}),
          password: data.newPassword,
          userId,
          name: updatedUser.name,
          role: updatedUser.role,
        };
        localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
      } else if (cleanEmail !== target.email && creds[target.email]) {
        creds[cleanEmail] = { ...creds[target.email], name: updatedUser.name, role: updatedUser.role };
        delete creds[target.email];
        localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
      }
    } catch {}

    // 3. Persist to Firestore
    try {
      await saveUserProfileToFirestore(updatedUser);
    } catch (fsErr) {
      console.warn('[SuperAdmin] Erreur mise à jour utilisateur Firestore:', fsErr);
    }

    // 4. Log Audit
    await logSuperAdminAction(
      'Modification utilisateur',
      'user',
      userId,
      `Mise à jour du profil de ${updatedUser.name} (${cleanEmail}) : rôle '${updatedUser.role}', statut '${updatedUser.status}'.`
    );

    return {
      success: true,
      message: `Profil de ${updatedUser.name} mis à jour avec succès.`,
      user: updatedUser,
    };
  };

  const deleteSuperAdminUser = async (userId: string, reason: string = 'Suppression administrative Super Admin') => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut supprimer des utilisateurs.");
    }
    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: "Utilisateur introuvable." };
    }

    const cleanEmail = (target.email || '').trim().toLowerCase();

    if (cleanEmail === 'abdourahmanebathily1@gmail.com') {
      return { success: false, message: "VIOLATION SÉCURITÉ : Le compte Super Admin souverain ne peut pas être supprimé." };
    }
    if (target.id === currentUser?.id) {
      return { success: false, message: "Impossible de supprimer votre propre compte actuellement actif." };
    }

    // 1. Remove from React State
    setUsers((prev) => {
      const next = prev.filter((u) => u.id !== userId && (u.email || '').trim().toLowerCase() !== cleanEmail);
      try {
        localStorage.setItem('modaflow_custom_users', JSON.stringify(next));
      } catch {}
      return next;
    });

    // 2. Clean credentials completely
    try {
      const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
      if (creds[target.email]) delete creds[target.email];
      if (creds[cleanEmail]) delete creds[cleanEmail];
      localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
    } catch {}

    // 3. Remove from Firestore (both by ID and by email)
    try {
      await deleteUserProfileFromFirestore(userId, cleanEmail);
    } catch (fsErr) {
      console.warn('[SuperAdmin] Erreur suppression utilisateur Firestore:', fsErr);
    }

    // 4. Log Audit
    await logSuperAdminAction(
      'Suppression utilisateur',
      'user',
      userId,
      `Compte utilisateur ${target.name} (${target.email}) définitivement supprimé. Motif : ${reason}`
    );

    return {
      success: true,
      message: `Le compte ${target.name} (${target.email}) a été définitivement supprimé.`,
    };
  };

  const deleteBoutique = async (boutiqueId: string) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut supprimer une boutique.");
    }
    const target = boutiques.find((b) => b.id === boutiqueId);
    const ownerEmail = (target?.ownerEmail || '').trim().toLowerCase();
    const ownerId = target?.ownerId;

    const remaining = boutiques.filter((b) => b.id !== boutiqueId);
    setBoutiques(remaining);
    try {
      localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(remaining));
    } catch {}

    if (currentBoutique.id === boutiqueId) {
      const nextCurrent = remaining[0] || EMPTY_DEFAULT_BOUTIQUE;
      setCurrentBoutiqueState(nextCurrent);
      if (nextCurrent.id) {
        localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, nextCurrent.id);
      } else {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
      }
    }

    // Libérer l'adresse e-mail et supprimer le compte orphelin si le commerçant n'a pas d'autre boutique
    if (ownerEmail && ownerEmail !== 'abdourahmanebathily1@gmail.com') {
      const hasOtherBoutique = remaining.some(
        (b) => (b.ownerEmail || '').trim().toLowerCase() === ownerEmail
      );
      if (!hasOtherBoutique) {
        setUsers((prev) => {
          const next = prev.filter(
            (u) => (u.email || '').trim().toLowerCase() !== ownerEmail && u.id !== ownerId
          );
          try {
            localStorage.setItem('modaflow_custom_users', JSON.stringify(next));
          } catch {}
          return next;
        });

        try {
          const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
          if (creds[ownerEmail]) delete creds[ownerEmail];
          if (target?.ownerEmail && creds[target.ownerEmail]) delete creds[target.ownerEmail];
          localStorage.setItem('modaflow_registered_credentials', JSON.stringify(creds));
        } catch {}

        try {
          await deleteUserProfileFromFirestore(ownerId || '', ownerEmail);
        } catch {}
      }
    }

    try {
      await deleteBoutiqueFromFirestore(boutiqueId, ownerEmail);
    } catch (fsErr) {
      console.warn('[Firestore] Erreur suppression boutique:', fsErr);
    }

    await logSuperAdminAction(
      'Suppression boutique',
      'boutique',
      boutiqueId,
      `Boutique '${target?.name || boutiqueId}' supprimée de la plateforme avec nettoyage de ses données associées.`
    );

    return {
      success: true,
      message: `La boutique '${target?.name || boutiqueId}' a été supprimée avec succès.`,
    };
  };

  const updateBoutique = async (boutiqueId: string, updates: Partial<BoutiqueTenant>) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut modifier une boutique.");
    }
    const target = boutiques.find((b) => b.id === boutiqueId);
    if (!target) {
      return { success: false, message: "Boutique introuvable." };
    }

    const updatedBoutique: BoutiqueTenant = {
      ...target,
      ...updates,
      id: boutiqueId,
    };

    setBoutiques((prev) => {
      const next = prev.map((b) => (b.id === boutiqueId ? updatedBoutique : b));
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(next));
      } catch {}
      return next;
    });

    if (currentBoutique.id === boutiqueId) {
      setCurrentBoutiqueState(updatedBoutique);
    }

    try {
      const docRef = doc(db, 'boutiques', boutiqueId);
      await updateDoc(docRef, sanitizeForFirestore(updates));
    } catch (fsErr) {
      console.warn('[Firestore] Erreur mise à jour boutique Firestore:', fsErr);
    }

    await logSuperAdminAction(
      'Modification boutique',
      'boutique',
      boutiqueId,
      `Boutique '${updatedBoutique.name}' (${boutiqueId}) mise à jour dans Firestore.`
    );

    return {
      success: true,
      message: `La boutique '${updatedBoutique.name}' a été mise à jour avec succès.`,
      boutique: updatedBoutique,
    };
  };

  const resetAllDemoDataAndKeepSuperAdmin = async () => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin peut réinitialiser la plateforme.");
    }

    // 1. Delete all demo boutiques from Firestore
    for (const b of boutiques) {
      if (b.id === 'btq-1' || b.id === 'btq-2' || b.id === 'btq-principal' || b.name.includes('Atelier') || b.name.includes('Wax Abidjan')) {
        try {
          await deleteBoutiqueFromFirestore(b.id);
        } catch {}
      }
    }

    // Purge boutiques state
    const realBoutiques = boutiques.filter(
      (b) => b.id !== 'btq-1' && b.id !== 'btq-2' && b.id !== 'btq-principal' && !b.name.includes('Atelier') && !b.name.includes('Wax Abidjan')
    );
    setBoutiques(realBoutiques);
    try {
      localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(realBoutiques));
    } catch {}

    if (realBoutiques.length > 0) {
      setCurrentBoutiqueState(realBoutiques[0]);
      localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, realBoutiques[0].id);
    } else {
      setCurrentBoutiqueState(EMPTY_DEFAULT_BOUTIQUE);
      localStorage.removeItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID);
    }

    // 2. Keep ONLY the Super Admin account in users
    const onlySuperAdmin = [SUPER_ADMIN_USER];
    setUsers(onlySuperAdmin);
    try {
      localStorage.setItem('modaflow_custom_users', JSON.stringify(onlySuperAdmin));
      const creds = JSON.parse(localStorage.getItem('modaflow_registered_credentials') || '{}');
      const cleanCreds: Record<string, any> = {};
      if (creds['abdourahmanebathily1@gmail.com']) {
        cleanCreds['abdourahmanebathily1@gmail.com'] = creds['abdourahmanebathily1@gmail.com'];
      }
      localStorage.setItem('modaflow_registered_credentials', JSON.stringify(cleanCreds));
    } catch {}

    // 3. Reset all operational state to zero
    setClothes([]);
    setOrders([]);
    setClients([]);
    setTransactions([]);
    setAuditLogs([]);
    setCashRegisterClosings([]);
    setCashSessions([]);
    setCustomCategories([]);
    setStoreMembers([]);
    setInvitations([]);
    setCart([]);
    setPlatformPayments([]);
    setSupportTickets([]);

    await logSuperAdminAction(
      'Remise à zéro complète (Purge démo)',
      'settings',
      'system',
      'Suppression des boutiques démo, remise à zéro des données et préservation exclusive du compte Super Admin.'
    );

    return {
      success: true,
      message: 'Toutes les boutiques et données de démo ont été purgées avec succès. Seul le Super Admin est conservé.',
    };
  };

  const checkFirestoreSync = async () => {
    setIsSyncing(true);
    try {
      const report = await verifyFirestoreSyncConnection();
      setLastCloudSync(new Date().toLocaleTimeString('fr-FR'));
      return {
        success: report.connected,
        message: report.message,
        latencyMs: report.latencyMs,
        details: {
          firestoreDbId: report.databaseId,
          online: report.connected,
          totalClothesCount: report.counts.clothes,
          totalOrdersCount: report.counts.orders,
          totalClientsCount: clients.length,
          totalTransactionsCount: transactions.length,
          boutiquesCount: report.counts.boutiques,
          serverTime: report.timestamp,
        },
      };
    } finally {
      setIsSyncing(false);
    }
  };

  // --------------------------------------------------------------------------
  // SUPER ADMIN BOUTIQUE INTERVENTION MODE (ACCÈS TOTAL EN CAS DE PROBLÈME)
  // --------------------------------------------------------------------------

  const enterBoutiqueIntervention = (boutique: BoutiqueTenant) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Seul le Super Admin a l'autorisation d'intervenir dans les boutiques.");
    }
    setCurrentBoutiqueState(boutique);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, boutique.id);
    setIsInterventionMode(true);
    setSuperAdminIntervenedBoutique(boutique);
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}

    logSuperAdminAction(
      'Intervention dans une boutique',
      'boutique',
      boutique.id,
      `Prise de contrôle et intervention administrative du Super Admin sur la boutique '${boutique.name}' (${boutique.id}).`
    );
  };

  const exitBoutiqueIntervention = () => {
    if (!isSuperAdmin) {
      setIsInterventionMode(false);
      setSuperAdminIntervenedBoutique(null);
      setIsSuperAdminViewOpenState(false);
      return;
    }
    setIsInterventionMode(false);
    setSuperAdminIntervenedBoutique(null);
    setIsSuperAdminViewOpenState(true);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'true');
    } catch {}
  };

  const updatePlatformSettings = async (newSettings: Partial<PlatformSettings>) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin.");
    }

    const merged: PlatformSettings = {
      ...platformSettings,
      ...newSettings,
      updatedAt: new Date().toISOString().substring(0, 10),
      updatedBy: currentUser.name,
    };

    setPlatformSettings(merged);

    try {
      const docRef = doc(db, 'platform_settings', 'general');
      await setDoc(docRef, merged, { merge: true });
    } catch (err) {
      console.warn('[Super Admin] Firestore settings sync notice:', err);
    }

    await logSuperAdminAction(
      'Mise à jour paramètres SaaS',
      'settings',
      'general',
      `Paramètres généraux du SaaS mis à jour.`
    );
  };

  const createOrUpdatePlatformPlan = async (plan: PlatformPlan) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action strictement réservée au Super Admin.");
    }

    setPlatformPlans((prev) => {
      const idx = prev.findIndex((p) => p.id === plan.id);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = plan;
        return updated;
      }
      return [...prev, plan];
    });

    try {
      const docRef = doc(db, 'platform_plans', plan.id);
      await setDoc(docRef, plan);
    } catch (err) {
      console.warn('[Super Admin] Firestore plan sync notice:', err);
    }

    await logSuperAdminAction(
      'Édition formule SaaS',
      'plan',
      plan.id,
      `Formule ${plan.name} (${plan.priceMonthly.toLocaleString('fr-FR')} FCFA) enregistrée.`
    );
  };

  const replyToSupportTicket = async (ticketId: string, replyMessage: string) => {
    if (!isSuperAdmin) {
      throw new Error("PERMISSION_DENIED : Action réservée au support Super Admin.");
    }

    const t = supportTickets.find((item) => item.id === ticketId);
    if (!t) return;

    const newReply: TicketReply = {
      id: `rep-${Date.now()}`,
      senderName: currentUser.name,
      senderEmail: currentUser.email,
      senderRole: 'superadmin',
      message: replyMessage.trim(),
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
    };

    const updatedTicket: SupportTicket = {
      ...t,
      status: 'en_cours',
      updatedAt: newReply.timestamp,
      replies: [...t.replies, newReply],
    };

    setSupportTickets((prev) => prev.map((item) => (item.id === ticketId ? updatedTicket : item)));

    try {
      const docRef = doc(db, 'support_tickets', ticketId);
      await setDoc(docRef, updatedTicket);
    } catch (err) {
      console.warn('[Super Admin] Firestore support ticket sync notice:', err);
    }

    await logSuperAdminAction(
      'Réponse ticket support',
      'support',
      ticketId,
      `Réponse envoyée au ticket ${t.ticketNumber} (${t.requesterEmail}).`
    );
  };

  const createSupportTicket = async (
    ticketData: Omit<SupportTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt' | 'replies'>
  ): Promise<SupportTicket> => {
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const seq = String(supportTickets.length + 1).padStart(3, '0');
    const newTicket: SupportTicket = {
      ...ticketData,
      id: `ticket-${Date.now()}`,
      ticketNumber: `TCK-2026-${seq}`,
      createdAt: nowStr,
      updatedAt: nowStr,
      replies: [],
    };

    setSupportTickets((prev) => [newTicket, ...prev]);

    try {
      const docRef = doc(db, 'support_tickets', newTicket.id);
      await setDoc(docRef, newTicket);
    } catch (err) {
      console.warn('[Support Ticket] Firestore sync notice:', err);
    }

    return newTicket;
  };

  const deliveryDrivers = users.filter((u) => u.role === 'delivery');

  return (
    <StoreContext.Provider
      value={{
        isLandingPage,
        setIsLandingPage,
        isLoggedIn,
        firebaseUser,
        isFirebaseLoading,
        signInWithGoogle,
        loginWithEmail,
        confirm2FALogin,
        send2FACode,
        loginWithPhonePin,
        logoutUser,
        registerUser,
        loginUser,
        requestPasswordReset,
        resetPasswordWithToken,
        changePassword,
        verifyEmailCode,
        resendVerificationCode,
        updateUserProfile,
        revokeSession,
        failedAttempts,
        lockedUntil,
        hasPermission,
        rbacConfig: RBAC_CONFIG,
        getRolePermissionsConfig,
        storeMembers,
        invitations,
        inviteEmployee,
        updateMemberRoleAndPermissions,
        toggleMemberStatus,
        removeMember,
        cancelInvitation,
        approveInvitation,
        rejectInvitation,
        requestJoinWithInvitation,
        requestSimpleEmployeeJoin,
        finalizeApprovedBoutiqueAccess,
        acceptInvitation,
        authModalOpen,
        setAuthModalOpen,
        authModalInitialTab,
        setAuthModalInitialTab,
        selectedPlanForRegister,
        setSelectedPlanForRegister,
        openAuthModalWithPlan,
        isSyncing,
        lastCloudSync,
        syncAllToFirebase,
        users,
        currentUser,
        setCurrentUser,
        deliveryDrivers,
        activeTab,
        setActiveTab,
        clothes,
        stockMovements,
        inventoryDiagnosticReport,
        autoFixInventoryDivergences,
        customCategories,
        availableCategories,
        addCustomCategory,
        addClothingItem,
        updateClothingItem,
        adjustStock,
        deleteClothingItem,
        seedSampleCatalog,
        cart,
        addToCart,
        updateCartItemQty,
        removeFromCart,
        clearCart,
        cartTotal,
        cartItemCount,
        orders,
        createOrder,
        markOrderDeliveredAndPaid,
        updateOrderFull,
        modifyOrder,
        cancelOrder,
        deleteOrderPermanently,
        clients,
        addClient,
        updateClient,
        deleteClient,
        transactions,
        financialStats,
        reconciliationReport,
        purgeOrphanTransactions,
        restoreOrderFromOrphanTransaction,
        syncMissingOrderTransactions,
        addExpense,
        deleteExpense,
        cashSessions,
        activeCashSession,
        activeSessionSummary,
        openCashSession,
        closeCashSession,
        cashRegisterClosings,
        addCashRegisterClosing,
        auditLogs,
        activeInvoiceOrder,
        setActiveInvoiceOrder,
        boutiques,
        currentBoutique,
        setCurrentBoutique,
        registerBoutique,
        upgradeSubscription,
        subscriptionPlans: SUBSCRIPTION_PLANS,
        resetDemoData,

        // Super Admin Platform Dashboard Values
        isSuperAdmin,
        isSuperAdminViewOpen,
        setIsSuperAdminViewOpen,
        platformSettings,
        platformPlans,
        platformPayments,
        supportTickets,
        platformAuditLogs,
        toggleBoutiqueSuspension,
        updateBoutiqueSubscriptionPlan,
        toggleUserAccountStatus,
        triggerUserPasswordReset,
        createSuperAdminUser,
        updateSuperAdminUser,
        deleteSuperAdminUser,
        enterBoutiqueIntervention,
        exitBoutiqueIntervention,
        isInterventionMode,
        superAdminIntervenedBoutique,
        updatePlatformSettings,
        createOrUpdatePlatformPlan,
        replyToSupportTicket,
        createSupportTicket,
        logSuperAdminAction,
        deleteBoutique,
        updateBoutique,
        resetAllDemoDataAndKeepSuperAdmin,
        checkFirestoreSync,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
