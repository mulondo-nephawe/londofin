'use client';

import React from 'react';
import { useTenant } from '@/contexts/tenant-context';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const tenant = useTenant();

  React.useEffect(() => {
    if (tenant.primaryColor) {
      document.documentElement.style.setProperty('--primary-color', tenant.primaryColor);
      // Auto generate secondary color or a lighter hex variant
      document.documentElement.style.setProperty('--primary-color-dim', tenant.primaryColor + '1a');
    }
  }, [tenant.primaryColor]);

  return <>{children}</>;
}
