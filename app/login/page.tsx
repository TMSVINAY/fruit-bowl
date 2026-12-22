import type { Metadata } from 'next';
import { LoginScreen } from '@/components/login-screen';

export const metadata: Metadata = { title: 'Customer sign in' };

export default function LoginPage() {
  const showDemoHints = process.env.NODE_ENV !== 'production' && process.env.PAYMENTS_DEMO_MODE === 'true';
  return <LoginScreen role="CUSTOMER" showDemoHints={showDemoHints} />;
}
