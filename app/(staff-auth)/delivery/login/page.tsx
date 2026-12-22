import type { Metadata } from 'next';
import { LoginScreen } from '@/components/login-screen';

export const metadata: Metadata = {
  title: 'Delivery partner sign in',
  robots: { index: false, follow: false },
};

export default function DeliveryLoginPage() {
  const showDemoHints = process.env.NODE_ENV !== 'production' && process.env.PAYMENTS_DEMO_MODE === 'true';
  return <LoginScreen role="DELIVERY_BOY" showDemoHints={showDemoHints} />;
}
