
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Header } from './components/Header';
import { GameCanvas } from './components/GameCanvas';
import { Controls } from './components/Controls';
import { History } from './components/History';
import { SettingsModal } from './components/SettingsModal';
import { WalletModal } from './components/WalletModal';
import { UserHistory } from './components/UserHistory';
import { LoginScreen } from './components/LoginScreen';
import { GameState, BlueMission, FlightRecordItem, BlueTransaction } from './types';
import { PREP_TIME_MS, RECORD_LIMIT } from './constants';
import { db } from './database';
import { playSound } from './utils/audio';

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);

  const [vaultBalance, setVaultBalance] = useState<number>(0);
  const [engineState, setEngineState] = useState<GameState>('PREPARING');
  const [blueRate, setBlueRate] = useState<number>(1.00);
  
  const initialMission: BlueMission = { 
    isActive: false, 
    amount: 10, 
    secured: false, 
    rateAtSecure: null,
    autoExitAt: null 
  };
  const [missions, setMissions] = useState<BlueMission[]>([initialMission, initialMission]);

  const [flightHistory, setFlightHistory] = useState<FlightRecordItem[]>([]);
  const [transactionHistory, setTransactionHistory] = useState<BlueTransaction[]>([]);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [autoPilotActive, setAutoPilotActive] = useState<boolean[]>([false, false]);
  const [autoPilotConfigs, setAutoPilotConfigs] = useState<{ amount: number; autoExitAt: number | null }[]>([
      { amount: 10, autoExitAt: null },
      { amount: 10, autoExitAt: null }
  ]);
  
  const skyLimitRef = useRef<number>(0);
  const takeoffTimeRef = useRef<number>(0);
  const frameIdRef = useRef<number>(0);
  const internalStateRef = useRef<GameState>('PREPARING');

  const synchronizeData = async () => {
      try {
        const [fetchedBalance, fetchedHistory] = await Promise.all([
          db.getBalance(),
          db.getHistory()
        ]);
        setVaultBalance(fetchedBalance);
        setTransactionHistory(fetchedHistory as any);
      } catch (error) {
        console.error("Blue One Sync Error:", error);
      }
  };

  useEffect(() => {
    const initSession = async () => {
        if (db.hasSession()) {
            await synchronizeData();
            setIsAuthenticated(true);
        }
        setIsAuthChecking(false);
    };
    initSession();
  }, []);

  const handleAuthSuccess = async () => {
      await synchronizeData();
      setIsAuthenticated(true);
  };

  const handleDeauth = async () => {
      await db.logout();
      setIsAuthenticated(false);
      setVaultBalance(0);
      setTransactionHistory([]);
      cancelAnimationFrame(frameIdRef.current);
      setEngineState('PREPARING');
      setMissions([initialMission, initialMission]);
      setAutoPilotActive([false, false]);
  };

  const syncVault = async (newVal: number) => {
    setVaultBalance(newVal);
    await db.updateBalance(newVal);
  };

  const calcSkyLimit = () => {
    const r = Math.random();
    let limit = 0.99 / (1 - r);
    if (limit < 1.00) limit = 1.00;
    if (limit > 1000) limit = 1000;
    if (Math.random() < 0.03) limit = 1.00;
    return limit;
  };

  const logMissionResult = async (mission: BlueMission, finalRate: number, isFade: boolean) => {
      const now = new Date();
      const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      
      let netProfit = 0;
      let archivedRate = null;

      if (!isFade && mission.secured && mission.rateAtSecure) {
          netProfit = (mission.amount * mission.rateAtSecure) - mission.amount;
          archivedRate = mission.rateAtSecure;
      } else {
          netProfit = -mission.amount;
          archivedRate = null;
      }

      // Fixed: Updated property names to match BlueTransaction/UserBetHistoryItem
      const item: BlueTransaction = {
        id: Date.now().toString() + Math.random().toString(),
        time: timestamp,
        amount: mission.amount,
        multiplier: archivedRate,
        profit: netProfit,
        type: 'GAME'
      };

      const updated = await db.addTransaction(item as any);
      setTransactionHistory(updated as any);
  };

  const initiateLaunch = useCallback(() => {
    if (!isAuthenticated) return;
    if (soundEnabled) playSound('START');

    skyLimitRef.current = calcSkyLimit();
    setBlueRate(1.00);
    setEngineState('SOARING');
    internalStateRef.current = 'SOARING';
    takeoffTimeRef.current = Date.now();

    const soaringLoop = () => {
      if (internalStateRef.current !== 'SOARING') return;

      const delta = Date.now() - takeoffTimeRef.current;
      const currentRate = Math.exp(0.00006 * delta);
      setBlueRate(currentRate);

      if (currentRate >= skyLimitRef.current) {
        finalizeFlight(skyLimitRef.current);
      } else {
        frameIdRef.current = requestAnimationFrame(soaringLoop);
      }
    };
    
    frameIdRef.current = requestAnimationFrame(soaringLoop);
  }, [isAuthenticated, soundEnabled]);

  const finalizeFlight = (finalRate: number) => {
    cancelAnimationFrame(frameIdRef.current);
    if (soundEnabled) playSound('CRASH');

    setEngineState('FADED');
    internalStateRef.current = 'FADED';
    setBlueRate(finalRate);
    
    setFlightHistory(prev => [{
      id: Date.now().toString(),
      crashPoint: finalRate,
      timestamp: Date.now()
    }, ...prev].slice(0, RECORD_LIMIT));

    setMissions(prevMissions => prevMissions.map(m => {
        if (m.isActive && !m.secured) {
            logMissionResult(m, finalRate, true);
            return { ...m, isActive: false };
        }
        return m;
    }));

    setTimeout(prepNextFlight, 3000);
  };

  const prepNextFlight = () => {
      setEngineState('PREPARING');
      internalStateRef.current = 'PREPARING';
      setBlueRate(1.00);
      
      setMissions(prev => prev.map(m => ({
          ...m,
          isActive: false,
          secured: false,
          rateAtSecure: null
      })));

      setTimeout(initiateLaunch, PREP_TIME_MS);
  };

  useEffect(() => {
    if (engineState === 'PREPARING' && isAuthenticated) {
        autoPilotActive.forEach((active, i) => {
            if (active) {
                const conf = autoPilotConfigs[i];
                setTimeout(() => launchMission(i, conf.amount, conf.autoExitAt), 500 + (i * 200));
            }
        });
    }
  }, [engineState, autoPilotActive, isAuthenticated]);

  useEffect(() => {
    if (engineState === 'SOARING' && isAuthenticated) {
        missions.forEach((m, i) => {
            if (m.isActive && !m.secured && m.autoExitAt && blueRate >= m.autoExitAt) {
                secureWinnings(i);
            }
        });
    }
  }, [blueRate, engineState, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) prepNextFlight();
    return () => cancelAnimationFrame(frameIdRef.current);
  }, [isAuthenticated]);

  const handleBalanceAdjust = async (type: 'DEPOSIT' | 'WITHDRAW', amt: number) => {
    const now = new Date();
    const ts = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    let newBal = vaultBalance;
    let profit = 0;

    if (type === 'DEPOSIT') { newBal += amt; profit = amt; }
    else { newBal = Math.max(0, vaultBalance - amt); profit = -amt; }

    await syncVault(newBal);
    // Fixed: Updated property names to match BlueTransaction/UserBetHistoryItem
    const item: BlueTransaction = {
        id: Date.now().toString(),
        time: ts,
        amount: amt,
        multiplier: null,
        profit: profit,
        type: type === 'DEPOSIT' ? 'DEPOSIT' : 'WITHDRAW'
    };
    const updated = await db.addTransaction(item as any);
    setTransactionHistory(updated as any);
  };

  const launchMission = async (idx: number, amt: number, exitAt: number | null) => {
    if (vaultBalance < amt) {
        if (autoPilotActive[idx]) {
            const next = [...autoPilotActive];
            next[idx] = false;
            setAutoPilotActive(next);
        }
        return; 
    }
    if (internalStateRef.current === 'SOARING' || internalStateRef.current === 'FADED') return;
    if (missions[idx].isActive) return;

    if (soundEnabled) playSound('BET');
    let ok = false;
    setMissions(prev => {
        const next = [...prev];
        if (!next[idx].isActive) {
            next[idx] = { amount: amt, isActive: true, secured: false, rateAtSecure: null, autoExitAt: exitAt };
            ok = true;
            return next;
        }
        return prev;
    });
    if (ok) await syncVault(vaultBalance - amt);
  };

  const abortMission = async (idx: number) => {
      if (soundEnabled) playSound('BET');
      let refund = 0;
      setMissions(prev => {
          const m = prev[idx];
          if (m.isActive) {
              refund = m.amount;
              const next = [...prev];
              next[idx] = { ...initialMission };
              return next;
          }
          return prev;
      });
      if (refund > 0) await syncVault(vaultBalance + refund);
  };

  const secureWinnings = async (idx: number) => {
      if (internalStateRef.current !== 'SOARING') return;
      let gain = 0;
      let winningMission: BlueMission | null = null;

      setMissions(prev => {
          const m = prev[idx];
          if (m.isActive && !m.secured) {
               gain = m.amount * blueRate;
               const updated = { ...m, secured: true, rateAtSecure: blueRate };
               winningMission = updated;
               const next = [...prev];
               next[idx] = updated;
               return next;
          }
          return prev;
      });

      if (gain > 0 && winningMission) {
           if (soundEnabled) playSound('CASHOUT');
           await syncVault(vaultBalance + gain);
           logMissionResult(winningMission, blueRate, false);
      }
  };

  const toggleAutoPilot = (idx: number, active: boolean, amt: number, exitAt: number | null) => {
    if (soundEnabled) playSound('BET');
    const nextStates = [...autoPilotActive];
    nextStates[idx] = active;
    setAutoPilotActive(nextStates);

    if (active) {
        const nextConfigs = [...autoPilotConfigs];
        nextConfigs[idx] = { amount: amt, autoExitAt: exitAt };
        setAutoPilotConfigs(nextConfigs);
        if (engineState === 'PREPARING' && !missions[idx].isActive) {
            launchMission(idx, amt, exitAt);
        }
    }
  };

  if (isAuthChecking) {
      return (
          <div className="flex flex-col h-screen w-full bg-slate-900 text-white items-center justify-center">
              <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
          </div>
      );
  }

  if (!isAuthenticated) return <LoginScreen onLoginSuccess={handleAuthSuccess} />;

  return (
    <div className="flex flex-col h-screen w-full bg-slate-900 text-slate-100 font-sans">
      <Header 
        balance={vaultBalance} 
        onOpenSettings={() => setIsSettingsOpen(true)} 
        onOpenWallet={() => setIsWalletOpen(true)}
        onLogout={handleDeauth}
      />
      <History history={flightHistory as any} />
      <main className="flex-1 flex flex-col md:flex-row p-2 gap-2 overflow-hidden">
        <div className="flex-1 min-h-[300px] relative flex flex-col">
            <GameCanvas gameState={engineState} multiplier={blueRate} bets={missions} />
            {missions.some(m => m.secured && m.rateAtSecure === blueRate) && engineState === 'SOARING' && (
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-blue-600/90 text-white px-8 py-6 rounded-2xl shadow-[0_0_50px_rgba(37,99,235,0.6)] backdrop-blur-md animate-fade-in-up z-20 pointer-events-none border border-blue-400/50">
                    <div className="text-4xl font-black font-mono text-center tracking-tighter uppercase">Win!</div>
                    <div className="text-xs font-bold text-blue-200 uppercase tracking-widest text-center mt-1">Target Secured</div>
                </div>
            )}
        </div>
        <div className="md:w-[380px] flex flex-col gap-2 h-full overflow-y-auto custom-scrollbar">
            <Controls 
                gameState={engineState}
                currentBet={missions[0]}
                balance={vaultBalance}
                multiplier={blueRate}
                onPlaceBet={(amt, exit) => launchMission(0, amt, exit)}
                onCashOut={() => secureWinnings(0)}
                onCancelBet={() => abortMission(0)}
                isAutoBetActive={autoPilotActive[0]}
                onToggleAutoBet={(active, amt, exit) => toggleAutoPilot(0, active, amt, exit)}
                colorTheme="blue"
            />
            <Controls 
                gameState={engineState}
                currentBet={missions[1]}
                balance={vaultBalance}
                multiplier={blueRate}
                onPlaceBet={(amt, exit) => launchMission(1, amt, exit)}
                onCashOut={() => secureWinnings(1)}
                onCancelBet={() => abortMission(1)}
                isAutoBetActive={autoPilotActive[1]}
                onToggleAutoBet={(active, amt, exit) => toggleAutoPilot(1, active, amt, exit)}
                colorTheme="blue"
            />
            <div className="flex-1 min-h-[150px]">
                <UserHistory items={transactionHistory as any} />
            </div>
        </div>
      </main>
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} onLogout={handleDeauth} />
      <WalletModal isOpen={isWalletOpen} onClose={() => setIsWalletOpen(false)} balance={vaultBalance} onAction={handleBalanceAdjust as any} />
    </div>
  );
};

export default App;
