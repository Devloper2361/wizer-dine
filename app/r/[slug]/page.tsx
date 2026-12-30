import { PlatformApp } from '@/src/components/PlatformApp';
import { sanitizeTableToken } from '@/src/lib/security';

export default async function RestaurantSlugPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ t?: string | string[]; table?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const rawToken = Array.isArray(query.t) ? query.t[0] : query.t;
  const rawTable = Array.isArray(query.table) ? query.table[0] : query.table;
  const initialTableToken = sanitizeTableToken(rawToken);
  const hasLegacyTableParam = Boolean(rawTable);

  return (
    <PlatformApp
      initialPortal="storefront"
      initialSlug={slug}
      initialTableToken={initialTableToken || undefined}
      hasLegacyTableParam={hasLegacyTableParam}
      hideSwitcher={true}
    />
  );
}
