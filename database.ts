import { UserBetHistoryItem } from './types';
import { INITIAL_BALANCE } from './constants';

// Internal State for Session
let currentUserId: string | null = localStorage.getItem('blueone_active_session');

// Helper to generate keys specific to the current user
const getKey = (baseKey: string) => {
  if (!currentUserId) return `guest_${baseKey}`;
  return `user_${currentUserId.trim()}_${baseKey}`;
};

const DB_KEYS = {
  BALANCE: 'blueone_balance',
  HISTORY: 'blueone_history',
  PHONE: 'blueone_phone', 
};

// Simulate Network Delay
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const migrateLegacyData = (cleanId: string) => {
  if (!cleanId) return;
  const cleanBalanceKey = `user_${cleanId}_${DB_KEYS.BALANCE}`;
  const currentCleanValue = localStorage.getItem(cleanBalanceKey);
  
  // Only migrate if the current balance is the default or doesn't exist
  const shouldMigrate = currentCleanValue === null;

  if (!shouldMigrate) return;

  try {
      const length = localStorage.length;
      for (let i = 0; i < length; i++) {
        const key = localStorage.key(i);
        
        if (key && (key.includes('aviator') || key.startsWith('user_'))) {
          if (key.includes(cleanId) && key.endsWith('balance')) {
             const legacyBalance = localStorage.getItem(key);
             if (legacyBalance !== null) {
                localStorage.setItem(cleanBalanceKey, legacyBalance);
                break;
             }
          }
        }
      }
  } catch (e) {
      console.warn("Migration error:", e);
  }
};

export const db = {
  // --- AUTHENTICATION ---
  
  hasSession: (): boolean => {
    return !!currentUserId;
  },

  login: async (phoneNumber: string): Promise<void> => {
    await delay(400);
    // Keep the zero and all digits, treat as string ID
    const normalizedId = phoneNumber.trim().replace(/[^\d+]/g, ''); 
    
    migrateLegacyData(normalizedId);

    currentUserId = normalizedId;
    localStorage.setItem('blueone_active_session', normalizedId);
    
    const currentWalletPhone = localStorage.getItem(getKey(DB_KEYS.PHONE));
    if (!currentWalletPhone) {
        localStorage.setItem(getKey(DB_KEYS.PHONE), normalizedId);
    }
  },

  logout: async (): Promise<void> => {
    await delay(300);
    currentUserId = null;
    localStorage.removeItem('blueone_active_session');
  },

  getCurrentUser: (): string | null => currentUserId,

  // --- USER DATA ---

  getBalance: async (): Promise<number> => {
    if (!currentUserId) return INITIAL_BALANCE;
    const stored = localStorage.getItem(getKey(DB_KEYS.BALANCE));
    if (stored !== null) {
        const val = parseFloat(stored);
        return isNaN(val) ? INITIAL_BALANCE : val;
    }
    return INITIAL_BALANCE;
  },

  updateBalance: async (newBalance: number): Promise<void> => {
    if (!currentUserId) return;
    localStorage.setItem(getKey(DB_KEYS.BALANCE), newBalance.toFixed(2));
  },

  getPhone: (): string | null => {
    if (!currentUserId) return null;
    return localStorage.getItem(getKey(DB_KEYS.PHONE));
  },

  savePhone: (phone: string) => {
    if (!currentUserId) return;
    localStorage.setItem(getKey(DB_KEYS.PHONE), phone);
  },

  // --- TRANSACTIONS ---

  getHistory: async (): Promise<UserBetHistoryItem[]> => {
    if (!currentUserId) return [];
    const stored = localStorage.getItem(getKey(DB_KEYS.HISTORY));
    return stored ? JSON.parse(stored) : [];
  },

  addTransaction: async (item: UserBetHistoryItem): Promise<UserBetHistoryItem[]> => {
    if (!currentUserId) return [];
    const stored = localStorage.getItem(getKey(DB_KEYS.HISTORY));
    const currentHistory: UserBetHistoryItem[] = stored ? JSON.parse(stored) : [];
    const newHistory = [item, ...currentHistory].slice(0, 50);
    localStorage.setItem(getKey(DB_KEYS.HISTORY), JSON.stringify(newHistory));
    return newHistory;
  }
};