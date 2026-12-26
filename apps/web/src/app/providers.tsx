'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { useState } from 'react';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
  }));

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster
        position="top-right"
        toastOptions={{
          style: { background: '#162033', color: '#E2EAF4', border: '1px solid rgba(0,212,255,.2)', fontSize: '13px' },
          success: { iconTheme: { primary: '#00E676', secondary: '#000' } },
          error: { iconTheme: { primary: '#FF4444', secondary: '#fff' } },
        }}
      />
    </QueryClientProvider>
  );
}
