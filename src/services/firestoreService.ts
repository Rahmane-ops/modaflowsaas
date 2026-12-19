import { 
  collection, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  deleteField,
  getDoc, 
  getDocs, 
  getDocFromServer,
  query, 
  where, 
  onSnapshot, 
  runTransaction,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { getInvitationCodeCandidates, normalizeInvitationCode } from '../utils/invitationUtils';
import { 
  BoutiqueTenant, 
  ClothingItem, 
  Order, 
  Client, 
  Transaction, 
  CashRegisterClosing,
  CashRegisterSession,
  AuditLog, 
  UserAccount,
  OrderPaymentMethod,
  PaymentSplit,
  OrderItem,
  StoreMember,
  StoreInvitation,
  InvitationCodeLookup,
  StoreCategory,
  StockMovement
} from '../types';

const SUPER_ADMIN_EMAIL = 'abdourahmanebathily1@gmail.com';

/**
 * Real-time listener for user's boutiques (strictly multi-tenant safe for Firestore rules)
 */
export const subscribeToUserBoutiques = (
  userId: string,
  userEmail: string | null | undefined,
  onUpdate: (boutiques: BoutiqueTenant[]) => void,
  onError?: (err: any) => void,
  preferredBoutiqueId?: string
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  const cleanEmail = (userEmail || '').trim().toLowerCase();
  const isSuper = cleanEmail === SUPER_ADMIN_EMAIL;

  try {
    const boutiquesCol = collection(db, 'boutiques');

    // SuperAdmin: full platform list
    if (isSuper) {
      return onSnapshot(
        boutiquesCol,
        (snapshot) => {
          const list: BoutiqueTenant[] = [];
          snapshot.forEach((d) => {
            list.push({ ...(d.data() as BoutiqueTenant), id: d.id });
          });
          onUpdate(list);
        },
        (error) => {
          if (!auth.currentUser) return;
          console.error('Error fetching boutiques:', error);
          if (onError) onError(error);
        }
      );
    }

    // Standard multi-boutique user: combine ownerId, ownerEmail, and store_members queries
    const ownedByIdMap = new Map<string, BoutiqueTenant>();
    const ownedByEmailMap = new Map<string, BoutiqueTenant>();
    const memberStoresMap = new Map<string, BoutiqueTenant>();

    const emitMerged = () => {
      const merged = new Map<string, BoutiqueTenant>();
      ownedByIdMap.forEach((b, id) => merged.set(id, b));
      ownedByEmailMap.forEach((b, id) => merged.set(id, b));
      memberStoresMap.forEach((b, id) => merged.set(id, b));
      onUpdate(Array.from(merged.values()));
    };

    const unsubs: Unsubscribe[] = [];

    const qByOwnerId = query(boutiquesCol, where('ownerId', '==', userId));
    unsubs.push(
      onSnapshot(
        qByOwnerId,
        (snapshot) => {
          ownedByIdMap.clear();
          snapshot.forEach((d) => {
            ownedByIdMap.set(d.id, { ...(d.data() as BoutiqueTenant), id: d.id });
          });
          emitMerged();
        },
        (err) => {
          if (!auth.currentUser) return;
          if (onError) onError(err);
        }
      )
    );

    if (cleanEmail) {
      const qByOwnerEmail = query(boutiquesCol, where('ownerEmail', '==', cleanEmail));
      unsubs.push(
        onSnapshot(
          qByOwnerEmail,
          (snapshot) => {
            ownedByEmailMap.clear();
            snapshot.forEach((d) => {
              ownedByEmailMap.set(d.id, { ...(d.data() as BoutiqueTenant), id: d.id });
            });
            emitMerged();
          },
          (err) => {
            if (!auth.currentUser) return;
            if (onError) onError(err);
          }
        )
      );
    }

    // Also resolve boutiques where the user is an invited/assigned team member
    const membersCol = collection(db, 'store_members');
    const qMembersByUid = query(membersCol, where('userId', '==', userId));
    unsubs.push(
      onSnapshot(
        qMembersByUid,
        async (snapshot) => {
          const storeIds = new Set<string>();
          snapshot.forEach((d) => {
            const sId = d.data()?.storeId;
            if (sId) storeIds.add(sId);
          });
          if (preferredBoutiqueId) storeIds.add(preferredBoutiqueId);

          memberStoresMap.clear();
          await Promise.all(
            Array.from(storeIds).map(async (sId) => {
              if (ownedByIdMap.has(sId) || ownedByEmailMap.has(sId)) return;
              try {
                const bSnap = await getDoc(doc(db, 'boutiques', sId));
                if (bSnap.exists()) {
                  memberStoresMap.set(bSnap.id, { ...(bSnap.data() as BoutiqueTenant), id: bSnap.id });
                }
              } catch {}
            })
          );
          emitMerged();
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  } catch (err) {
    console.error('Failed to set up boutique subscription:', err);
    return () => {};
  }
};

/**
 * Find all boutiques owned by or associated with an email address or user ID
 */
export const findBoutiquesByEmailOrId = async (
  email: string,
  userId?: string
): Promise<BoutiqueTenant[]> => {
  const cleanEmail = email.trim().toLowerCase();
  const results: BoutiqueTenant[] = [];
  const addedIds = new Set<string>();

  const addUnique = (b: BoutiqueTenant) => {
    if (b && b.id && !addedIds.has(b.id)) {
      addedIds.add(b.id);
      results.push(b);
    }
  };

  // Check Cloud Firestore if user is authenticated
  if (auth.currentUser) {
    const targetUid = userId || auth.currentUser.uid;

    // Tier 1: Check direct User Profile Document in Firestore (boutiqueId + storeIds)
    if (targetUid) {
      try {
        const uDocRef = doc(db, 'users', targetUid);
        const uDoc = await getDoc(uDocRef);
        if (uDoc.exists()) {
          const uData = uDoc.data();
          const candidateIds = new Set<string>();
          if (typeof uData?.boutiqueId === 'string' && uData.boutiqueId) {
            candidateIds.add(uData.boutiqueId);
          }
          if (Array.isArray(uData?.storeIds)) {
            uData.storeIds.forEach((id: unknown) => {
              if (typeof id === 'string' && id) candidateIds.add(id);
            });
          }
          for (const bId of candidateIds) {
            try {
              const bDocRef = doc(db, 'boutiques', bId);
              const bDoc = await getDoc(bDocRef);
              if (bDoc.exists()) {
                addUnique({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
              }
            } catch (bErr) {
              console.warn('[findBoutiquesByEmailOrId] Direct boutique fetch notice:', bErr);
            }
          }
        }
      } catch (uErr) {
        console.warn('[findBoutiquesByEmailOrId] User profile lookup notice:', uErr);
      }
    }

    // Tier 2: Query boutiques collection by ownerId
    if (targetUid) {
      try {
        const bCol = collection(db, 'boutiques');
        const qOwnerId = query(bCol, where('ownerId', '==', targetUid));
        const snapOwner = await getDocs(qOwnerId);
        snapOwner.forEach((d) => {
          addUnique({ ...(d.data() as BoutiqueTenant), id: d.id });
        });
      } catch (qErr) {
        console.warn('[findBoutiquesByEmailOrId] Query by ownerId notice:', qErr);
      }
    }

    // Tier 3: Query boutiques collection by ownerEmail
    if (cleanEmail) {
      try {
        const bCol = collection(db, 'boutiques');
        const qOwnerEmail = query(bCol, where('ownerEmail', '==', cleanEmail));
        const snapEmail = await getDocs(qOwnerEmail);
        snapEmail.forEach((d) => {
          addUnique({ ...(d.data() as BoutiqueTenant), id: d.id });
        });
      } catch (qErr) {
        console.warn('[findBoutiquesByEmailOrId] Query by ownerEmail notice:', qErr);
      }
    }

    // Tier 4: Query users collection by email to find linked boutiqueId / storeIds
    if (cleanEmail) {
      try {
        const uCol = collection(db, 'users');
        const qUsers = query(uCol, where('email', '==', cleanEmail));
        const snapUsers = await getDocs(qUsers);
        for (const uDoc of snapUsers.docs) {
          const uData = uDoc.data();
          const candidateIds = new Set<string>();
          if (uData?.boutiqueId) candidateIds.add(uData.boutiqueId);
          if (Array.isArray(uData?.storeIds)) {
            uData.storeIds.forEach((id: unknown) => {
              if (typeof id === 'string' && id) candidateIds.add(id);
            });
          }
          for (const bId of candidateIds) {
            try {
              const bDoc = await getDoc(doc(db, 'boutiques', bId));
              if (bDoc.exists()) {
                addUnique({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
              }
            } catch {}
          }
        }
      } catch (uQErr) {
        console.warn('[findBoutiquesByEmailOrId] Query users by email notice:', uQErr);
      }
    }

    // Tier 5: Always query store_members collection so multi-boutique members find all assigned stores
    if (cleanEmail || targetUid) {
      try {
        const mCol = collection(db, 'store_members');
        const memberStoreIds = new Set<string>();
        if (targetUid) {
          const snapByUid = await getDocs(query(mCol, where('userId', '==', targetUid)));
          snapByUid.forEach((mDoc) => {
            const storeId = mDoc.data()?.storeId;
            if (storeId) memberStoreIds.add(storeId);
          });
        }
        if (cleanEmail) {
          const snapByEmail = await getDocs(query(mCol, where('email', '==', cleanEmail)));
          snapByEmail.forEach((mDoc) => {
            const storeId = mDoc.data()?.storeId;
            if (storeId) memberStoreIds.add(storeId);
          });
        }
        for (const storeId of memberStoreIds) {
          try {
            const bDoc = await getDoc(doc(db, 'boutiques', storeId));
            if (bDoc.exists()) {
              addUnique({ ...(bDoc.data() as BoutiqueTenant), id: bDoc.id });
            }
          } catch {}
        }
      } catch (mErr) {
        console.warn('[findBoutiquesByEmailOrId] Query store_members notice:', mErr);
      }
    }

    // Tier 6: Full collection scan fallback strictly for Sovereign SuperAdmin
    if (cleanEmail === SUPER_ADMIN_EMAIL && results.length === 0) {
      try {
        const boutiquesCol = collection(db, 'boutiques');
        const snap = await getDocs(boutiquesCol);
        snap.forEach((d) => {
          const data = d.data() as BoutiqueTenant;
          addUnique({ ...data, id: d.id });
        });
      } catch (scanErr) {
        console.warn('[findBoutiquesByEmailOrId] Notice Firestore scan:', scanErr);
      }
    }
  }

  // Tier 7: Also check local storage custom boutiques if present
  try {
    const localRaw = localStorage.getItem('modaflow_custom_boutiques');
    if (localRaw) {
      const localBtqs: BoutiqueTenant[] = JSON.parse(localRaw);
      for (const b of localBtqs) {
        const bEmail = (b.ownerEmail || '').trim().toLowerCase();
        if (
          ((bEmail && bEmail === cleanEmail) || (userId && b.ownerId === userId)) &&
          !addedIds.has(b.id)
        ) {
          addUnique(b);
        }
      }
    }
  } catch {}

  return results;
};

/**
 * Real-time listener for clothes in active boutique
 */
export const subscribeToBoutiqueClothes = (
  boutiqueId: string,
  onUpdate: (items: ClothingItem[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const clothesCol = collection(db, 'clothes');
    const q = query(clothesCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: ClothingItem[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as ClothingItem), id: d.id });
        });
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in clothes listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to clothes:', err);
    return () => {};
  }
};

/**
 * Real-time listener for stock movements in active boutique
 */
export const subscribeToBoutiqueStockMovements = (
  boutiqueId: string,
  onUpdate: (movements: StockMovement[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser || !boutiqueId) {
    return () => {};
  }
  try {
    const movCol = collection(db, 'stock_movements');
    const q = query(movCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: StockMovement[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as StockMovement), id: d.id });
        });
        list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.warn('Error in stock movements listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to stock movements:', err);
    return () => {};
  }
};

/**
 * Real-time listener for orders in active boutique
 */
export const subscribeToBoutiqueOrders = (
  boutiqueId: string,
  onUpdate: (orders: Order[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const ordersCol = collection(db, 'orders');
    const q = query(ordersCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: Order[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as Order), id: d.id });
        });
        // Sort descending by createdAt or date
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in orders listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to orders:', err);
    return () => {};
  }
};

/**
 * Real-time listener for clients in active boutique
 */
export const subscribeToBoutiqueClients = (
  boutiqueId: string,
  onUpdate: (clients: Client[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const clientsCol = collection(db, 'clients');
    const q = query(clientsCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: Client[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as Client), id: d.id });
        });
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in clients listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to clients:', err);
    return () => {};
  }
};

/**
 * Real-time listener for transactions in active boutique
 */
export const subscribeToBoutiqueTransactions = (
  boutiqueId: string,
  onUpdate: (transactions: Transaction[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const trxCol = collection(db, 'transactions');
    const q = query(trxCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: Transaction[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as Transaction), id: d.id });
        });
        list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in transactions listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to transactions:', err);
    return () => {};
  }
};

/**
 * Real-time listener for cash closings in active boutique
 */
export const subscribeToBoutiqueCashClosings = (
  boutiqueId: string,
  onUpdate: (closings: CashRegisterClosing[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const closingsCol = collection(db, 'cash_closings');
    const q = query(closingsCol, where('storeId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: CashRegisterClosing[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as CashRegisterClosing), id: d.id });
        });
        list.sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in cash closings listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to cash closings:', err);
    return () => {};
  }
};

/**
 * Real-time listener for cash register sessions in active boutique
 */
export const subscribeToBoutiqueCashSessions = (
  boutiqueId: string,
  onUpdate: (sessions: CashRegisterSession[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser || !boutiqueId) {
    return () => {};
  }
  try {
    const sessionsCol = collection(db, 'cash_sessions');
    const q = query(sessionsCol, where('storeId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: CashRegisterSession[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as CashRegisterSession), id: d.id });
        });
        list.sort((a, b) => (b.openedAt || '').localeCompare(a.openedAt || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in cash sessions listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to cash sessions:', err);
    return () => {};
  }
};

/**
 * Real-time listener for custom product categories in active boutique
 */
export const subscribeToBoutiqueCategories = (
  boutiqueId: string,
  onUpdate: (categories: StoreCategory[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser || !boutiqueId) {
    return () => {};
  }
  try {
    const categoriesCol = collection(db, 'store_categories');
    const q = query(categoriesCol, where('storeId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: StoreCategory[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as StoreCategory), id: d.id });
        });
        list.sort((a, b) => (a.label || '').localeCompare(b.label || '', 'fr', { sensitivity: 'base' }));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in store categories listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to store categories:', err);
    return () => {};
  }
};

/**
 * Real-time listener for audit logs in active boutique
 */
export const subscribeToBoutiqueAuditLogs = (
  boutiqueId: string,
  onUpdate: (logs: AuditLog[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) {
    return () => {};
  }
  try {
    const logsCol = collection(db, 'audit_logs');
    const q = query(logsCol, where('boutiqueId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: AuditLog[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as AuditLog), id: d.id });
        });
        list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.error('Error in audit logs listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to audit logs:', err);
    return () => {};
  }
};

/**
 * Real-time listener for team members scoped strictly to active boutique
 */
export const subscribeToBoutiqueMembers = (
  boutiqueId: string,
  onUpdate: (members: StoreMember[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser || !boutiqueId) {
    return () => {};
  }
  try {
    const membersCol = collection(db, 'store_members');
    const q = query(membersCol, where('storeId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: StoreMember[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as StoreMember), id: d.id });
        });
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.warn('Error in boutique members listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to boutique members:', err);
    return () => {};
  }
};

/**
 * Real-time listener for pending/accepted invitations scoped strictly to active boutique
 */
export const subscribeToBoutiqueInvitations = (
  boutiqueId: string,
  onUpdate: (invitations: StoreInvitation[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser || !boutiqueId) {
    return () => {};
  }
  try {
    const invCol = collection(db, 'store_invitations');
    const q = query(invCol, where('storeId', '==', boutiqueId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: StoreInvitation[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as StoreInvitation), id: d.id });
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onUpdate(list);
      },
      (error) => {
        if (!auth.currentUser) return;
        console.warn('Error in boutique invitations listener:', error);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error('Failed to subscribe to boutique invitations:', err);
    return () => {};
  }
};

// -------------------------------------------------------------
// FIRESTORE MUTATIONS WITH ATOMIC TRANSACTIONS
// -------------------------------------------------------------

/**
 * Strips all `undefined` fields recursively so Cloud Firestore never throws
 * "Unsupported field value: undefined"
 */
export const sanitizeForFirestore = <T>(data: T): T => {
  if (data === null || data === undefined) return null as any;
  return JSON.parse(JSON.stringify(data));
};

/**
 * Save / Create a Boutique in Firestore
 */
export const saveBoutiqueToFirestore = async (boutique: BoutiqueTenant): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'boutiques', boutique.id);
    await setDoc(docRef, sanitizeForFirestore(boutique), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boutiques/${boutique.id}`);
  }
};

/**
 * Save / Update a Clothing product in Firestore
 */
export const saveClothingItemToFirestore = async (item: ClothingItem): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'clothes', item.id);
    await setDoc(docRef, sanitizeForFirestore(item), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clothes/${item.id}`);
  }
};

/**
 * Update partial clothing item
 */
export const updateClothingItemInFirestore = async (id: string, updates: Partial<ClothingItem>): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'clothes', id);
    const payload: Record<string, any> = sanitizeForFirestore(updates);
    if ('sizeStock' in updates && updates.sizeStock === undefined) {
      payload.sizeStock = deleteField();
    }
    if ('costPrice' in updates && updates.costPrice === undefined) {
      payload.costPrice = deleteField();
    }
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clothes/${id}`);
  }
};

/**
 * Save a custom category scoped to a specific boutique
 */
export const saveStoreCategoryToFirestore = async (category: StoreCategory): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'store_categories', category.id);
    await setDoc(docRef, sanitizeForFirestore(category), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `store_categories/${category.id}`);
  }
};

/**
 * Delete a custom boutique category from Firestore
 */
export const deleteStoreCategoryFromFirestore = async (categoryId: string): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'store_categories', categoryId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `store_categories/${categoryId}`);
  }
};

/**
 * Delete clothing product from Firestore
 */
export const deleteClothingItemFromFirestore = async (id: string): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'clothes', id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clothes/${id}`);
  }
};

/**
 * Save a single stock movement record in Firestore
 */
export const saveStockMovementToFirestore = async (movement: StockMovement): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'stock_movements', movement.id);
    await setDoc(docRef, sanitizeForFirestore(movement));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stock_movements/${movement.id}`);
  }
};

/**
 * Atomically apply inventory diagnostic fixes (clothes updates + reconciling stock movements),
 * chunked safely below Firestore's 500-operations batch ceiling.
 */
export const applyInventoryDiagnosticFixInFirestore = async (params: {
  boutiqueId: string;
  clothesUpdates: Array<{
    id: string;
    stock: number;
    sizes: string[];
    sizeStock?: Record<string, number>;
    clearSizeStock?: boolean;
  }>;
  stockMovementsToCreate: StockMovement[];
}): Promise<void> => {
  if (!auth.currentUser) return;
  const { boutiqueId, clothesUpdates, stockMovementsToCreate } = params;

  type BatchOp =
    | { kind: 'cloth'; payload: (typeof clothesUpdates)[number] }
    | { kind: 'movement'; payload: StockMovement };

  const allOps: BatchOp[] = [
    ...clothesUpdates.map((c) => ({ kind: 'cloth' as const, payload: c })),
    ...stockMovementsToCreate.map((m) => ({ kind: 'movement' as const, payload: m })),
  ];

  if (allOps.length === 0) return;

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < allOps.length; i += CHUNK_SIZE) {
      const slice = allOps.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of slice) {
        if (op.kind === 'cloth') {
          const clothRef = doc(db, 'clothes', op.payload.id);
          const updateData: Record<string, any> = {
            stock: op.payload.stock,
            sizes: op.payload.sizes,
          };
          if (op.payload.clearSizeStock) {
            updateData.sizeStock = deleteField();
          } else if (op.payload.sizeStock) {
            updateData.sizeStock = op.payload.sizeStock;
          }
          batch.update(clothRef, updateData);
        } else {
          const movRef = doc(db, 'stock_movements', op.payload.id);
          batch.set(
            movRef,
            sanitizeForFirestore({
              ...op.payload,
              boutiqueId: op.payload.boutiqueId || boutiqueId,
            })
          );
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory_diagnostic/${boutiqueId}`);
  }
};

/**
 * ATOMIC SALE EXECUTION:
 * Writes Order + Deducts Product Stock + Updates Client + Records Transaction(s)
 * inside a SINGLE atomic Firestore writeBatch (all-or-nothing, zero partial drift).
 */
export const executeOrderSaleTransaction = async (params: {
  order: Order;
  cartItems: OrderItem[];
  boutiqueId: string;
  transactionRecord?: Transaction;
  transactionRecords?: Transaction[];
  clientRecord?: Client;
  stockMovements?: StockMovement[];
}): Promise<void> => {
  if (!auth.currentUser) return;
  const {
    order,
    cartItems,
    boutiqueId,
    transactionRecord,
    transactionRecords,
    clientRecord,
    stockMovements = [],
  } = params;

  const effectiveBoutiqueId = (boutiqueId || order.boutiqueId || '').trim();
  if (!effectiveBoutiqueId) {
    throw new Error('Boutique active manquante pour enregistrer cette vente.');
  }

  const recordsToWrite =
    transactionRecords && transactionRecords.length > 0
      ? transactionRecords
      : transactionRecord
      ? [transactionRecord]
      : [];

  try {
    // 1. Pre-read existing catalog docs so stock & sizeStock updates are computed safely before commit
    const qtyByCloth = new Map<string, { totalQty: number; bySize: Record<string, number> }>();
    for (const item of cartItems) {
      if (!item.clothingId || item.quantity <= 0) continue;
      const entry = qtyByCloth.get(item.clothingId) || { totalQty: 0, bySize: {} };
      entry.totalQty += item.quantity;
      const sz = item.size || 'Unique';
      entry.bySize[sz] = (entry.bySize[sz] || 0) + item.quantity;
      qtyByCloth.set(item.clothingId, entry);
    }

    const stockUpdates: Array<{
      ref: ReturnType<typeof doc>;
      updateData: Record<string, any>;
    }> = [];

    for (const [clothingId, entry] of qtyByCloth.entries()) {
      const clothRef = doc(db, 'clothes', clothingId);
      const clothSnap = await getDoc(clothRef);
      if (!clothSnap.exists()) continue;

      const data = clothSnap.data() as Record<string, any>;
      const currentStock = typeof data.stock === 'number' ? data.stock : 0;
      const updateData: Record<string, any> = {
        stock: Math.max(0, currentStock - entry.totalQty),
      };

      if (data.sizeStock && typeof data.sizeStock === 'object') {
        const nextSizeStock: Record<string, number> = { ...data.sizeStock };
        let touched = false;
        for (const [sz, qty] of Object.entries(entry.bySize)) {
          if (typeof nextSizeStock[sz] === 'number') {
            nextSizeStock[sz] = Math.max(0, nextSizeStock[sz] - qty);
            touched = true;
          }
        }
        if (touched) {
          updateData.sizeStock = nextSizeStock;
        }
      }

      if (!data.boutiqueId && effectiveBoutiqueId) {
        updateData.boutiqueId = effectiveBoutiqueId;
      }

      stockUpdates.push({ ref: clothRef, updateData });
    }

    // 2. Commit Order + Stock + Client + Transactions in a SINGLE atomic batch
    const batch = writeBatch(db);

    const orderRef = doc(db, 'orders', order.id);
    const cleanOrderData: Record<string, any> = {
      ...order,
      boutiqueId: effectiveBoutiqueId,
    };
    batch.set(orderRef, sanitizeForFirestore(cleanOrderData));

    for (const su of stockUpdates) {
      batch.update(su.ref, su.updateData);
    }

    if (clientRecord) {
      const clientRef = doc(db, 'clients', clientRecord.id);
      const cleanClientData: Record<string, any> = {
        ...clientRecord,
        boutiqueId: effectiveBoutiqueId,
      };
      batch.set(clientRef, sanitizeForFirestore(cleanClientData), { merge: true });
    }

    for (const trx of recordsToWrite) {
      const trxRef = doc(db, 'transactions', trx.id);
      const cleanTrxData: Record<string, any> = {
        ...trx,
        boutiqueId: effectiveBoutiqueId,
      };
      batch.set(trxRef, sanitizeForFirestore(cleanTrxData));
    }

    for (const mov of stockMovements) {
      const movRef = doc(db, 'stock_movements', mov.id);
      batch.set(
        movRef,
        sanitizeForFirestore({
          ...mov,
          boutiqueId: effectiveBoutiqueId,
        })
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
};

/**
 * Batch delete orphaned/obsolete transactions or write missing settled-order transactions atomically.
 */
export const reconcileTransactionsBatchInFirestore = async (params: {
  boutiqueId: string;
  transactionIdsToDelete?: string[];
  transactionsToCreate?: Transaction[];
  ordersToCreate?: Order[];
}): Promise<void> => {
  if (!auth.currentUser) return;
  const {
    boutiqueId,
    transactionIdsToDelete = [],
    transactionsToCreate = [],
    ordersToCreate = [],
  } = params;

  try {
    const batch = writeBatch(db);
    for (const trxId of Array.from(new Set(transactionIdsToDelete.filter(Boolean)))) {
      batch.delete(doc(db, 'transactions', trxId));
    }
    for (const trx of transactionsToCreate) {
      batch.set(
        doc(db, 'transactions', trx.id),
        sanitizeForFirestore({ ...trx, ...(boutiqueId ? { boutiqueId } : {}) })
      );
    }
    for (const ord of ordersToCreate) {
      batch.set(
        doc(db, 'orders', ord.id),
        sanitizeForFirestore({ ...ord, ...(boutiqueId ? { boutiqueId } : {}) })
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reconcile/${boutiqueId}`);
  }
};

/**
 * Mark order as delivered and paid in Firestore with atomic transaction leg(s)
 */
export const settleOrderInFirestore = async (params: {
  orderId: string;
  deliveredAt: string;
  driverName?: string;
  paymentMethod: OrderPaymentMethod;
  payments?: PaymentSplit[];
  cashSessionId?: string;
  transactionRecord?: Transaction;
  transactionRecords?: Transaction[];
  boutiqueId: string;
}): Promise<void> => {
  if (!auth.currentUser) return;
  const {
    orderId,
    deliveredAt,
    driverName,
    paymentMethod,
    payments,
    cashSessionId,
    transactionRecord,
    transactionRecords,
    boutiqueId,
  } = params;

  const recordsToWrite =
    transactionRecords && transactionRecords.length > 0
      ? transactionRecords
      : transactionRecord
      ? [transactionRecord]
      : [];

  try {
    const batch = writeBatch(db);

    const orderRef = doc(db, 'orders', orderId);
    batch.update(
      orderRef,
      sanitizeForFirestore({
        status: 'livre_paye',
        paymentStatus: 'solde',
        paymentMethod,
        ...(payments && payments.length > 0 ? { payments } : {}),
        ...(cashSessionId ? { cashSessionId } : {}),
        deliveredAt: deliveredAt || new Date().toISOString(),
        ...(driverName ? { deliveryDriverName: driverName } : {}),
      })
    );

    for (const trx of recordsToWrite) {
      const trxRef = doc(db, 'transactions', trx.id);
      batch.set(trxRef, sanitizeForFirestore({ ...trx, boutiqueId }));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
};

/**
 * Direct partial update of an Order document in Firestore (used for cancellation & metadata updates).
 */
export const updateOrderInFirestore = async (
  orderId: string,
  updates: Partial<Order>,
  fieldsToClear?: Array<'discount' | 'deliveryDriverId' | 'deliveryDriverName'>
): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const orderRef = doc(db, 'orders', orderId);
    const payload: Record<string, any> = sanitizeForFirestore(updates);
    if (fieldsToClear && fieldsToClear.length > 0) {
      for (const field of fieldsToClear) {
        payload[field] = deleteField();
      }
    }
    await setDoc(orderRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
};

export interface OrderStockDelta {
  clothingId: string;
  /** Positive = consume additional stock; Negative = restore stock back to boutique */
  totalQtyDelta: number;
  /** Per-size deltas (same sign convention: positive = consume, negative = restore) */
  sizeDeltas: Record<string, number>;
}

/**
 * Atomically persist a full Order modification along with stock deltas, accounting transaction
 * reconciliation, and optional client CRM record updates.
 * Note: Safely skips deleted clothing documents when applying stock deltas.
 */
export const updateOrderWithReconciliationInFirestore = async (params: {
  order: Order;
  clearDiscount?: boolean;
  boutiqueId: string;
  stockDeltas: OrderStockDelta[];
  transactionIdsToDelete: string[];
  transactionRecordsToWrite: Transaction[];
  clientRecordsToSave?: Client[];
  stockMovements?: StockMovement[];
}): Promise<void> => {
  if (!auth.currentUser) return;
  const {
    order,
    clearDiscount,
    boutiqueId,
    stockDeltas,
    transactionIdsToDelete,
    transactionRecordsToWrite,
    clientRecordsToSave = [],
    stockMovements = [],
  } = params;

  try {
    // 1. Pre-read existing clothing docs so we safely compute exact stock & skip deleted items
    const clothUpdates: Array<{
      ref: ReturnType<typeof doc>;
      nextStock: number;
      nextSizeStock?: Record<string, number>;
    }> = [];

    for (const delta of stockDeltas) {
      if (
        delta.totalQtyDelta === 0 &&
        Object.values(delta.sizeDeltas).every((v) => v === 0)
      ) {
        continue;
      }
      const clothRef = doc(db, 'clothes', delta.clothingId);
      const clothSnap = await getDoc(clothRef);
      if (!clothSnap.exists()) continue;

      const data = clothSnap.data() as Record<string, any>;
      const currentStock = Number(data.stock || 0);
      const nextStock = Math.max(0, currentStock - delta.totalQtyDelta);

      let nextSizeStock: Record<string, number> | undefined;
      if (data.sizeStock && typeof data.sizeStock === 'object') {
        const updatedSizes: Record<string, number> = { ...data.sizeStock };
        let touched = false;
        for (const [sz, qtyDelta] of Object.entries(delta.sizeDeltas)) {
          if (qtyDelta !== 0 && typeof updatedSizes[sz] === 'number') {
            updatedSizes[sz] = Math.max(0, updatedSizes[sz] - qtyDelta);
            touched = true;
          }
        }
        if (touched) {
          nextSizeStock = updatedSizes;
        }
      }

      clothUpdates.push({ ref: clothRef, nextStock, nextSizeStock });
    }

    // 2. Single atomic WriteBatch for order + clothes + transactions + clients
    const batch = writeBatch(db);

    const orderRef = doc(db, 'orders', order.id);
    const orderPayload: Record<string, any> = sanitizeForFirestore({
      ...order,
      ...(boutiqueId ? { boutiqueId } : {}),
    });
    if (clearDiscount) {
      orderPayload.discount = deleteField();
    }
    batch.set(orderRef, orderPayload, { merge: true });

    for (const cu of clothUpdates) {
      if (cu.nextSizeStock) {
        batch.update(cu.ref, { stock: cu.nextStock, sizeStock: cu.nextSizeStock });
      } else {
        batch.update(cu.ref, { stock: cu.nextStock });
      }
    }

    const uniqueDeleteIds = Array.from(new Set(transactionIdsToDelete.filter(Boolean)));
    for (const trxId of uniqueDeleteIds) {
      batch.delete(doc(db, 'transactions', trxId));
    }

    for (const trx of transactionRecordsToWrite) {
      const trxRef = doc(db, 'transactions', trx.id);
      batch.set(
        trxRef,
        sanitizeForFirestore({
          ...trx,
          ...(boutiqueId ? { boutiqueId } : {}),
        })
      );
    }

    for (const clientRec of clientRecordsToSave) {
      const clientRef = doc(db, 'clients', clientRec.id);
      batch.set(
        clientRef,
        sanitizeForFirestore({
          ...clientRec,
          ...(boutiqueId ? { boutiqueId } : {}),
        }),
        { merge: true }
      );
    }

    for (const mov of stockMovements) {
      const movRef = doc(db, 'stock_movements', mov.id);
      batch.set(
        movRef,
        sanitizeForFirestore({
          ...mov,
          ...(boutiqueId ? { boutiqueId } : {}),
        })
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
};

/**
 * Permanently delete an order and all its linked accounting transactions in Cloud Firestore,
 * restoring boutique stock (when shouldRestock is true) and updating client CRM stats.
 */
export const deleteOrderPermanentlyInFirestore = async (params: {
  order: Order;
  boutiqueId: string;
  linkedTransactionIds: string[];
  shouldRestock: boolean;
  updatedClientRecord?: Client;
  stockMovements?: StockMovement[];
}): Promise<{ deletedTransactionIds: string[] }> => {
  if (!auth.currentUser) {
    return { deletedTransactionIds: Array.from(new Set(params.linkedTransactionIds)) };
  }

  const {
    order,
    boutiqueId,
    linkedTransactionIds,
    shouldRestock,
    updatedClientRecord,
    stockMovements = [],
  } = params;

  try {
    // 1. Collect all linked transaction IDs (local + server query fallback so no leg is orphaned)
    const trxIdsSet = new Set<string>(linkedTransactionIds.filter(Boolean));
    if (boutiqueId) {
      try {
        const trxQuery = query(
          collection(db, 'transactions'),
          where('boutiqueId', '==', boutiqueId),
          where('orderId', '==', order.id)
        );
        const trxSnaps = await getDocs(trxQuery);
        trxSnaps.forEach((snap) => trxIdsSet.add(snap.id));
      } catch (qErr) {
        console.warn('⚡ [Delete Order] Note requête transactions liées:', qErr);
      }
    }

    // 2. Pre-read clothes documents to restore stock safely (skip deleted items)
    const restockUpdates: Array<{
      ref: ReturnType<typeof doc>;
      nextStock: number;
      nextSizeStock?: Record<string, number>;
    }> = [];

    if (shouldRestock && order.items.length > 0) {
      const grouped = new Map<string, { total: number; sizes: Record<string, number> }>();
      for (const item of order.items) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (!item.clothingId || qty === 0) continue;
        const entry = grouped.get(item.clothingId) || { total: 0, sizes: {} };
        entry.total += qty;
        const sz = item.size || 'Unique';
        entry.sizes[sz] = (entry.sizes[sz] || 0) + qty;
        grouped.set(item.clothingId, entry);
      }

      for (const [clothingId, entry] of grouped.entries()) {
        const clothRef = doc(db, 'clothes', clothingId);
        const clothSnap = await getDoc(clothRef);
        if (!clothSnap.exists()) continue;

        const data = clothSnap.data() as Record<string, any>;
        const nextStock = Math.max(0, Number(data.stock || 0) + entry.total);

        let nextSizeStock: Record<string, number> | undefined;
        if (data.sizeStock && typeof data.sizeStock === 'object') {
          const updatedSizes: Record<string, number> = { ...data.sizeStock };
          let touched = false;
          for (const [sz, qty] of Object.entries(entry.sizes)) {
            if (typeof updatedSizes[sz] === 'number') {
              updatedSizes[sz] = Math.max(0, updatedSizes[sz] + qty);
              touched = true;
            }
          }
          if (touched) {
            nextSizeStock = updatedSizes;
          }
        }

        restockUpdates.push({ ref: clothRef, nextStock, nextSizeStock });
      }
    }

    // 3. Single atomic WriteBatch: delete order + delete linked transactions + restock + update CRM
    const batch = writeBatch(db);
    batch.delete(doc(db, 'orders', order.id));

    const deletedTransactionIds = Array.from(trxIdsSet);
    for (const trxId of deletedTransactionIds) {
      batch.delete(doc(db, 'transactions', trxId));
    }

    for (const ru of restockUpdates) {
      if (ru.nextSizeStock) {
        batch.update(ru.ref, { stock: ru.nextStock, sizeStock: ru.nextSizeStock });
      } else {
        batch.update(ru.ref, { stock: ru.nextStock });
      }
    }

    if (updatedClientRecord) {
      batch.set(
        doc(db, 'clients', updatedClientRecord.id),
        sanitizeForFirestore({
          ...updatedClientRecord,
          ...(boutiqueId ? { boutiqueId } : {}),
        }),
        { merge: true }
      );
    }

    for (const mov of stockMovements) {
      batch.set(
        doc(db, 'stock_movements', mov.id),
        sanitizeForFirestore({
          ...mov,
          ...(boutiqueId ? { boutiqueId } : {}),
        })
      );
    }

    await batch.commit();
    return { deletedTransactionIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `orders/${order.id}`);
    throw error;
  }
};

/**
 * Save or update a client in Firestore
 */
export const saveClientToFirestore = async (client: Client): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'clients', client.id);
    await setDoc(docRef, sanitizeForFirestore(client), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clients/${client.id}`);
  }
};

/**
 * Delete a client from Firestore
 */
export const deleteClientFromFirestore = async (clientId: string): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'clients', clientId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clients/${clientId}`);
  }
};

/**
 * Save a Transaction / Expense to Firestore
 */
export const saveTransactionToFirestore = async (transaction: Transaction): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'transactions', transaction.id);
    await setDoc(docRef, sanitizeForFirestore(transaction), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${transaction.id}`);
  }
};

/**
 * Delete a Transaction / Expense from Firestore
 */
export const deleteTransactionFromFirestore = async (transactionId: string): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'transactions', transactionId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${transactionId}`);
  }
};

/**
 * Save Cash Register Closing to Firestore
 */
export const saveCashClosingToFirestore = async (closing: CashRegisterClosing): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'cash_closings', closing.id);
    await setDoc(docRef, sanitizeForFirestore(closing), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cash_closings/${closing.id}`);
  }
};

/**
 * Save / Open a Cash Register Session in Firestore
 */
export const saveCashSessionToFirestore = async (session: CashRegisterSession): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'cash_sessions', session.id);
    await setDoc(docRef, sanitizeForFirestore(session), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cash_sessions/${session.id}`);
  }
};

/**
 * Atomically close an active Cash Register Session and write its Ticket Z closing document
 */
export const closeCashSessionWithTicketZ = async (
  sessionId: string,
  closing: CashRegisterClosing,
  closedSessionUpdates: Partial<CashRegisterSession>
): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    const closingRef = doc(db, 'cash_closings', closing.id);
    batch.set(closingRef, sanitizeForFirestore(closing));

    const sessionRef = doc(db, 'cash_sessions', sessionId);
    batch.set(sessionRef, sanitizeForFirestore(closedSessionUpdates), { merge: true });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cash_sessions/${sessionId}`);
  }
};

/**
 * Save Audit Log to Firestore
 */
export const saveAuditLogToFirestore = async (log: AuditLog): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'audit_logs', log.id);
    await setDoc(docRef, sanitizeForFirestore(log), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `audit_logs/${log.id}`);
  }
};

/**
 * Save or update a StoreMember in Firestore (top-level store_members + /boutiques/{storeId}/members/{userId})
 */
export const saveStoreMemberToFirestore = async (member: StoreMember): Promise<void> => {
  if (!auth.currentUser || !member.storeId) return;
  try {
    const docRef = doc(db, 'store_members', member.id);
    await setDoc(docRef, sanitizeForFirestore(member), { merge: true });
    if (member.userId) {
      const subDocRef = doc(db, 'boutiques', member.storeId, 'members', member.userId);
      await setDoc(subDocRef, sanitizeForFirestore(member), { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `store_members/${member.id}`);
  }
};

/**
 * Remove a StoreMember from Firestore (top-level + /boutiques/{storeId}/members/{userId})
 */
export const deleteStoreMemberFromFirestore = async (member: StoreMember): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'store_members', member.id));
    if (member.storeId && member.userId) {
      await deleteDoc(doc(db, 'boutiques', member.storeId, 'members', member.userId)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `store_members/${member.id}`);
  }
};

/**
 * Save a StoreInvitation + its non-PII /invitation_codes/{code} lookup doc atomically
 */
export const saveInvitationToFirestore = async (invitation: StoreInvitation): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error(
      "Session Firebase inactive. Veuillez vous reconnecter avant de générer un code d'invitation."
    );
  }
  const cleanCode = invitation.token ? normalizeInvitationCode(invitation.token) : '';
  const normalizedInvitation: StoreInvitation = cleanCode
    ? { ...invitation, token: cleanCode }
    : invitation;

  try {
    const batch = writeBatch(db);
    const docRef = doc(db, 'store_invitations', normalizedInvitation.id);
    batch.set(docRef, sanitizeForFirestore(normalizedInvitation), { merge: true });

    if (cleanCode && normalizedInvitation.status === 'pending') {
      const codeRef = doc(db, 'invitation_codes', cleanCode);
      const lookupDoc: InvitationCodeLookup = {
        code: cleanCode,
        invitationId: normalizedInvitation.id,
        storeId: normalizedInvitation.storeId,
        storeName: (normalizedInvitation.storeName || '').slice(0, 120),
        role: normalizedInvitation.role,
        status: 'pending',
        expiresAt: normalizedInvitation.expiresAt,
      };
      batch.set(codeRef, lookupDoc);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `store_invitations/${normalizedInvitation.id}`);
  }
};

/**
 * Backfill helper: guarantees that an existing pending StoreInvitation has its
 * matching non-PII /invitation_codes/{code} lookup document in Firestore.
 */
export const ensureInvitationCodeLookupExists = async (
  invitation: StoreInvitation
): Promise<boolean> => {
  if (!auth.currentUser || !invitation?.id || !invitation?.token) return false;
  if (invitation.status !== 'pending') return false;
  if (['owner', 'superadmin', 'platform_admin'].includes(invitation.role)) return false;

  const cleanCode = normalizeInvitationCode(invitation.token);
  if (!cleanCode || cleanCode.length < 4 || !/^[A-Z0-9_\-\.]+$/.test(cleanCode)) {
    return false;
  }

  try {
    const codeRef = doc(db, 'invitation_codes', cleanCode);
    const snap = await getDoc(codeRef);
    if (snap.exists()) return true;

    const lookupDoc: InvitationCodeLookup = {
      code: cleanCode,
      invitationId: invitation.id,
      storeId: invitation.storeId,
      storeName: (invitation.storeName || '').slice(0, 120),
      role: invitation.role,
      status: 'pending',
      expiresAt: invitation.expiresAt,
    };
    await setDoc(codeRef, lookupDoc);
    return true;
  } catch (err) {
    console.warn('[Firestore] Backfill invitation_codes notice:', err);
    return false;
  }
};

/**
 * Delete a StoreInvitation and its associated /invitation_codes/{code} lookup doc
 */
export const deleteInvitationFromFirestore = async (
  invitationId: string,
  token?: string
): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'store_invitations', invitationId));
    if (token) {
      const cleanCode = normalizeInvitationCode(token);
      if (cleanCode) {
        batch.delete(doc(db, 'invitation_codes', cleanCode));
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `store_invitations/${invitationId}`);
  }
};

/**
 * Get non-PII InvitationCodeLookup by exact code (no list enumeration allowed).
 * Retries normalized candidates (e.g. missing dash or MF- prefix) and refreshes
 * the auth token once if a newly created user hits a transient permission-denied.
 */
export const lookupInvitationCodeFromFirestore = async (
  rawCode: string,
  options?: { throwOnTransportError?: boolean }
): Promise<InvitationCodeLookup | null> => {
  if (!auth.currentUser) {
    if (options?.throwOnTransportError) {
      throw new Error('Authentification Firebase requise pour vérifier le code.');
    }
    return null;
  }
  const candidates = getInvitationCodeCandidates(rawCode);
  if (candidates.length === 0) return null;

  let lastFatalError: any = null;
  for (const candidate of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const snap = await getDoc(doc(db, 'invitation_codes', candidate));
        if (snap.exists()) {
          return { ...(snap.data() as InvitationCodeLookup), code: snap.id };
        }
        break; // Cleanly confirmed missing for this candidate ID
      } catch (error: any) {
        const errCode = String(error?.code || '');
        const errMsg = String(error?.message || '').toLowerCase();
        const isTransient =
          errCode === 'permission-denied' ||
          errCode === 'unavailable' ||
          errMsg.includes('permission') ||
          errMsg.includes('offline') ||
          errMsg.includes('unavailable');

        if (attempt === 0 && isTransient && auth.currentUser) {
          try {
            await auth.currentUser.getIdToken(true);
          } catch {}
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        lastFatalError = error;
        console.warn(`[Firestore] Lookup invitation code (${candidate}) notice:`, error);
        break;
      }
    }
  }

  if (lastFatalError && options?.throwOnTransportError) {
    throw lastFatalError;
  }
  return null;
};

/**
 * Subscribe in real time to an invitation code status (so employee sees approval/rejection live)
 */
export const subscribeToInvitationCode = (
  rawCode: string,
  onUpdate: (lookup: InvitationCodeLookup | null) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  if (!auth.currentUser) return () => {};
  const cleanCode = normalizeInvitationCode(rawCode);
  if (!cleanCode) return () => {};
  try {
    return onSnapshot(
      doc(db, 'invitation_codes', cleanCode),
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate({ ...(snap.data() as InvitationCodeLookup), code: snap.id });
      },
      (err) => {
        if (!auth.currentUser) return;
        console.warn('[Firestore] Invitation code listener notice:', err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[Firestore] Failed to subscribe invitation code:', err);
    return () => {};
  }
};

/**
 * Atomically submits an employee's join request for a pending invitation code.
 * Updates both /invitation_codes/{code} and /store_invitations/{invitationId} in one batch
 * so Firestore rules can verify getAfter proof without granting membership yet.
 */
export const submitInvitationJoinRequestAtomic = async (params: {
  code: string;
  invitationId: string;
  requestedByUserId: string;
  requestedByName: string;
  requestedByEmail: string;
  requestedByPhone: string;
  requestedAt: string;
}): Promise<void> => {
  if (!auth.currentUser) throw new Error('Vous devez être connecté pour envoyer cette demande.');
  const cleanCode = normalizeInvitationCode(params.code);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invitation_codes', cleanCode), {
      status: 'awaiting_approval',
      requestedByUserId: params.requestedByUserId,
      requestedAt: params.requestedAt,
    });
    batch.update(doc(db, 'store_invitations', params.invitationId), {
      status: 'awaiting_approval',
      requestedByUserId: params.requestedByUserId,
      requestedByName: (params.requestedByName || '').slice(0, 120),
      requestedByEmail: (params.requestedByEmail || '').slice(0, 150),
      requestedByPhone: (params.requestedByPhone || '').slice(0, 50),
      requestedAt: params.requestedAt,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invitation_codes/${cleanCode}`);
  }
};

/**
 * Owner/Admin approves an awaiting_approval invitation atomically:
 * creates StoreMember in /store_members + /boutiques/{storeId}/members/{uid}
 * and marks both invitation docs as accepted.
 */
export const approveInvitationAtomic = async (
  invitation: StoreInvitation,
  member: StoreMember,
  approvedBy: string,
  approvedAt: string
): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'store_members', member.id), sanitizeForFirestore(member), { merge: true });
    if (member.userId) {
      batch.set(
        doc(db, 'boutiques', member.storeId, 'members', member.userId),
        sanitizeForFirestore(member),
        { merge: true }
      );
    }
    batch.update(doc(db, 'store_invitations', invitation.id), {
      status: 'accepted',
      approvedAt,
      approvedBy: approvedBy.slice(0, 120),
    });
    if (invitation.token) {
      const cleanCode = normalizeInvitationCode(invitation.token);
      batch.update(doc(db, 'invitation_codes', cleanCode), {
        status: 'accepted',
        approvedAt,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `store_invitations/${invitation.id}`);
  }
};

/**
 * Owner/Admin rejects an awaiting_approval invitation atomically.
 */
export const rejectInvitationAtomic = async (
  invitation: StoreInvitation,
  rejectedBy: string,
  rejectedAt: string
): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'store_invitations', invitation.id), {
      status: 'rejected',
      rejectedAt,
      rejectedBy: rejectedBy.slice(0, 120),
    });
    if (invitation.token) {
      const cleanCode = normalizeInvitationCode(invitation.token);
      batch.update(doc(db, 'invitation_codes', cleanCode), {
        status: 'rejected',
        rejectedAt,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `store_invitations/${invitation.id}`);
  }
};

/**
 * Find pending invitation by token for current user (legacy email fallback + new code lookup)
 */
export const findInvitationByTokenFromFirestore = async (
  token: string,
  userEmail?: string | null
): Promise<StoreInvitation | null> => {
  if (!auth.currentUser) return null;
  const cleanCode = normalizeInvitationCode(token);
  try {
    const codeLookup = await lookupInvitationCodeFromFirestore(token);
    if (codeLookup?.invitationId) {
      const invSnap = await getDoc(doc(db, 'store_invitations', codeLookup.invitationId));
      if (invSnap.exists()) {
        return { ...(invSnap.data() as StoreInvitation), id: invSnap.id };
      }
    }
    const invCol = collection(db, 'store_invitations');
    const cleanEmail = (userEmail || auth.currentUser.email || '').trim().toLowerCase();
    if (!cleanEmail) return null;
    const snap = await getDocs(query(invCol, where('email', '==', cleanEmail)));
    for (const d of snap.docs) {
      const inv = { ...(d.data() as StoreInvitation), id: d.id };
      if (inv.token.toUpperCase() === cleanCode && inv.status === 'pending') {
        return inv;
      }
    }
    return null;
  } catch (error) {
    console.warn('[Firestore] Lookup invitation by token notice:', error);
    return null;
  }
};

/**
 * Save User Profile to Firestore
 */
export const saveUserProfileToFirestore = async (user: UserAccount): Promise<void> => {
  if (!auth.currentUser) return;
  try {
    const docRef = doc(db, 'users', user.id);
    await setDoc(docRef, sanitizeForFirestore(user), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}`);
  }
};

/**
 * Get User Profile from Firestore
 */
export const getUserProfileFromFirestore = async (userId: string): Promise<UserAccount | null> => {
  if (!auth.currentUser) return null;
  try {
    const docRef = doc(db, 'users', userId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${userId}`);
    return null;
  }
};

/**
 * Delete User Profile from Firestore (Super Admin only)
 * Cleans by user ID and optionally purges any document matching this email
 */
export const deleteUserProfileFromFirestore = async (userId: string, email?: string): Promise<void> => {
  try {
    if (userId) {
      const docRef = doc(db, 'users', userId);
      await deleteDoc(docRef);
    }
    if (email) {
      const cleanEmail = email.trim().toLowerCase();
      const usersCol = collection(db, 'users');
      const q = query(usersCol, where('email', '==', cleanEmail));
      const snaps = await getDocs(q);
      for (const d of snaps.docs) {
        await deleteDoc(d.ref);
      }
    }
  } catch (error) {
    console.warn('[Firestore] Notice suppression profil utilisateur:', error);
  }
};

/**
 * Delete Boutique from Firestore (Super Admin only)
 * Purges boutique document, any boutique matching ownerEmail, and all operational sub-records
 */
export const deleteBoutiqueFromFirestore = async (boutiqueId: string, ownerEmail?: string): Promise<void> => {
  try {
    const docRef = doc(db, 'boutiques', boutiqueId);
    await deleteDoc(docRef);

    if (ownerEmail) {
      const cleanEmail = ownerEmail.trim().toLowerCase();
      const boutiquesCol = collection(db, 'boutiques');
      const q = query(boutiquesCol, where('ownerEmail', '==', cleanEmail));
      const snaps = await getDocs(q);
      for (const d of snaps.docs) {
        if (d.id === boutiqueId) {
          await deleteDoc(d.ref);
        }
      }
    }

    // Clean orphaned collections in Firestore for this boutique
    const collectionsToClean = [
      'clothes',
      'orders',
      'clients',
      'transactions',
      'cash_closings',
      'cash_sessions',
      'audit_logs',
    ];
    for (const colName of collectionsToClean) {
      try {
        const colRef = collection(db, colName);
        const fieldName =
          colName === 'cash_closings' || colName === 'cash_sessions' ? 'storeId' : 'boutiqueId';
        const q = query(colRef, where(fieldName, '==', boutiqueId));
        const snaps = await getDocs(q);
        for (const d of snaps.docs) {
          await deleteDoc(d.ref);
        }
      } catch {}
    }

    for (const colName of ['store_members', 'store_invitations', 'store_categories']) {
      try {
        const colRef = collection(db, colName);
        const q = query(colRef, where('storeId', '==', boutiqueId));
        const snaps = await getDocs(q);
        for (const d of snaps.docs) {
          await deleteDoc(d.ref);
        }
      } catch {}
    }
  } catch (error) {
    console.warn('[Firestore] Notice suppression boutique et données associées:', error);
  }
};

/**
 * Verify live sync and connectivity with Cloud Firestore Database
 */
export const verifyFirestoreSyncConnection = async (): Promise<{
  connected: boolean;
  databaseId: string;
  latencyMs: number;
  message: string;
  timestamp: string;
  counts: {
    boutiques: number;
    users: number;
    clothes: number;
    orders: number;
  };
}> => {
  const start = Date.now();
  const dbId = 'ai-studio-modaflowsaasgest-5c9fe6ee-c4ba-4e34-90ae-4395762a5e6e';
  try {
    // 1. Ping connection test
    await getDocFromServer(doc(db, 'test', 'connection'));
    const latencyMs = Date.now() - start;

    let boutiquesCount = 0;
    let usersCount = 0;
    let clothesCount = 0;
    let ordersCount = 0;

    if (auth.currentUser) {
      const isSuper = (auth.currentUser.email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
      if (isSuper) {
        try {
          const btqSnap = await getDocs(collection(db, 'boutiques'));
          boutiquesCount = btqSnap.size;
        } catch {}
        try {
          const usersSnap = await getDocs(collection(db, 'users'));
          usersCount = usersSnap.size;
        } catch {}
        try {
          const clothesSnap = await getDocs(collection(db, 'clothes'));
          clothesCount = clothesSnap.size;
        } catch {}
        try {
          const ordersSnap = await getDocs(collection(db, 'orders'));
          ordersCount = ordersSnap.size;
        } catch {}
      } else {
        try {
          const myBtqs = await findBoutiquesByEmailOrId(auth.currentUser.email || '', auth.currentUser.uid);
          boutiquesCount = myBtqs.length;
          usersCount = 1;
          for (const b of myBtqs) {
            try {
              const cSnap = await getDocs(query(collection(db, 'clothes'), where('boutiqueId', '==', b.id)));
              clothesCount += cSnap.size;
            } catch {}
            try {
              const oSnap = await getDocs(query(collection(db, 'orders'), where('boutiqueId', '==', b.id)));
              ordersCount += oSnap.size;
            } catch {}
          }
        } catch {}
      }
    }

    return {
      connected: true,
      databaseId: dbId,
      latencyMs,
      message: `Synchronisation Cloud Firestore validée avec succès (${latencyMs} ms). La base est active et connectée au SaaS.`,
      timestamp: new Date().toLocaleTimeString('fr-FR'),
      counts: {
        boutiques: boutiquesCount,
        users: usersCount,
        clothes: clothesCount,
        orders: ordersCount,
      },
    };
  } catch (err: any) {
    const latencyMs = Date.now() - start;
    return {
      connected: false,
      databaseId: dbId,
      latencyMs,
      message: `Vérification Firestore : ${err?.message || 'Connexion instable ou hors-ligne'}`,
      timestamp: new Date().toLocaleTimeString('fr-FR'),
      counts: {
        boutiques: 0,
        users: 0,
        clothes: 0,
        orders: 0,
      },
    };
  }
};
