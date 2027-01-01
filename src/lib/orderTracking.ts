import { ORDER_STATUS_LABELS } from '@/src/lib/billing';
import { maskPhoneNumber } from '@/src/lib/security';
import type { Order, OrderStatus, OrderType, Restaurant, TrackingEvent } from '@/src/types';

export const DEFAULT_RESTAURANT_COORDS = {
  latitude: 26.8467,
  longitude: 80.9462,
} as const;

export const ALLOWED_TRACKING_STATUSES: readonly OrderStatus[] = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface InterpolatedRoutePoint extends GeoPoint {
  heading: number;
}

export interface PublicTrackingPayload {
  orderId: string;
  orderNumber: string;
  orderType: OrderType;
  status: OrderStatus;
  etaMinutes: number | null;
  distanceKm: number | null;
  trackingEvents: TrackingEvent[];
  restaurant: {
    name: string;
    lat: number;
    lng: number;
  };
  destination: {
    lat: number;
    lng: number;
    areaLabel: string;
  };
  rider: {
    name: string;
    phoneMasked: string;
    lat: number;
    lng: number;
    heading: number;
    updatedAt: string | null;
  } | null;
}

export interface OrderTrackingPatch {
  riderName?: string;
  riderPhone?: string;
  riderLat?: number | null;
  riderLng?: number | null;
  riderHeading?: number;
  riderLocationUpdatedAt?: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  etaMinutes?: number | null;
  status?: OrderStatus;
  trackingNote?: string;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roundHeading(value: number): number {
  const normalized = ((value % 360) + 360) % 360;
  return Math.round(normalized * 100) / 100;
}

export function validateCoordinates(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function parseOptionalCoord(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return roundCoord(num);
}

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (!validateCoordinates(lat1, lng1) || !validateCoordinates(lat2, lng2)) {
    return 0;
  }
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a =
    sinLat * sinLat + Math.cos(rLat1) * Math.cos(rLat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function estimateRiderEtaMinutes(
  distanceKm: number,
  avgSpeedKmh = 24
): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.05) {
    return 0;
  }
  const safeSpeed =
    Number.isFinite(avgSpeedKmh) && avgSpeedKmh > 0 ? avgSpeedKmh : 24;
  const rawMinutes = (distanceKm / safeSpeed) * 60;
  return Math.min(180, Math.max(2, Math.ceil(rawMinutes)));
}

export function calculateBearingDegrees(
  origin: GeoPoint,
  destination: GeoPoint
): number {
  if (
    !validateCoordinates(origin.lat, origin.lng) ||
    !validateCoordinates(destination.lat, destination.lng)
  ) {
    return 0;
  }
  if (
    Math.abs(origin.lat - destination.lat) < 1e-7 &&
    Math.abs(origin.lng - destination.lng) < 1e-7
  ) {
    return 0;
  }
  const lat1 = toRadians(origin.lat);
  const lat2 = toRadians(destination.lat);
  const dLng = toRadians(destination.lng - origin.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return roundHeading(toDegrees(Math.atan2(y, x)));
}

export function interpolateRoutePoint(
  origin: GeoPoint,
  destination: GeoPoint,
  progress: number
): InterpolatedRoutePoint {
  const t = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const lat = roundCoord(origin.lat + (destination.lat - origin.lat) * t);
  const lng = roundCoord(origin.lng + (destination.lng - origin.lng) * t);
  const heading = calculateBearingDegrees(origin, destination);
  return { lat, lng, heading };
}

export function deriveDefaultDestinationCoords(
  restaurant: Pick<Restaurant, 'latitude' | 'longitude'>,
  orderId: string
): GeoPoint {
  const baseLat =
    parseOptionalCoord(restaurant.latitude, -90, 90) ??
    DEFAULT_RESTAURANT_COORDS.latitude;
  const baseLng =
    parseOptionalCoord(restaurant.longitude, -180, 180) ??
    DEFAULT_RESTAURANT_COORDS.longitude;

  let hash = 0;
  for (let i = 0; i < orderId.length; i += 1) {
    hash = (hash * 31 + orderId.charCodeAt(i)) % 3600;
  }
  const angleRad = ((hash % 360) * Math.PI) / 180;
  const radiusDeg = 0.014 + ((hash % 11) * 0.0012);
  const lat = Math.max(-89.9, Math.min(89.9, baseLat + Math.sin(angleRad) * radiusDeg));
  const lng = Math.max(-179.9, Math.min(179.9, baseLng + Math.cos(angleRad) * radiusDeg));
  return { lat: roundCoord(lat), lng: roundCoord(lng) };
}

export function sanitizeRiderName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 80);
}

export function sanitizeRiderPhone(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 20);
}

export function sanitizeTrackingNote(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 200);
}

export function buildTrackingEvent(
  status: string,
  note?: string,
  timestamp?: string
): TrackingEvent {
  const cleanStatus = status.trim().toLowerCase() || 'pending';
  const label =
    (ORDER_STATUS_LABELS as Record<string, string>)[cleanStatus] ||
    cleanStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const cleanNote = sanitizeTrackingNote(note);
  const ts =
    typeof timestamp === 'string' && !Number.isNaN(new Date(timestamp).getTime())
      ? timestamp
      : new Date().toISOString();
  return cleanNote
    ? { status: cleanStatus, label, timestamp: ts, note: cleanNote }
    : { status: cleanStatus, label, timestamp: ts };
}

export function normalizeTrackingEvents(raw: unknown): TrackingEvent[] {
  if (!Array.isArray(raw)) return [];
  const normalized: TrackingEvent[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const status = typeof obj.status === 'string' ? obj.status.trim() : '';
    const timestamp = typeof obj.timestamp === 'string' ? obj.timestamp.trim() : '';
    if (!status || !timestamp || Number.isNaN(new Date(timestamp).getTime())) {
      continue;
    }
    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? sanitizeTrackingNote(obj.label).slice(0, 80)
        : (ORDER_STATUS_LABELS as Record<string, string>)[status] || status;
    const note = sanitizeTrackingNote(obj.note);
    normalized.push(note ? { status, label, timestamp, note } : { status, label, timestamp });
  }
  return normalized.slice(-50);
}

export function deriveAreaLabel(address?: string): string {
  if (!address || typeof address !== 'string') return 'Customer Location';
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const area = parts[parts.length - 1].replace(/\b\d{6}\b/g, '').trim();
    const prev = parts[parts.length - 2].replace(/^(flat|no\.?|plot|house|#)\s*[\w/-]+/i, '').trim();
    const candidate = prev && area && prev !== area ? `${prev}, ${area}` : area || prev;
    return candidate.slice(0, 48) || 'Customer Location';
  }
  const single = parts[0]
    .replace(/^\d+[\w/-]*\s*,?\s*/, '')
    .replace(/\b\d{6}\b/g, '')
    .trim();
  return single.slice(0, 40) || 'Customer Location';
}

export function constantTimeTokenEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function sanitizePublicTrackingPayload(
  order: Order,
  restaurant: Pick<Restaurant, 'name' | 'latitude' | 'longitude'>
): PublicTrackingPayload {
  const originLat =
    parseOptionalCoord(restaurant.latitude, -90, 90) ??
    DEFAULT_RESTAURANT_COORDS.latitude;
  const originLng =
    parseOptionalCoord(restaurant.longitude, -180, 180) ??
    DEFAULT_RESTAURANT_COORDS.longitude;

  const fallbackDest = deriveDefaultDestinationCoords(restaurant, order.id);
  const destLat = parseOptionalCoord(order.deliveryLat, -90, 90) ?? fallbackDest.lat;
  const destLng = parseOptionalCoord(order.deliveryLng, -180, 180) ?? fallbackDest.lng;

  const riderLat = parseOptionalCoord(order.riderLat, -90, 90);
  const riderLng = parseOptionalCoord(order.riderLng, -180, 180);
  const hasRider =
    order.orderType === 'delivery' &&
    Boolean(order.riderName?.trim() || (riderLat !== null && riderLng !== null));

  const effectiveRiderLat = riderLat ?? originLat;
  const effectiveRiderLng = riderLng ?? originLng;

  let distanceKm: number | null = null;
  let etaMinutes: number | null =
    typeof order.etaMinutes === 'number' && Number.isFinite(order.etaMinutes)
      ? Math.max(0, Math.round(order.etaMinutes))
      : null;

  if (order.orderType === 'delivery') {
    if (order.status === 'delivered') {
      distanceKm = 0;
      etaMinutes = 0;
    } else if (hasRider) {
      distanceKm = calculateHaversineKm(
        effectiveRiderLat,
        effectiveRiderLng,
        destLat,
        destLng
      );
      etaMinutes = estimateRiderEtaMinutes(distanceKm);
    } else {
      distanceKm = calculateHaversineKm(originLat, originLng, destLat, destLng);
      if (etaMinutes === null) {
        etaMinutes = estimateRiderEtaMinutes(distanceKm) + 10;
      }
    }
  }

  const events = normalizeTrackingEvents(order.trackingEvents);
  const trackingEvents =
    events.length > 0
      ? events
      : [buildTrackingEvent(order.status, undefined, order.createdAt)];

  const heading =
    typeof order.riderHeading === 'number' && Number.isFinite(order.riderHeading)
      ? roundHeading(order.riderHeading)
      : calculateBearingDegrees(
          { lat: effectiveRiderLat, lng: effectiveRiderLng },
          { lat: destLat, lng: destLng }
        );

  return {
    orderId: order.id,
    orderNumber: order.id,
    orderType: order.orderType,
    status: order.status,
    etaMinutes,
    distanceKm,
    trackingEvents,
    restaurant: {
      name: restaurant.name,
      lat: originLat,
      lng: originLng,
    },
    destination: {
      lat: destLat,
      lng: destLng,
      areaLabel: deriveAreaLabel(order.deliveryAddress),
    },
    rider: hasRider
      ? {
          name: sanitizeRiderName(order.riderName) || 'Delivery Partner',
          phoneMasked: maskPhoneNumber(order.riderPhone || ''),
          lat: effectiveRiderLat,
          lng: effectiveRiderLng,
          heading,
          updatedAt: order.riderLocationUpdatedAt ?? null,
        }
      : null,
  };
}

export function validateTrackingPatch(rawBody: unknown):
  | { ok: true; value: OrderTrackingPatch }
  | { ok: false; error: string; code: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      ok: false,
      error: 'Request body must be a JSON object.',
      code: 'INVALID_PAYLOAD',
    };
  }

  const body = rawBody as Record<string, unknown>;
  const patch: OrderTrackingPatch = {};
  let hasField = false;

  if (body.riderName !== undefined) {
    if (typeof body.riderName !== 'string') {
      return { ok: false, error: 'riderName must be a string.', code: 'INVALID_RIDER_NAME' };
    }
    patch.riderName = sanitizeRiderName(body.riderName);
    hasField = true;
  }

  if (body.riderPhone !== undefined) {
    if (typeof body.riderPhone !== 'string') {
      return { ok: false, error: 'riderPhone must be a string.', code: 'INVALID_RIDER_PHONE' };
    }
    patch.riderPhone = sanitizeRiderPhone(body.riderPhone);
    hasField = true;
  }

  const hasRiderLat = body.riderLat !== undefined && body.riderLat !== null;
  const hasRiderLng = body.riderLng !== undefined && body.riderLng !== null;
  if (hasRiderLat || hasRiderLng) {
    if (!validateCoordinates(body.riderLat, body.riderLng)) {
      return {
        ok: false,
        error: 'Rider GPS coordinates must be finite numbers with lat in [-90, 90] and lng in [-180, 180].',
        code: 'INVALID_COORDINATES',
      };
    }
    patch.riderLat = roundCoord(body.riderLat as number);
    patch.riderLng = roundCoord(body.riderLng as number);
    hasField = true;
  }

  const hasDeliveryLat = body.deliveryLat !== undefined && body.deliveryLat !== null;
  const hasDeliveryLng = body.deliveryLng !== undefined && body.deliveryLng !== null;
  if (hasDeliveryLat || hasDeliveryLng) {
    if (!validateCoordinates(body.deliveryLat, body.deliveryLng)) {
      return {
        ok: false,
        error: 'Delivery coordinates must be finite numbers with lat in [-90, 90] and lng in [-180, 180].',
        code: 'INVALID_COORDINATES',
      };
    }
    patch.deliveryLat = roundCoord(body.deliveryLat as number);
    patch.deliveryLng = roundCoord(body.deliveryLng as number);
    hasField = true;
  }

  if (body.riderHeading !== undefined) {
    if (typeof body.riderHeading !== 'number' || !Number.isFinite(body.riderHeading)) {
      return { ok: false, error: 'riderHeading must be a finite number.', code: 'INVALID_HEADING' };
    }
    patch.riderHeading = roundHeading(body.riderHeading);
    hasField = true;
  }

  if (body.status !== undefined) {
    if (
      typeof body.status !== 'string' ||
      !(ALLOWED_TRACKING_STATUSES as readonly string[]).includes(body.status)
    ) {
      return { ok: false, error: 'Invalid order status.', code: 'INVALID_STATUS' };
    }
    patch.status = body.status as OrderStatus;
    hasField = true;
  }

  if (body.trackingNote !== undefined) {
    if (typeof body.trackingNote !== 'string') {
      return { ok: false, error: 'trackingNote must be a string.', code: 'INVALID_NOTE' };
    }
    patch.trackingNote = sanitizeTrackingNote(body.trackingNote);
    hasField = true;
  }

  if (!hasField) {
    return { ok: false, error: 'Provide at least one tracking field to update.', code: 'EMPTY_PATCH' };
  }

  return { ok: true, value: patch };
}

export function applyTrackingPatchToOrder(
  order: Order,
  restaurant: Pick<Restaurant, 'latitude' | 'longitude'>,
  patch: OrderTrackingPatch,
  nowIso: string = new Date().toISOString()
): Order {
  const originLat =
    parseOptionalCoord(restaurant.latitude, -90, 90) ??
    DEFAULT_RESTAURANT_COORDS.latitude;
  const originLng =
    parseOptionalCoord(restaurant.longitude, -180, 180) ??
    DEFAULT_RESTAURANT_COORDS.longitude;

  const fallbackDest = deriveDefaultDestinationCoords(restaurant, order.id);
  const deliveryLat =
    patch.deliveryLat !== undefined && patch.deliveryLat !== null
      ? patch.deliveryLat
      : parseOptionalCoord(order.deliveryLat, -90, 90) ?? fallbackDest.lat;
  const deliveryLng =
    patch.deliveryLng !== undefined && patch.deliveryLng !== null
      ? patch.deliveryLng
      : parseOptionalCoord(order.deliveryLng, -180, 180) ?? fallbackDest.lng;

  const nextStatus = patch.status ?? order.status;
  const nextRiderName =
    patch.riderName !== undefined ? patch.riderName : order.riderName ?? '';
  const nextRiderPhone =
    patch.riderPhone !== undefined ? patch.riderPhone : order.riderPhone ?? '';

  const riderLat =
    patch.riderLat !== undefined && patch.riderLat !== null
      ? patch.riderLat
      : parseOptionalCoord(order.riderLat, -90, 90) ??
        (nextStatus === 'out_for_delivery' ? originLat : null);
  const riderLng =
    patch.riderLng !== undefined && patch.riderLng !== null
      ? patch.riderLng
      : parseOptionalCoord(order.riderLng, -180, 180) ??
        (nextStatus === 'out_for_delivery' ? originLng : null);

  let nextHeading = order.riderHeading ?? 0;
  if (patch.riderHeading !== undefined) {
    nextHeading = roundHeading(patch.riderHeading);
  } else if (riderLat !== null && riderLng !== null) {
    const prevLat = parseOptionalCoord(order.riderLat, -90, 90);
    const prevLng = parseOptionalCoord(order.riderLng, -180, 180);
    if (
      prevLat !== null &&
      prevLng !== null &&
      (Math.abs(prevLat - riderLat) > 1e-6 || Math.abs(prevLng - riderLng) > 1e-6)
    ) {
      nextHeading = calculateBearingDegrees(
        { lat: prevLat, lng: prevLng },
        { lat: riderLat, lng: riderLng }
      );
    } else {
      nextHeading = calculateBearingDegrees(
        { lat: riderLat, lng: riderLng },
        { lat: deliveryLat, lng: deliveryLng }
      );
    }
  }

  let etaMinutes = order.etaMinutes ?? null;
  if (nextStatus === 'delivered') {
    etaMinutes = 0;
  } else if (riderLat !== null && riderLng !== null) {
    const remainingKm = calculateHaversineKm(riderLat, riderLng, deliveryLat, deliveryLng);
    etaMinutes = estimateRiderEtaMinutes(remainingKm);
  } else if (order.orderType === 'delivery') {
    const totalKm = calculateHaversineKm(originLat, originLng, deliveryLat, deliveryLng);
    etaMinutes = estimateRiderEtaMinutes(totalKm) + 10;
  }

  const locationChanged =
    patch.riderLat !== undefined ||
    patch.riderLng !== undefined ||
    (nextStatus === 'out_for_delivery' && !order.riderLocationUpdatedAt);

  const riderLocationUpdatedAt = locationChanged
    ? nowIso
    : order.riderLocationUpdatedAt ?? null;

  const existingEvents = normalizeTrackingEvents(order.trackingEvents);
  const nextEvents = [...existingEvents];
  const shouldAppendStatusEvent =
    (patch.status !== undefined && patch.status !== order.status) ||
    Boolean(patch.trackingNote) ||
    (existingEvents.length === 0 && nextStatus !== order.status);

  if (shouldAppendStatusEvent) {
    const note =
      patch.trackingNote ||
      (patch.status === 'out_for_delivery' && nextRiderName
        ? `Assigned to ${nextRiderName}`
        : undefined);
    nextEvents.push(buildTrackingEvent(nextStatus, note, nowIso));
  } else if (
    patch.riderLat !== undefined &&
    patch.riderLng !== undefined &&
    existingEvents.length === 0
  ) {
    nextEvents.push(buildTrackingEvent(nextStatus, 'Rider GPS initialized', nowIso));
  }

  return {
    ...order,
    status: nextStatus,
    riderName: nextRiderName,
    riderPhone: nextRiderPhone,
    riderLat,
    riderLng,
    riderHeading: nextHeading,
    riderLocationUpdatedAt,
    deliveryLat,
    deliveryLng,
    etaMinutes,
    trackingEvents: nextEvents.slice(-50),
  };
}

type LocalTrackingStore = Record<string, Order>;

function getLocalTrackingStore(): LocalTrackingStore {
  const g = globalThis as typeof globalThis & {
    __thalideskLocalOrderTrackingOverrides?: LocalTrackingStore;
  };
  if (!g.__thalideskLocalOrderTrackingOverrides) {
    g.__thalideskLocalOrderTrackingOverrides = {};
  }
  return g.__thalideskLocalOrderTrackingOverrides;
}

export function getLocalOrderTrackingOverride(orderId: string): Order | undefined {
  return getLocalTrackingStore()[orderId];
}

export function setLocalOrderTrackingOverride(order: Order): Order {
  getLocalTrackingStore()[order.id] = order;
  return order;
}

export function clearLocalOrderTrackingOverrides(): void {
  const store = getLocalTrackingStore();
  for (const key of Object.keys(store)) {
    delete store[key];
  }
}

export function formatRelativePingAgo(isoString: string | null | undefined, nowMs: number): string {
  if (!isoString) return 'Waiting for ping';
  const parsed = new Date(isoString).getTime();
  if (Number.isNaN(parsed)) return 'Just now';
  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}
