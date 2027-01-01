'use client';
import React, { useEffect, useState } from 'react';
import { api, ApiError, setToken } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useAuth } from '@/lib/auth';
import { Drawer, Field, inputStyle, Button, Avatar } from './ui';

const ROLE_LABEL: Record<string, string> = {
  CEO: 'Chief Executive Officer · Owner',
  SENIOR_ADMIN: 'Senior Administrator',
  ADMIN: 'Administrator',
};

function ErrMsg({ msg }: { msg: string }) {
  if (!msg) return null;
  return (
    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', borderRadius: 10, padding: '8px 11px', marginBottom: 12 }}>
      {msg}
    </div>
  );
}

export function ProfileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useApp();
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setErr('');
    }
  }, [open, user]);

  const save = async () => {
    if (!name.trim()) {
      setErr('Name is required.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await api.patch('/auth/profile', { name, phone });
      await refreshUser();
      notify('Profile updated', name, 'green');
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="My Profile"
      sub="Your account details"
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Save Changes'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 13, marginBottom: 18 }}>
        <Avatar initials={user?.initials || '?'} gradient={user?.avatarGradient} size={56} radius={16} />
        <div>
          <div className="agp-fz" style={{ fontSize: 17, fontWeight: 700 }}>{user?.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>{ROLE_LABEL[user?.role || 'ADMIN']}</div>
        </div>
      </div>
      <Field label="Full Name">
        <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Phone">
        <input style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 3XX XXXXXXX" />
      </Field>
      <Field label="Email (login)">
        <input style={{ ...inputStyle, opacity: 0.7, cursor: 'not-allowed' }} value={user?.email || ''} readOnly />
      </Field>
      <Field label="Role">
        <input style={{ ...inputStyle, opacity: 0.7, cursor: 'not-allowed' }} value={ROLE_LABEL[user?.role || 'ADMIN']} readOnly />
      </Field>
    </Drawer>
  );
}

export function ChangePasswordDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useApp();
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCur('');
      setNw('');
      setConfirm('');
      setErr('');
    }
  }, [open]);

  const save = async () => {
    if (!cur || !nw) {
      setErr('Please fill in all fields.');
      return;
    }
    if (nw.length < 6) {
      setErr('New password must be at least 6 characters');
      return;
    }
    if (nw !== confirm) {
      setErr('The confirmation password does not match.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      // Password badalte hi purane token mar jate hain — server naya token
      // saath bhejta hai taake apna hi session na toote
      const r = await api.post<{ ok: boolean; token?: string }>('/auth/change-password', {
        currentPassword: cur,
        newPassword: nw,
      });
      if (r?.token) setToken(r.token);
      notify(
        'Password changed',
        'You have been signed out everywhere else you were signed in.',
        'green',
      );
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Change Password"
      sub="Update your sign-in password"
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Update Password'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      <Field label="Current Password">
        <input style={inputStyle} type="password" value={cur} onChange={(e) => setCur(e.target.value)} />
      </Field>
      <Field label="New Password">
        <input style={inputStyle} type="password" value={nw} onChange={(e) => setNw(e.target.value)} placeholder="min 6 characters" />
      </Field>
      <Field label="Confirm New Password">
        <input style={inputStyle} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
    </Drawer>
  );
}
