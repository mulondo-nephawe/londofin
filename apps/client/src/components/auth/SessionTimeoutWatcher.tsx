'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';

export function SessionTimeoutWatcher() {
  const router = useRouter();
  const [showWarning, setShowWarning] = useState(false);
  const [countdown, setCountdown] = useState(30);

  const idleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastActiveRef = useRef<number>(Date.now());

  // Idle thresholds: warning after 15 minutes, logout after 30 seconds countdown.
  // Query parameter ?debug_timeout=true overrides warning threshold to 10 seconds.
  const [warningTimeout, setWarningTimeout] = useState(15 * 60 * 1000);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('debug_timeout') === 'true') {
        setWarningTimeout(10 * 1000); // 10 seconds for testing
        console.log('[DEBUG] Borrower session timeout set to 10 seconds.');
      }
    }
  }, []);

  const logout = () => {
    localStorage.removeItem('borrower_token');
    localStorage.removeItem('borrower_user');
    setShowWarning(false);
    router.push('/login');
  };

  const showWarningRef = useRef(false);
  useEffect(() => {
    showWarningRef.current = showWarning;
  }, [showWarning]);

  const resetTimer = () => {
    if (showWarningRef.current) return;
    lastActiveRef.current = Date.now();

    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
    }

    idleTimerRef.current = setTimeout(() => {
      // Trigger warning overlay
      showWarningRef.current = true;
      setShowWarning(true);
      setCountdown(30);
      
      // Start countdown timer
      countdownIntervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(countdownIntervalRef.current!);
            logout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

    }, warningTimeout);
  };

  useEffect(() => {
    // Check if borrower token exists before starting watcher
    const token = localStorage.getItem('borrower_token');
    if (!token) return;

    const events = ['mousemove', 'keydown', 'click', 'scroll'];
    events.forEach((event) => {
      window.addEventListener(event, resetTimer);
    });

    resetTimer();

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, resetTimer);
      });
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [warningTimeout]);

  if (!showWarning) return null;

  return (
    <div className="fixed inset-0 bg-[#070F1A]/85 backdrop-blur-md flex items-center justify-center z-[99999] p-6 animate-fade-in">
      <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl p-8 max-w-md w-full text-center flex flex-col items-center gap-6 animate-fade-in-up">
        <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-500 shadow-sm">
          <AlertTriangle size={24} />
        </div>

        <div className="space-y-2">
          <h3 className="text-lg font-black text-[#0B1628] tracking-tight">
            Security Inactivity Warning
          </h3>
          <p className="text-gray-500 text-xs leading-relaxed font-semibold max-w-xs mx-auto">
            You have been idle for a while. For your bank account and data protection, you will be signed out in <span className="text-amber-500 font-extrabold">{countdown}</span> seconds.
          </p>
        </div>

        <div className="flex gap-4 w-full justify-center mt-2">
          <button
            onClick={logout}
            className="flex-1 py-3.5 border border-gray-200 hover:bg-gray-50 text-gray-500 hover:text-gray-800 transition-colors text-xs font-bold uppercase tracking-wider rounded-2xl"
          >
            Sign Out
          </button>
          <button
            onClick={resetTimer}
            className="flex-1 py-3.5 bg-gradient-to-r from-sky-400 to-[#0077B6] hover:brightness-110 text-white shadow-md text-xs font-bold uppercase tracking-wider rounded-2xl active:scale-95 transition-all"
          >
            Stay Active
          </button>
        </div>
      </div>
    </div>
  );
}
