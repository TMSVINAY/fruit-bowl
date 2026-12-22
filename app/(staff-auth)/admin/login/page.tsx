import type { Metadata } from 'next';
import { LoginScreen } from '@/components/login-screen';

export const metadata: Metadata = {
  title: 'Admin sign in',
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  const showDemoHints = process.env.NODE_ENV !== 'production' && process.env.PAYMENTS_DEMO_MODE === 'true';
  return <LoginScreen role="ADMIN" showDemoHints={showDemoHints} />;
}
