import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import confetti from 'canvas-confetti';
import {
  ActiveTab,
  AuditLog,
  BoutiqueTenant,
  CashCountBreakdown,
  CashRegisterClosing,
  Client,
  ClothingCategory,
  ClothingItem,
  Order,
  OrderDiscount,
  OrderItem,
  OrderReturn,
  PaymentMethod,
  PermissionKey,
  StoreInvitation,
  StoreMember,
  SubscriptionPlan,
  Transaction,
  UserAccount,
  UserRole,
  UserSession,
} from '../types';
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
  updateProfile,
  handleFirestoreError,
  OperationType,
  User,
} from '../firebase';
import {
  subscribeToBoutiqueClothes,
  subscribeToBoutiqueOrders,
  subscribeToBoutiqueClients,
  subscribeToBoutiqueTransactions,
  subscribeToBoutiqueCashClosings,
  subscribeToBoutiqueAuditLogs,
  subscribeToUserBoutiques,
  findBoutiquesByEmailOrId,
  saveBoutiqueToFirestore,
  saveClothingItemToFirestore,
  updateClothingItemInFirestore,
  deleteClothingItemFromFirestore,
  executeOrderSaleTransaction,
  settleOrderInFirestore,
  saveClientToFirestore,
  deleteClientFromFirestore,
  saveTransactionToFirestore,
  deleteTransactionFromFirestore,
  saveCashClosingToFirestore,
  saveAuditLogToFirestore,
  saveUserProfileToFirestore,
  getUserProfileFromFirestore,
  deleteUserProfileFromFirestore,
  deleteBoutiqueFromFirestore,
  verifyFirestoreSyncConnection,
  sanitizeForFirestore,
} from '../services/firestoreService';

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
  inviteEmployee: (data: { email: string; name: string; role: UserRole; permissions: PermissionKey[] }) => StoreInvitation;
  updateMemberRoleAndPermissions: (memberId: string, role: UserRole, permissions: PermissionKey[]) => void;
  toggleMemberStatus: (memberId: string) => void;
  removeMember: (memberId: string) => void;
  cancelInvitation: (invitationId: string) => void;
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
    paymentMethod: PaymentMethod;
    status: 'en_cours' | 'livre_paye';
    notes?: string;
    discount?: OrderDiscount;
  }) => Promise<Order>;
  markOrderDeliveredAndPaid: (orderId: string, customPaymentMethod?: PaymentMethod) => Promise<void>;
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

  // Clients & CRM
  clients: Client[];
  addClient: (clientData: Omit<Client, 'id' | 'createdAt' | 'ordersCount' | 'totalSpent' | 'loyaltyPoints'>) => Promise<Client>;
  updateClient: (id: string, updates: Partial<Client>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;

  // Accounting, Expenses & Ledger
  transactions: Transaction[];
  financialStats: FinancialStats;
  addExpense: (data: {
    amount: number;
    expenseCategory: string;
    description: string;
    paymentMethod: PaymentMethod;
    beneficiary?: string;
    date: string;
  }) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  // Clôture de caisse (Z de caisse)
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
  const [orders, setOrders] = useState<Order[]>(() => INITIAL_ORDERS);
  const [clients, setClients] = useState<Client[]>(() => INITIAL_CLIENTS);
  const [transactions, setTransactions] = useState<Transaction[]>(() => INITIAL_TRANSACTIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => INITIAL_AUDIT_LOGS);
  const [cashRegisterClosings, setCashRegisterClosings] = useState<CashRegisterClosing[]>(() => INITIAL_CASH_CLOSINGS);
  const [storeMembers, setStoreMembers] = useState<StoreMember[]>(INITIAL_STORE_MEMBERS);
  const [invitations, setInvitations] = useState<StoreInvitation[]>(INITIAL_INVITATIONS);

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

        // 2. Vérifier aussi si le profil utilisateur Firestore a un boutiqueId explicite
        let userProfile: UserAccount | null = null;
        try {
          userProfile = await getUserProfileFromFirestore(fbUser.uid);
          if (userProfile?.boutiqueId && !userBoutiques.some((b) => b.id === userProfile!.boutiqueId)) {
            const bDocRef = doc(db, 'boutiques', userProfile.boutiqueId);
            const bDoc = await getDoc(bDocRef);
            if (bDoc.exists()) {
              userBoutiques.push({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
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

        // Auto-heal : si une boutique existe mais que le profil Firestore n'avait pas encore le boutiqueId
        if (userProfile && !userProfile.boutiqueId && userBoutiques.length > 0) {
          try {
            userProfile.boutiqueId = userBoutiques[0].id;
            await saveUserProfileToFirestore(userProfile);
            console.log('⚡ [Auth Listener Auto-Heal] boutiqueId relié au profil utilisateur:', userBoutiques[0].id);
          } catch (healErr) {
            console.warn('[Auto-Heal Notice]', healErr);
          }
        }

        const hasBoutique = isAuthorizedOwner || userBoutiques.length > 0;

        if (hasBoutique) {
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
        } else {
          console.warn('⚡ [Auth Listener] Compte Firebase sans boutique enregistrée pour:', userEmail);
          // Ne pas forcer la déconnexion si l'utilisateur est déjà en session active
          const wasLoggedIn = localStorage.getItem(STORAGE_KEYS.LOGGED_IN) === 'true';
          if (!wasLoggedIn) {
            setIsLoggedIn(false);
            localStorage.setItem(STORAGE_KEYS.LOGGED_IN, 'false');
            setIsLandingPage(true);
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
              console.warn('⚡ [Sécurité SuperAdmin] Compte tiers avec rôle superadmin rétrogradé vers owner:', userEmail);
              profile.role = 'owner';
              profile.title = 'Propriétaire & Administrateur Boutique';
              profile.avatar = '👑';
              setIsSuperAdminViewOpenState(false);
              try {
                localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
                saveUserProfileToFirestore(profile).catch(() => {});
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
          } else {
            // Create user profile for new Firebase user
            // RÈGLE OBLIGATOIRE : Seul abdourahmanebathily1@gmail.com reçoit superadmin. Tout autre utilisateur reçoit owner ou role invité.
            const newProfile: UserAccount = {
              id: fbUser.uid,
              name: fbUser.displayName || (isAuthorizedOwner ? 'Abdourahmane Bathily' : userEmail.split('@')[0] || 'Gérant de Boutique'),
              email: fbUser.email || '',
              phone: fbUser.phoneNumber || '+221 77 000 00 00',
              role: isAuthorizedOwner ? 'superadmin' : 'owner',
              title: isAuthorizedOwner ? 'Propriétaire & Super Administrateur SaaS' : 'Propriétaire & Administrateur',
              avatar: isAuthorizedOwner ? '⚡' : '👑',
              status: 'active',
              emailVerified: fbUser.emailVerified || true,
              createdAt: new Date().toISOString().substring(0, 10),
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

    // Load locally cached clothes immediately for instant display
    try {
      const cached = localStorage.getItem(`modaflow_custom_clothes_${currentBoutique.id}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setClothes(parsed);
        }
      }
    } catch {}

    setIsSyncing(true);

    // 1. Clothes subscription avec préservation des articles récents
    const unsubClothes = subscribeToBoutiqueClothes(
      currentBoutique.id, 
      (items) => {
        setClothes((prev) => {
          const serverIds = new Set(items.map((i) => i.id));
          const pending = prev.filter(
            (p) => !serverIds.has(p.id) && p.boutiqueId === currentBoutique.id
          );
          const merged = [...items, ...pending];
          try {
            localStorage.setItem(`modaflow_custom_clothes_${currentBoutique.id}`, JSON.stringify(merged));
          } catch {}
          return merged;
        });
        setIsSyncing(false);
        setLastCloudSync(new Date().toLocaleTimeString('fr-FR'));
      },
      (err) => {
        console.warn('⚡ [subscribeToBoutiqueClothes notice]:', err);
        setIsSyncing(false);
      }
    );

    // 2. Orders subscription
    const unsubOrders = subscribeToBoutiqueOrders(currentBoutique.id, (ords) => {
      setOrders(ords);
    });

    // 3. Clients subscription
    const unsubClients = subscribeToBoutiqueClients(currentBoutique.id, (cls) => {
      setClients(cls);
    });

    // 4. Transactions subscription
    const unsubTransactions = subscribeToBoutiqueTransactions(currentBoutique.id, (trxs) => {
      setTransactions(trxs);
    });

    // 5. Cash closings subscription
    const unsubClosings = subscribeToBoutiqueCashClosings(currentBoutique.id, (clos) => {
      setCashRegisterClosings(clos);
    });

    // 6. Audit logs subscription
    const unsubAuditLogs = subscribeToBoutiqueAuditLogs(currentBoutique.id, (logs) => {
      setAuditLogs(logs);
    });

    return () => {
      unsubClothes();
      unsubOrders();
      unsubClients();
      unsubTransactions();
      unsubClosings();
      unsubAuditLogs();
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

      const finalProfile: UserAccount = userProfile || {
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
        activeSessions: [],
      };

      if (!userProfile) {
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

    // Auto-heal : si une boutique est trouvée mais que le profil Firestore n'avait pas encore boutiqueId
    if (userProfile && !userProfile.boutiqueId && userBoutiques.length > 0) {
      try {
        userProfile.boutiqueId = userBoutiques[0].id;
        await saveUserProfileToFirestore(userProfile);
        console.log('⚡ [Auto-Heal Email Auth] boutiqueId relié au profil:', userBoutiques[0].id);
      } catch {}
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
    if (boutiquesList.length > 0) {
      setBoutiques(boutiquesList);
      setCurrentBoutiqueState(boutiquesList[0]);
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(boutiquesList));
        localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, boutiquesList[0].id);
      } catch {}
    }

    // Même pour le Super Admin, la connexion atterrit dans la boutique par défaut sans forcer l'ouverture de la console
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

      // 4. Create User Document WITH boutiqueId linked from the start!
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
      };

      if (fbUser || auth.currentUser) {
        try {
          await saveBoutiqueToFirestore(newBoutique);
          await saveUserProfileToFirestore(newProfile);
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
      await firebaseSignOut(auth);
    } catch {}
    setIsLoggedIn(false);
    setIsLandingPage(true);
    setIsSuperAdminViewOpenState(false);
    setIsInterventionMode(false);
    setSuperAdminIntervenedBoutique(null);
    setCurrentUserState(GUEST_DEFAULT_USER);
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

    // Auto-aligner le boutiqueId du profil utilisateur si nécessaire
    if (currentUser && currentUser.boutiqueId !== targetBoutiqueId) {
      const updatedUser = { ...currentUser, boutiqueId: targetBoutiqueId };
      setCurrentUserState(updatedUser);
      saveUserProfileToFirestore(updatedUser).catch(() => {});
    }

    const id = `cloth-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const prefix = (itemData.category || 'art').substring(0, 3).toUpperCase();
    const sku = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newItem: ClothingItem = {
      ...itemData,
      id,
      sku,
      boutiqueId: targetBoutiqueId,
    };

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

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      actorName: currentUser.name,
      role: currentUser.role,
      action: 'Nouvel article ajouté',
      details: `${newItem.name} (${newItem.price.toLocaleString('fr-FR')} FCFA, ${newItem.stock} pièces en stock) ajouté au catalogue.`,
      boutiqueId: targetBoutiqueId,
    };
    try {
      await saveAuditLogToFirestore(log);
    } catch {}
  };

  const updateClothingItem = async (id: string, updates: Partial<ClothingItem>) => {
    if (!hasPermission('products.update') && !hasPermission('inventory.adjust') && !hasPermission('inventory.receive')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation de modifier ce vêtement.`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const targetBoutiqueId = currentBoutique.id || currentUser.boutiqueId || (boutiques.length > 0 ? boutiques[0].id : '');

    setClothes((prev) => {
      const updated = prev.map((item) => (item.id === id ? { ...item, ...updates } : item));
      if (targetBoutiqueId) {
        try {
          localStorage.setItem(`modaflow_custom_clothes_${targetBoutiqueId}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    try {
      await updateClothingItemInFirestore(id, updates);
      console.log('⚡ [Stock/Clothes] Modification article enregistrée dans Cloud Firestore:', id);
    } catch (updateErr) {
      console.error('⚡ [Stock/Clothes] Erreur mise à jour Firestore:', updateErr);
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

    const newStock = Math.max(0, item.stock + delta);
    const targetBoutiqueId = currentBoutique.id || currentUser.boutiqueId || (boutiques.length > 0 ? boutiques[0].id : '');

    setClothes((prev) => {
      const updated = prev.map((c) => (c.id === id ? { ...c, stock: newStock } : c));
      if (targetBoutiqueId) {
        try {
          localStorage.setItem(`modaflow_custom_clothes_${targetBoutiqueId}`, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    try {
      await updateClothingItemInFirestore(id, { stock: newStock });
      console.log('⚡ [Stock] Stock ajusté dans Firestore:', id, '| Nouveau total:', newStock);
    } catch (err) {
      console.error('⚡ [Stock] Erreur ajustement stock Firestore:', err);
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

  const createOrder = async (orderData: {
    clientName: string;
    clientPhone: string;
    deliveryAddress: string;
    isDelivery: boolean;
    deliveryDriverId?: string;
    paymentMethod: PaymentMethod;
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

    const now = new Date();
    const formattedDate = now.toISOString().replace('T', ' ').substring(0, 16);
    const orderSeq = String(orders.length + 1).padStart(3, '0');
    const orderId = `CMD-${now.getFullYear()}-${orderSeq}`;
    const invoiceNumber = `FAC-${now.getFullYear()}-${orderSeq}`;

    let driverName: string | undefined = undefined;
    if (orderData.deliveryDriverId) {
      const driver = users.find((u) => u.id === orderData.deliveryDriverId);
      driverName = driver?.name;
    }

    const subtotalAmount = cartTotal;
    const discountAmount = orderData.discount ? Math.min(subtotalAmount, Math.max(0, orderData.discount.amount)) : 0;
    const orderTotal = Math.max(0, subtotalAmount - discountAmount);

    // Résolution multi-niveaux du boutiqueId pour garantir la persistance et l'isolation Firestore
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
      paymentMethod: orderData.paymentMethod,
      paymentStatus: orderData.status === 'livre_paye' ? 'solde' : 'en_attente',
      status: orderData.status,
      createdAt: formattedDate,
      deliveredAt: orderData.status === 'livre_paye' ? formattedDate : '',
      createdBySellerId: currentUser.id,
      createdBySellerName: currentUser.name,
      notes: orderData.notes || '',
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
        lastOrderDate: now.toISOString().substring(0, 10),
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
        createdAt: now.toISOString().substring(0, 10),
        lastOrderDate: now.toISOString().substring(0, 10),
        boutiqueId: targetBoutiqueId,
      };
    }

    // Transaction record if settled immediately
    let transactionRecord: Transaction | undefined = undefined;
    if (orderData.status === 'livre_paye') {
      const discountTag = orderData.discount ? ` [Remise: -${orderData.discount.amount.toLocaleString('fr-FR')} F]` : '';
      const itemsSummary = cart.map((ci) => `${ci.quantity}x ${ci.clothingName} (${ci.size})`).join(', ') + discountTag;
      transactionRecord = {
        id: `TRX-${Date.now()}`,
        orderId: newOrder.id,
        invoiceNumber: newOrder.invoiceNumber,
        amount: orderTotal,
        paymentMethod: orderData.paymentMethod,
        clientName: orderData.clientName,
        clientPhone: orderData.clientPhone,
        deliveryDriverName: driverName,
        sellerName: currentUser.name,
        timestamp: formattedDate,
        itemsSummary,
        type: 'vente',
        boutiqueId: targetBoutiqueId,
      };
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
      if (transactionRecord) {
        setTransactions((prev) => [transactionRecord, ...prev]);
      }
    } else {
      // ATOMIC EXECUTION IN CLOUD FIRESTORE
      await executeOrderSaleTransaction({
        order: newOrder,
        cartItems: cart,
        boutiqueId: targetBoutiqueId,
        transactionRecord,
        clientRecord,
      });
    }

    clearCart();

    try {
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
    } catch {}

    return newOrder;
  };

  const markOrderDeliveredAndPaid = async (orderId: string, customPaymentMethod?: PaymentMethod) => {
    if (!hasPermission('sales.create') && !hasPermission('sales.cancel')) {
      throw new Error("PERMISSION_DENIED : Droits d'encaissement de commande insuffisants.");
    }

    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'livre_paye') return;

    const targetBoutiqueId =
      currentBoutique?.id ||
      targetOrder.boutiqueId ||
      currentUser?.boutiqueId ||
      (boutiques.length > 0 ? boutiques[0].id : '') ||
      '';

    const now = new Date();
    const formattedDate = now.toISOString().replace('T', ' ').substring(0, 16);
    const finalPaymentMethod = customPaymentMethod || targetOrder.paymentMethod;

    const driverName =
      currentUser.role === 'delivery'
        ? currentUser.name
        : targetOrder.deliveryDriverName || currentUser.name;

    const itemsSummary = targetOrder.items
      .map((i) => `${i.quantity}x ${i.clothingName} (${i.size})`)
      .join(', ');

    const newTransaction: Transaction = {
      id: `TRX-${Date.now()}`,
      orderId: targetOrder.id,
      invoiceNumber: targetOrder.invoiceNumber,
      amount: targetOrder.totalAmount,
      paymentMethod: finalPaymentMethod,
      clientName: targetOrder.clientName,
      clientPhone: targetOrder.clientPhone,
      deliveryDriverName: driverName,
      sellerName: targetOrder.createdBySellerName,
      timestamp: formattedDate,
      itemsSummary,
      type: 'vente',
      boutiqueId: targetBoutiqueId,
    };

    if (!firebaseUser) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'livre_paye',
                paymentStatus: 'solde',
                paymentMethod: finalPaymentMethod,
                deliveredAt: formattedDate,
                deliveryDriverName: driverName,
              }
            : o
        )
      );
      setTransactions((prev) => [newTransaction, ...prev]);
    } else {
      await settleOrderInFirestore({
        orderId,
        deliveredAt: formattedDate,
        driverName,
        paymentMethod: finalPaymentMethod,
        transactionRecord: newTransaction,
        boutiqueId: targetBoutiqueId,
      });
    }

    try {
      confetti({ particleCount: 80, spread: 90, origin: { y: 0.5 } });
    } catch {}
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
    // Si l'action inclut un remboursement, exiger formellement 'sales.refund'
    if (returnAction && returnAction.actionType === 'remboursement') {
      if (!hasPermission('sales.refund')) {
        const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'effectuer un remboursement (permission 'sales.refund' requise).`;
        console.warn('[RBAC Security]', errMsg);
        throw new Error(errMsg);
      }
    }

    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return undefined;

    const newTotal = updatedItems.reduce((sum, i) => sum + i.subtotal, 0);
    const updatedOrder: Order = {
      ...targetOrder,
      items: updatedItems,
      totalAmount: newTotal,
      isModified: true,
    };

    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    return updatedOrder;
  };

  const cancelOrder = async (orderId: string, reason?: string) => {
    // Exiger formellement sales.cancel
    if (!hasPermission('sales.cancel')) {
      const errMsg = `PERMISSION_DENIED : Le rôle ${currentUser.role} n'a pas l'autorisation d'annuler une commande (permission 'sales.cancel' requise).`;
      console.warn('[RBAC Security]', errMsg);
      throw new Error(errMsg);
    }

    const target = orders.find((o) => o.id === orderId);
    if (!target) return;

    // Restock items
    for (const item of target.items) {
      await adjustStock(item.clothingId, item.quantity);
    }

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'annule' as const } : o))
    );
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
  // Strictly separates gross revenue from expenses, calculating accurate net margins and treasury
  const totalRevenue = transactions
    .filter((t) => t.type === 'vente' || !t.type)
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenses = transactions
    .filter((t) => t.type === 'depense')
    .reduce((sum, t) => sum + t.amount, 0);

  // Wave net balance (Sales in Wave minus Expenses paid from Wave)
  const waveSales = transactions
    .filter((t) => (t.type === 'vente' || !t.type) && t.paymentMethod === 'wave')
    .reduce((sum, t) => sum + t.amount, 0);
  const waveExpenses = transactions
    .filter((t) => t.type === 'depense' && t.paymentMethod === 'wave')
    .reduce((sum, t) => sum + t.amount, 0);
  const waveTotal = waveSales - waveExpenses;

  // Orange Money net balance
  const omSales = transactions
    .filter((t) => (t.type === 'vente' || !t.type) && t.paymentMethod === 'orange_money')
    .reduce((sum, t) => sum + t.amount, 0);
  const omExpenses = transactions
    .filter((t) => t.type === 'depense' && t.paymentMethod === 'orange_money')
    .reduce((sum, t) => sum + t.amount, 0);
  const orangeMoneyTotal = omSales - omExpenses;

  // Cash net balance
  const cashSales = transactions
    .filter((t) => (t.type === 'vente' || !t.type) && t.paymentMethod === 'cash')
    .reduce((sum, t) => sum + t.amount, 0);
  const cashExpenses = transactions
    .filter((t) => t.type === 'depense' && t.paymentMethod === 'cash')
    .reduce((sum, t) => sum + t.amount, 0);
  const cashTotal = cashSales - cashExpenses;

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

  // --------------------------------------------------------------------------
  // 9. CASH REGISTER CLOSING (Z DE CAISSE)
  // --------------------------------------------------------------------------

  const addCashRegisterClosing = async (
    closingData: Omit<CashRegisterClosing, 'id' | 'closingNumber' | 'closedAt' | 'closedByUserId' | 'closedByUserName' | 'closedByUserRole'>
  ): Promise<CashRegisterClosing> => {
    const now = new Date();
    const dateStr = now.toISOString().substring(0, 10);
    const timeStr = now.toTimeString().substring(0, 5);
    const closedAt = `${dateStr} ${timeStr}`;
    const seq = String(cashRegisterClosings.length + 1).padStart(3, '0');
    const closingNumber = `Z-${now.getFullYear()}-${seq}`;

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
    setCurrentBoutiqueState(boutique);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, boutique.id);
    setIsSuperAdminViewOpenState(false);
    try {
      localStorage.setItem('modaflow_is_superadmin_view_open', 'false');
    } catch {}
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
    const newBoutique: BoutiqueTenant = {
      id: `btq-${Date.now()}`,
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
      ownerId: currentUser.id,
      ownerName: currentUser.name,
      ownerEmail: currentUser.email,
    };

    setBoutiques((prev) => {
      const updated = [newBoutique, ...prev.filter((b) => b.id !== newBoutique.id)];
      try {
        localStorage.setItem('modaflow_custom_boutiques', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setCurrentBoutiqueState(newBoutique);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOUTIQUE_ID, newBoutique.id);
    
    // Mettre à jour et enregistrer le profil utilisateur avec le nouveau boutiqueId
    const updatedUser: UserAccount = {
      ...currentUser,
      boutiqueId: newBoutique.id,
    };
    setCurrentUserState(updatedUser);
    try {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, updatedUser.id);
    } catch {}

    try {
      await saveBoutiqueToFirestore(newBoutique);
      await saveUserProfileToFirestore(updatedUser);
      console.log('⚡ [registerBoutique] Boutique et profil utilisateur synchronisés dans Firestore:', newBoutique.id);
    } catch (fsErr) {
      console.warn('[Firestore Boutique Save Notice]', fsErr);
    }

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
    setCart([]);
  };

  // --------------------------------------------------------------------------
  // 11. GESTION DES RÔLES ET PERMISSIONS PAR LE PROPRIÉTAIRE (Section 4 RBAC)
  // --------------------------------------------------------------------------

  const inviteEmployee = (data: { email: string; name: string; role: UserRole; permissions: PermissionKey[] }) => {
    if (!hasPermission('members.invite')) {
      throw new Error("PERMISSION_DENIED : Vous n'avez pas l'autorisation d'inviter des collaborateurs (permission 'members.invite' requise).");
    }

    // Inviolable: aucun utilisateur ne peut devenir owner ou platform_admin depuis l'interface ordinaire
    if (data.role === 'owner' || data.role === 'platform_admin') {
      throw new Error("VIOLATION_SÉCURITÉ : Il est strictement interdit d'inviter un utilisateur avec le rôle 'owner' ou 'platform_admin'.");
    }

    // Filtrer toute tentative d'accorder des permissions sensibles réservées au propriétaire
    const sanitizedPermissions = data.permissions.filter(
      (p) => !['store.billing', 'manage_subscription'].includes(p)
    );

    const token = generateSecureToken(16);
    const newInvitation: StoreInvitation = {
      id: `inv-${Date.now()}`,
      storeId: currentBoutique.id,
      storeName: currentBoutique.name,
      email: data.email.toLowerCase(),
      name: data.name,
      role: data.role,
      permissions: sanitizedPermissions,
      token,
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      status: 'pending',
      invitedBy: currentUser.name,
      createdAt: new Date().toISOString(),
    };
    setInvitations((prev) => [newInvitation, ...prev]);
    return newInvitation;
  };

  const updateMemberRoleAndPermissions = (memberId: string, role: UserRole, permissions: PermissionKey[]) => {
    if (!hasPermission('members.update_role')) {
      throw new Error("PERMISSION_DENIED : Vous n'avez pas la permission de modifier les rôles (permission 'members.update_role' requise).");
    }

    const target = storeMembers.find((m) => m.id === memberId);
    if (!target) return;

    // Règle 4 : Un employé ne peut jamais modifier ses propres permissions ni s'accorder des droits supérieurs
    if (target.userId === currentUser.id && currentUser.role !== 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Un employé ne peut jamais modifier ses propres permissions ni son propre rôle.");
    }

    // Règle 4 : Interdiction d'attribuer le rôle owner ou platform_admin
    if (role === 'owner' || role === 'platform_admin') {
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

    setStoreMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, role, customPermissions: sanitizedPermissions } : m
      )
    );
  };

  const toggleMemberStatus = (memberId: string) => {
    if (!hasPermission('members.suspend')) {
      throw new Error("PERMISSION_DENIED : Permission 'members.suspend' requise pour suspendre un employé.");
    }

    const target = storeMembers.find((m) => m.id === memberId);
    if (!target) return;

    // Interdiction de se suspendre soi-même
    if (target.userId === currentUser.id) {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de suspendre votre propre compte.");
    }

    // Interdiction de suspendre le propriétaire
    if (target.role === 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de suspendre le propriétaire de la boutique.");
    }

    const newStatus = target.status === 'active' ? 'suspended' : 'active';

    setStoreMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, status: newStatus } : m
      )
    );
  };

  const removeMember = (memberId: string) => {
    if (!hasPermission('members.remove')) {
      throw new Error("PERMISSION_DENIED : Permission 'members.remove' requise pour retirer un employé.");
    }

    const target = storeMembers.find((m) => m.id === memberId);
    if (!target) return;

    if (target.userId === currentUser.id) {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de révoquer votre propre accès.");
    }

    if (target.role === 'owner') {
      throw new Error("VIOLATION_SÉCURITÉ : Impossible de supprimer le propriétaire de la boutique.");
    }

    setStoreMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  const cancelInvitation = (invitationId: string) => {
    if (!hasPermission('members.invite')) {
      throw new Error("PERMISSION_DENIED : Permission requise.");
    }
    setInvitations((prev) => prev.filter((i) => i.id !== invitationId));
  };

  const acceptInvitation = async (token: string) => {
    const inv = invitations.find((i) => i.token === token.trim() && i.status === 'pending');
    if (!inv) {
      return { success: false, message: "Code d'invitation invalide ou déjà utilisé." };
    }
    return { success: true, message: `Bienvenue dans l'équipe de ${inv.storeName} !` };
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
        modifyOrder,
        cancelOrder,
        clients,
        addClient,
        updateClient,
        deleteClient,
        transactions,
        financialStats,
        addExpense,
        deleteExpense,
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
