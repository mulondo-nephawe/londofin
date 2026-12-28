'use client';

import { Toaster } from 'react-hot-toast';

export function ClientToaster() {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4500,
        style: {
          background: '#111111',
          color: '#FFFFFF',
          border: '1px solid #2A2A2A',
          borderRadius: '12px',
          fontSize: '13px',
          fontWeight: 500,
          padding: '12px 16px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.18)',
        },
        success: {
          iconTheme: { primary: '#10B981', secondary: '#111111' },
        },
        error: {
          duration: 6000,
          iconTheme: { primary: '#EF4444', secondary: '#111111' },
        },
      }}
    />
  );
}
