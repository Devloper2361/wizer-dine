import Link from 'next/link';
import {
  ArrowRight,
  QrCode,
  Utensils,
  MessageCircle,
  Printer,
  FileSpreadsheet,
  BarChart3,
  ShieldCheck,
  Store,
  Smartphone,
  CheckCircle2,
  Check,
} from 'lucide-react';
import { HeroPhonePreview } from '@/src/components/HeroPhonePreview';

const CAPABILITIES = [
  {
    icon: QrCode,
    title: 'Zero-Fee UPI QR Checkout',
    description:
      'Dynamic NPCI UPI QR codes with the exact bill amount. Customers pay straight to your bank via GPay, PhonePe, Paytm, or BHIM at 0% commission.',
  },
  {
    icon: Utensils,
    title: 'Tamper-Proof Table QR Posters',
    description:
      'Print branded table stands with unique rotating QR tokens (/r/store?t=...). Scanning locks Dine-In to that exact table and waives delivery fees.',
  },
  {
    icon: MessageCircle,
    title: 'Live Tracking & WhatsApp',
    description:
      'Customers follow Pending → Accepted → Preparing → Ready → Delivered live and send formatted receipts directly to your restaurant WhatsApp.',
  },
  {
    icon: Printer,
    title: '80mm Thermal KOT & Alerts',
    description:
      'Built-in kitchen notification chime alerts staff immediately. Preview and print clean 80mm thermal Kitchen Order Tickets with Veg/Non-Veg markers.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Bulk CSV Menu Importer',
    description:
      'Onboard a 60-item menu in under a minute. Validate prices, dietary flags, and missing categories before importing straight into your storefront.',
  },
  {
    icon: BarChart3,
    title: 'Daily Sales & GST Export',
    description:
      'Track Today, 7 Days, and All Time revenue, AOV, UPI Verified vs. Pending totals, Counter Cash, Top Dishes, and export CA-ready CSVs.',
  },
];

const DEMO_STORES = [
  {
    name: 'Spice Route Kitchen',
    cuisine: 'North Indian Curries, Charcoal Tandoor & Dal',
    location: 'Indiranagar, Bengaluru',
    color: '#C2410C',
    banner:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1400&q=80',
    href: '/r/spice-route',
    tableHref: '/r/spice-route?t=srT5k9mQp2xR7vLn',
    upiId: 'demo.spiceroute@upi',
  },
  {
    name: 'Brew & Crumb Café',
    cuisine: 'Chikmagalur Espresso, Sandwiches & French Bakes',
    location: 'Bandra West, Mumbai',
    color: '#92400E',
    banner:
      'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1400&q=80',
    href: '/r/brew-and-crumb',
    tableHref: '/r/brew-and-crumb?t=bcT3m8Wp4kHb9vRx',
    upiId: 'demo.brewandcrumb@upi',
  },
  {
    name: "Nizam's Royal Biryani",
    cuisine: 'Hyderabadi Dum Biryani, Kebabs & Royal Desserts',
    location: 'Banjara Hills, Hyderabad',
    color: '#065F46',
    banner:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80',
    href: '/r/nizams-biryani',
    tableHref: '/r/nizams-biryani?t=nbM9c3Pz8dGf2rWn',
    upiId: 'demo.nizamsbiryani@upi',
  },
];

const PRICING_TIERS = [
  {
    name: 'Starter',
    price: '₹999',
    period: '/mo',
    tagline: 'For independent cafés, bakeries & cloud kitchens going direct.',
    featured: false,
    ctaLabel: 'Try Live Demo',
    ctaHref: '/r/spice-route',
    features: [
      '1 branded ordering website (/r/your-store)',
      'Installable mobile PWA (Android & iOS)',
      'Dynamic Zero-Fee UPI QR + Counter Cash',
      'Live Order Tracker & WhatsApp receipts',
      'Dine-In Table QR poster generator',
      '0% commission on every order',
    ],
  },
  {
    name: 'Growth',
    price: '₹1,999',
    period: '/mo',
    tagline: 'For busy restaurants & multi-table dining rooms scaling volume.',
    featured: true,
    ctaLabel: 'Explore Owner Panel',
    ctaHref: '/owner',
    features: [
      'Everything in Starter, plus:',
      '80mm thermal KOT printing & sound alerts',
      'Bulk CSV menu importer & stock toggles',
      'Daily Sales, UPI Reconciliation & GST export',
      'Supabase Cloud Realtime order sync',
      'Priority onboarding & WhatsApp support',
    ],
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-zinc-900 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-zinc-950 font-bold tracking-tight text-lg shrink-0"
          >
            <span className="w-8 h-8 rounded-xl bg-zinc-950 text-orange-400 flex items-center justify-center text-xs font-mono font-bold shadow-xs">
              TD
            </span>
            <span>ThaliDesk</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-2 sm:gap-2.5"
          >
            <Link
              href="/owner"
              className="h-9 px-3 sm:px-3.5 rounded-xl border border-stone-200/80 bg-white text-xs sm:text-sm font-medium text-zinc-700 hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Owner Login</span>
              <span className="sm:hidden">Owner</span>
            </Link>
            <Link
              href="/admin"
              className="h-9 px-3 sm:px-3.5 rounded-xl border border-stone-200/80 bg-white text-xs sm:text-sm font-medium text-zinc-700 hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Super Admin</span>
              <span className="sm:hidden">Admin</span>
            </Link>
            <Link
              href="/r/spice-route"
              className="h-9 px-3.5 sm:px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
            >
              <span className="hidden sm:inline">Try Live Demo</span>
              <span className="sm:hidden">Demo</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section with Interactive Phone Preview */}
        <section className="relative bg-zinc-950 text-white overflow-hidden border-b border-zinc-800/80">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-[480px] h-[480px] rounded-full bg-orange-600/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -left-24 w-[420px] h-[420px] rounded-full bg-emerald-600/10 blur-3xl"
          />

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-orange-300 tracking-wide">
                <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                Built for Indian Restaurants, QSRs &amp; Cafés
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
                Launch Your Restaurant&apos;s Own Ordering Website &amp; App in 5 Minutes — 0% Commission
              </h1>

              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                Stop paying 25–30% to aggregator apps. Own your direct orders with
                an installable mobile storefront, zero-fee NPCI UPI QR checkout,
                dine-in table QR posters, and thermal KOT kitchen operations.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/r/spice-route"
                  data-testid="hero-try-demo-link"
                  className="h-12 px-6 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-bold inline-flex items-center gap-2 transition-all shadow-[0_8px_24px_rgba(194,65,12,0.35)]"
                >
                  <Smartphone className="w-4 h-4" />
                  Try Live Demo
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/owner"
                  data-testid="hero-owner-login-link"
                  className="h-12 px-5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors backdrop-blur-sm"
                >
                  <Store className="w-4 h-4 text-zinc-200" />
                  Owner Login
                </Link>
                <Link
                  href="/admin"
                  data-testid="hero-super-admin-link"
                  className="h-12 px-4 rounded-xl text-zinc-300 hover:text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Super Admin
                </Link>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  0% Order Commission
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Direct UPI QR Payments
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  GST-Ready Billing (₹)
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <HeroPhonePreview />
            </div>
          </div>
        </section>

        {/* Live Multi-Tenant Demo Storefronts */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
              Three live white-label storefronts, one SaaS
            </h2>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              Every restaurant gets its own isolated branding, menu, UPI ID,
              orders, and installable mobile storefront URL.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {DEMO_STORES.map((store) => (
              <div
                key={store.href}
                className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] hover:shadow-[0_10px_30px_rgba(0,0,0,0.07)] rounded-3xl overflow-hidden flex flex-col transition-all duration-200"
              >
                <div className="relative h-52 overflow-hidden bg-zinc-900">
                  <img
                    src={store.banner}
                    alt={`${store.name} preview`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 text-white">
                    <h3 className="text-xl font-bold">{store.name}</h3>
                    <p className="text-xs text-white/85 mt-0.5">{store.cuisine}</p>
                  </div>
                </div>
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-stone-600">
                    <span>{store.location}</span>
                    <code className="font-mono text-zinc-800 bg-stone-100 px-2 py-0.5 rounded-md">
                      {store.upiId}
                    </code>
                  </div>
                  <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center lg:items-stretch xl:items-center gap-2">
                    <Link
                      href={store.href}
                      className="flex-1 h-10 px-3.5 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 whitespace-nowrap"
                      style={{ backgroundColor: store.color }}
                    >
                      Open {store.href}
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                    <Link
                      href={store.tableHref}
                      className="h-10 px-3.5 rounded-xl border border-stone-200/80 bg-white text-zinc-700 text-xs font-semibold inline-flex items-center justify-center hover:bg-stone-50 whitespace-nowrap transition-colors"
                    >
                      Table QR
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="bg-white border-y border-stone-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
                Everything a restaurant needs to own direct orders
              </h2>
              <p className="text-sm text-stone-600 mt-2 leading-relaxed">
                From QR code scan at Table 5 to daily GST reconciliation for
                your CA — zero bloated aggregator dashboards.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="rounded-2xl border border-stone-200/80 bg-[#FAF9F6] p-6 space-y-3 hover:shadow-[0_6px_20px_rgba(0,0,0,0.04)] transition-all duration-200"
                  >
                    <span className="w-10 h-10 rounded-xl bg-white border border-stone-200/80 shadow-[0_2px_8px_rgba(0,0,0,0.03)] text-zinc-900 flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </span>
                    <h3 className="text-sm font-bold text-zinc-900">
                      {cap.title}
                    </h3>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {cap.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Clean 2-Tier ₹ Pricing Comparison */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
          <div className="max-w-2xl mx-auto text-center">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
              Simple, flat pricing in ₹ — zero order commissions
            </h2>
            <p className="text-sm text-stone-600 mt-2">
              Keep 100% of every biryani, thali, and latte ordered directly from your store.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6 transition-all duration-200 ${
                  tier.featured
                    ? 'bg-zinc-950 text-white border border-zinc-800 shadow-[0_20px_50px_rgba(0,0,0,0.16)]'
                    : 'bg-white text-zinc-900 border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)]'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold">{tier.name}</h3>
                    {tier.featured && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                        Most Popular
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold tracking-tight tabular-nums">
                        {tier.price}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          tier.featured ? 'text-zinc-400' : 'text-stone-500'
                        }`}
                      >
                        {tier.period}
                      </span>
                    </div>
                    <p
                      className={`text-xs mt-2 leading-relaxed ${
                        tier.featured ? 'text-zinc-400' : 'text-stone-500'
                      }`}
                    >
                      {tier.tagline}
                    </p>
                  </div>

                  <ul className="space-y-2.5 pt-2">
                    {tier.features.map((feat) => (
                      <li
                        key={feat}
                        className={`flex items-start gap-2.5 text-xs leading-relaxed ${
                          tier.featured ? 'text-zinc-200' : 'text-stone-700'
                        }`}
                      >
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            tier.featured ? 'text-emerald-400' : 'text-emerald-600'
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={tier.ctaHref}
                  className={`h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                    tier.featured
                      ? 'bg-[#C2410C] hover:bg-[#9A3412] text-white'
                      : 'bg-zinc-900 hover:bg-zinc-800 text-white'
                  }`}
                >
                  {tier.ctaLabel}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-stone-200/80 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <div className="font-semibold text-zinc-800">
            ThaliDesk · Zero-Commission Direct Ordering Platform
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/r/spice-route" className="hover:text-zinc-900 transition-colors">
              Live Demo (/r/spice-route)
            </Link>
            <Link href="/owner" className="hover:text-zinc-900 transition-colors">
              Owner Portal (/owner)
            </Link>
            <Link href="/admin" className="hover:text-zinc-900 transition-colors">
              Super Admin (/admin)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
