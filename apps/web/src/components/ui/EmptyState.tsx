import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Btn } from './StatCard';
import Link from 'next/link';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  desc: string;
  actionText?: string;
  actionHref?: string;
}

export function EmptyState({ icon: Icon, title, desc, actionText, actionHref }: EmptyStateProps) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      padding: '40px 20px',
      background: 'var(--bg2)',
      border: '1px dashed var(--border)',
      borderRadius: 14,
      marginTop: 10,
    }}>
      {/* Icon Circle */}
      <div style={{
        width: 54,
        height: 54,
        borderRadius: '50%',
        background: 'rgba(0, 212, 255, 0.05)',
        border: '1px dashed rgba(0, 212, 255, 0.25)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
        boxShadow: '0 0 15px rgba(0, 212, 255, 0.08)'
      }}>
        <Icon size={22} style={{ color: 'var(--accent)' }} />
      </div>

      <h4 style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>{title}</h4>
      <p style={{ fontSize: 11.5, color: 'var(--text2)', maxWidth: 280, lineHeight: 1.5, marginBottom: 20 }}>{desc}</p>

      {actionText && actionHref && (
        <Link href={actionHref}>
          <Btn variant="primary" size="sm">{actionText}</Btn>
        </Link>
      )}
    </div>
  );
}
