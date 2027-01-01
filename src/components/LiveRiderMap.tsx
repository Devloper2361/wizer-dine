'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bike,
  Clock,
  MapPin,
  Navigation,
  Phone,
  Store,
} from 'lucide-react';
import {
  formatRelativePingAgo,
  type PublicTrackingPayload,
} from '@/src/lib/orderTracking';

interface LiveRiderMapProps {
  tracking: PublicTrackingPayload;
  accentColor?: string;
  compact?: boolean;
}

interface PointXY {
  x: number;
  y: number;
}

function projectToMap(
  lat: number,
  lng: number,
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }
): PointXY {
  const latSpan = Math.max(0.004, bounds.maxLat - bounds.minLat);
  const lngSpan = Math.max(0.004, bounds.maxLng - bounds.minLng);
  const padX = 16;
  const padY = 20;
  const usableW = 100 - padX * 2;
  const usableH = 100 - padY * 2;
  const x = padX + ((lng - bounds.minLng) / lngSpan) * usableW;
  const y = padY + ((bounds.maxLat - lat) / latSpan) * usableH;
  return {
    x: Math.min(90, Math.max(10, x)),
    y: Math.min(84, Math.max(16, y)),
  };
}

function computeSegmentStyle(from: PointXY, to: PointXY): {
  left: string;
  top: string;
  width: string;
  angle: number;
} {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    left: `${from.x}%`,
    top: `${from.y}%`,
    width: `${Math.max(0, length)}%`,
    angle,
  };
}

export default function LiveRiderMap({
  tracking,
  accentColor = '#059669',
  compact = false,
}: LiveRiderMapProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  const geometry = useMemo(() => {
    const points = [
      { lat: tracking.restaurant.lat, lng: tracking.restaurant.lng },
      { lat: tracking.destination.lat, lng: tracking.destination.lng },
    ];
    if (tracking.rider) {
      points.push({ lat: tracking.rider.lat, lng: tracking.rider.lng });
    }

    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latPad = Math.max(0.004, (maxLat - minLat) * 0.25);
    const lngPad = Math.max(0.004, (maxLng - minLng) * 0.25);

    const bounds = {
      minLat: minLat - latPad,
      maxLat: maxLat + latPad,
      minLng: minLng - lngPad,
      maxLng: maxLng + lngPad,
    };

    const restPt = projectToMap(tracking.restaurant.lat, tracking.restaurant.lng, bounds);
    const destPt = projectToMap(tracking.destination.lat, tracking.destination.lng, bounds);
    const riderPt = tracking.rider
      ? projectToMap(tracking.rider.lat, tracking.rider.lng, bounds)
      : restPt;

    return {
      restPt,
      destPt,
      riderPt,
      completedSeg: computeSegmentStyle(restPt, riderPt),
      remainingSeg: computeSegmentStyle(riderPt, destPt),
    };
  }, [tracking]);

  const isDelivered = tracking.status === 'delivered';
  const etaDisplay = isDelivered
    ? 'Delivered'
    : tracking.etaMinutes !== null
      ? `${tracking.etaMinutes} min`
      : 'Updating…';
  const distanceDisplay =
    tracking.distanceKm !== null ? `${tracking.distanceKm.toFixed(1)} km` : '—';
  const lastPingLabel = formatRelativePingAgo(tracking.rider?.updatedAt, nowMs);

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      {/* Stylized zero-API-key GPS vector canvas using pure HTML/CSS layers */}
      <div
        className={`relative w-full overflow-hidden bg-[#f3f1ea] ${
          compact ? 'h-52 sm:h-56' : 'h-64 sm:h-72'
        }`}
      >
        {/* Subtle city block grid */}
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(168, 162, 158, 0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(168, 162, 158, 0.22) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* Stylized parks / green zones */}
        <div className="pointer-events-none absolute left-[6%] top-[10%] h-20 w-24 rounded-2xl bg-emerald-100/75" />
        <div className="pointer-events-none absolute bottom-[12%] right-[8%] h-16 w-28 rounded-full bg-emerald-100/65" />
        <div className="pointer-events-none absolute right-[24%] top-[8%] h-10 w-16 rounded-xl bg-amber-100/60" />

        {/* Arterial roads */}
        <div className="pointer-events-none absolute inset-x-0 top-[46%] h-3 -rotate-6 bg-white/85 shadow-[0_0_0_1px_rgba(214,211,209,0.7)]" />
        <div className="pointer-events-none absolute inset-y-0 left-[38%] w-3 rotate-12 bg-white/85 shadow-[0_0_0_1px_rgba(214,211,209,0.7)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-[26%] h-2 rotate-3 bg-white/75" />

        {/* Live GPS pill badge */}
        <div className="pointer-events-none absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-stone-950/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isDelivered ? 'bg-emerald-400' : 'animate-pulse bg-emerald-400'
            }`}
          />
          {isDelivered ? 'Trip Completed' : 'Live GPS'}
        </div>

        {/* Heading indicator */}
        {tracking.rider && !isDelivered && (
          <div className="pointer-events-none absolute right-3 top-3 z-20 inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-stone-700 shadow-xs backdrop-blur-sm">
            <Navigation
              className="h-3 w-3 text-emerald-600"
              style={{ transform: `rotate(${tracking.rider.heading}deg)` }}
            />
            {tracking.distanceKm !== null ? `${tracking.distanceKm.toFixed(1)} km left` : 'En route'}
          </div>
        )}

        {/* Route segment container */}
        <div className="pointer-events-none absolute inset-0 z-10">
          {/* Completed trail (solid emerald) */}
          {tracking.rider && (
            <div
              className="absolute h-1 origin-left rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.45)] transition-all duration-700 ease-out"
              style={{
                left: geometry.completedSeg.left,
                top: geometry.completedSeg.top,
                width: geometry.completedSeg.width,
                transform: `translateY(-50%) rotate(${geometry.completedSeg.angle}deg)`,
              }}
            />
          )}

          {/* Remaining route (dashed) */}
          {!isDelivered && (
            <div
              className="absolute h-0 origin-left border-t-2 border-dashed border-stone-500/80 transition-all duration-700 ease-out"
              style={{
                left: geometry.remainingSeg.left,
                top: geometry.remainingSeg.top,
                width: geometry.remainingSeg.width,
                transform: `translateY(-50%) rotate(${geometry.remainingSeg.angle}deg)`,
              }}
            />
          )}
        </div>

        {/* Restaurant Origin Pin */}
        <div
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${geometry.restPt.x}%`, top: `${geometry.restPt.y}%` }}
        >
          <div className="flex flex-col items-center">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-white text-white shadow-md"
              style={{ backgroundColor: accentColor }}
            >
              <Store className="h-4 w-4" />
            </div>
            <span className="mt-1 max-w-[110px] truncate rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-stone-800 shadow-xs">
              {tracking.restaurant.name}
            </span>
          </div>
        </div>

        {/* Customer Destination Pin */}
        <div
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${geometry.destPt.x}%`, top: `${geometry.destPt.y}%` }}
        >
          <div className="flex flex-col items-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-stone-900 text-white shadow-md">
              <MapPin className="h-4 w-4" />
            </div>
            <span className="mt-1 max-w-[120px] truncate rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 shadow-xs">
              {tracking.destination.areaLabel}
            </span>
          </div>
        </div>

        {/* Animated Rider Pin with radar pulse */}
        {tracking.rider && (
          <motion.div
            animate={{
              left: `${geometry.riderPt.x}%`,
              top: `${geometry.riderPt.y}%`,
            }}
            transition={{ type: 'spring', stiffness: 90, damping: 18 }}
            className="absolute z-30 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="relative flex items-center justify-center">
              {!isDelivered && (
                <span className="absolute h-12 w-12 animate-ping rounded-full bg-emerald-400/35" />
              )}
              <div className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-lg">
                <Bike className="h-4 w-4" />
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Telemetry Footer */}
      <div className="border-t border-stone-100 bg-white px-4 py-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              <Clock className="h-3 w-3" />
              Live ETA
            </p>
            <p className="mt-0.5 truncate text-sm font-bold text-stone-900">{etaDisplay}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              Distance
            </p>
            <p className="mt-0.5 truncate text-sm font-bold text-stone-900">{distanceDisplay}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              Rider
            </p>
            <p className="mt-0.5 truncate text-sm font-bold text-stone-900">
              {tracking.rider?.name ?? 'Assigning soon'}
            </p>
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              <Phone className="h-3 w-3" />
              Last Ping
            </p>
            <p className="mt-0.5 truncate text-xs font-semibold text-stone-700">
              {tracking.rider ? `${tracking.rider.phoneMasked || 'Verified'} · ${lastPingLabel}` : lastPingLabel}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
