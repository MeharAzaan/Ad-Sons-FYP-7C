'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Login ab front page (/) par hi hai. Purane /login link ko wahin bhej dein.
export default function LoginPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/');
  }, [router]);
  return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--text3)' }}>Loading…</div>
  );
}
