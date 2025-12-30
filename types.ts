
export type GameState = 'IDLE' | 'PREPARING' | 'SOARING' | 'FADED';

export interface BlueMission {
  amount: number;
  secured: boolean;
  rateAtSecure: number | null;
  isActive: boolean;
  autoExitAt?: number | null;
}

// Added to satisfy History.tsx
export interface GameHistoryItem {
  id: string;
  crashPoint: number;
  timestamp: number;
}

// Updated terminalRate to crashPoint to match App.tsx usage
export interface FlightRecordItem {
  id: string;
  crashPoint: number;
  timestamp: number;
}

// Added to satisfy UserHistory.tsx and database.ts
export interface UserBetHistoryItem {
  id: string;
  time: string;
  amount: number;
  multiplier: number | null;
  profit: number;
  type: 'GAME' | 'DEPOSIT' | 'WITHDRAW';
}

// Unified with UserBetHistoryItem for consistency
export interface BlueTransaction extends UserBetHistoryItem {}
