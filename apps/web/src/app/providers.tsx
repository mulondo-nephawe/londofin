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
          style: {
            background: 'var(--text)',
            color: 'var(--bg)',
            border: '1px solid var(--border)',
            fontSize: '13px',
            fontWeight: 500,
          },
          success: { iconTheme: { primary: 'var(--bg)', secondary: 'var(--text)' } },
          error: { iconTheme: { primary: 'var(--bg)', secondary: 'var(--text)' } },
        }}
      />
    </QueryClientProvider>
  );
}
