import type { Metadata } from 'next';
import { PublicEBillView } from '@/src/components/storefront/PublicEBillView';

export const metadata: Metadata = {
  title: 'Digital GST Invoice · ThaliDesk',
  description: 'Paperless GST tax invoice with itemized dishes and UPI payment support.',
};

export default async function PublicBillPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <PublicEBillView orderId={decodeURIComponent(orderId)} />;
}
