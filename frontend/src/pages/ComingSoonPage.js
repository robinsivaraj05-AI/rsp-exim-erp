import React from 'react';
import AppLayout from '../components/layout/AppLayout';
import { Construction } from 'lucide-react';

export default function ComingSoonPage({ module = 'This module' }) {
  return (
    <AppLayout>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '400px', textAlign: 'center' }}>
        <div style={{ width: '72px', height: '72px', borderRadius: '20px', background: '#fef9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
          <Construction size={36} color="#a16207" />
        </div>
        <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#111827', margin: '0 0 8px' }}>{module}</h2>
        <p style={{ color: '#6b7280', fontSize: '14px', maxWidth: '340px', margin: 0 }}>
          This module is currently under development and will be available in the next phase. The foundation and database schema are already in place.
        </p>
        <div style={{ marginTop: '24px', display: 'flex', gap: '10px' }}>
          <span className="badge badge-yellow">Phase 2+</span>
          <span className="badge badge-gray">Coming Soon</span>
        </div>
      </div>
    </AppLayout>
  );
}
