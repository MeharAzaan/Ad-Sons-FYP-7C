'use client';
import React, { useEffect, useState } from 'react';
import { BankMark } from '@/components/bank-mark';
import { api, mediaUrl } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money } from '@/lib/format';
import { Field } from '@/components/ui';

/**
 * Online paisa kis account se — ya kis account mein.
 *
 * Sirf chalu account dikhte hain; band account par nayi harkat nahi honi
 * chahiye. Balance sath likha hai taake account chunte waqt hi nazar aa
 * jaye ke us mein hai kitna.
 */
export function BankPicker({
  value,
  onChange,
  label = 'Paid from',
  hint,
}: {
  value: string;
  onChange: (id: string) => void;
  label?: string;
  hint?: string;
}) {
  const [banks, setBanks] = useState<any[] | null>(null);

  useEffect(() => {
    api.get('/banks')
      .then((r: any) => setBanks(r.accounts ?? []))
      .catch(() => setBanks([]));
  }, []);

  return (
    <Field label={label}>
      <div style={{ display: 'grid', gap: 7 }}>
        {banks === null ? (
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>Loading accounts…</div>
        ) : banks.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--gold-600)', fontWeight: 600, lineHeight: 1.5 }}>
            No bank accounts yet — add one on the Bank screen first.
          </div>
        ) : (
          banks.map((b) => {
            const on = b.id === value;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onChange(b.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                  padding: '9px 11px', borderRadius: 12, cursor: 'pointer',
                  textAlign: 'left', fontFamily: 'inherit',
                  border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                  background: on ? 'var(--green-100)' : 'var(--surface2)',
                }}
              >
                <BankMark name={b.name} logoUrl={b.logoUrl} media={mediaUrl} size={30} radius={9} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: on ? 700 : 600 }}>{b.name}</span>
                  {b.title && (
                    <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text3)' }}>{b.title}</span>
                  )}
                </span>
                <span
                  className="agp-num"
                  style={{
                    fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap',
                    color: b.balance >= 0 ? 'var(--green-700)' : 'var(--danger)',
                  }}
                >
                  {money(b.balance)}
                </span>
              </button>
            );
          })
        )}
      </div>
      {hint && (
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>{hint}</div>
      )}
    </Field>
  );
}
