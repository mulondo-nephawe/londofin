'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { Btn } from '../ui/StatCard';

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
        console.log('[DEBUG] Session timeout set to 10 seconds.');
      }
    }
  }, []);

  const logout = () => {
    localStorage.removeItem('lm_token');
    localStorage.removeItem('lm_user');
    setShowWarning(false);
    router.push('/login');
  };

  const resetTimer = () => {
    lastActiveRef.current = Date.now();
    
    if (showWarning) {
      setShowWarning(false);
      setCountdown(30);
    }

    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
    }

    idleTimerRef.current = setTimeout(() => {
      // Trigger warning overlay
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
    // Check if token exists before starting watcher
    const token = localStorage.getItem('lm_token');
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
  }, [warningTimeout, showWarning]);

  if (!showWarning) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(7, 15, 26, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 99999,
      padding: 20
    }}>
      <div style={{
        background: 'var(--bg2)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        width: '100%',
        maxWidth: 400,
        padding: 30,
        boxShadow: '0 10px 40px rgba(0, 0, 0, 0.4)',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 16
      }}>
        <div style={{
          width: 50,
          height: 50,
          borderRadius: '50%',
          background: 'rgba(255, 179, 0, 0.08)',
          border: '1px solid rgba(255, 179, 0, 0.25)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFB300'
        }}>
          <AlertTriangle size={24} />
        </div>

        <div>
          <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>
            Session Inactivity Warning
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text2)', marginTop: 6, lineHeight: 1.5 }}>
            You have been idle for a while. For security reasons, you will be signed out in <span style={{ color: 'var(--accent)', fontWeight: 800 }}>{countdown}</span> seconds.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12, width: '100%', justifyContent: 'center', marginTop: 10 }}>
          <Btn variant="secondary" onClick={logout} style={{ flex: 1 }}>
            Sign Out
          </Btn>
          <Btn variant="primary" onClick={resetTimer} style={{ flex: 1 }}>
            Keep Me Active
          </Btn>
        </div>
      </div>
    </div>
  );
}
