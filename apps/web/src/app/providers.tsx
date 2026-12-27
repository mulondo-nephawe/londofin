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
          style: { background: '#162033', color: 'var(--text)', border: '1px solid var(--border)', fontSize: '13px' },
          success: { iconTheme: { primary: 'var(--text)', secondary: '#000' } },
          error: { iconTheme: { primary: 'var(--text)', secondary: '#fff' } },
        }}
      />
    </QueryClientProvider>
  );
}
