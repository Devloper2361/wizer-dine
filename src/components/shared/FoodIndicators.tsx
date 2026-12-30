'use client';

import React, { useState, useRef } from 'react';
import { UtensilsCrossed, Upload, X, Link as LinkIcon } from 'lucide-react';
import { isSafeImageUrl, hexToRgba } from '@/src/lib/billing';
import { validateImageUpload } from '@/src/lib/security';

export function FoodTypeBadge({
  isVeg,
  size = 'sm',
  showLabel = false,
}: {
  isVeg: boolean;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}) {
  const boxSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const dotSize = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';

  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      <span
        className={`${boxSize} inline-flex items-center justify-center rounded-[3px] border-[1.5px] ${
          isVeg ? 'border-emerald-700' : 'border-red-700'
        } bg-white`}
        title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
        aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      >
        {isVeg ? (
          <span className={`${dotSize} rounded-full bg-emerald-700`} />
        ) : (
          <span
            className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-red-700"
            aria-hidden="true"
          />
        )}
      </span>
      {showLabel && (
        <span
          className={`text-xs font-medium ${
            isVeg ? 'text-emerald-800' : 'text-red-800'
          }`}
        >
          {isVeg ? 'Veg' : 'Non-Veg'}
        </span>
      )}
    </span>
  );
}

export function RestaurantMonogram({
  name,
  logoUrl,
  primaryColor,
  size = 'md',
}: {
  name: string;
  logoUrl: string;
  primaryColor: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter((w) => /^[a-z0-9]/i.test(w))
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'R';

  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-xs rounded-lg'
      : size === 'lg'
        ? 'w-16 h-16 text-xl rounded-xl'
        : 'w-10 h-10 text-sm rounded-lg';

  const canRender = !failed && isSafeImageUrl(logoUrl);

  if (canRender) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} object-cover border border-slate-200 bg-white shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} inline-flex items-center justify-center font-bold text-white shrink-0 tracking-tight select-none`}
      style={{ backgroundColor: primaryColor }}
      aria-label={`${name} logo`}
    >
      {initials}
    </div>
  );
}

export function SafeFoodImage({
  src,
  alt,
  accentColor = '#C2410C',
  className = '',
  compact = false,
}: {
  src: string;
  alt: string;
  accentColor?: string;
  className?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const canRender = !failed && isSafeImageUrl(src);

  if (canRender) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const label = alt
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center select-none relative overflow-hidden ${className}`}
      style={{
        background: `radial-gradient(circle at 20% 15%, ${hexToRgba(accentColor, 0.22)} 0%, transparent 55%), linear-gradient(145deg, ${hexToRgba(accentColor, 0.14)} 0%, #F5F2EC 60%, ${hexToRgba(accentColor, 0.08)} 100%)`,
      }}
      role="img"
      aria-label={alt}
    >
      <UtensilsCrossed
        className={compact ? 'w-5 h-5 mb-0.5' : 'w-6 h-6 mb-1'}
        style={{ color: accentColor, opacity: 0.78 }}
        aria-hidden="true"
      />
      {!compact && (
        <span
          className="text-[11px] font-semibold tracking-wider"
          style={{ color: accentColor, opacity: 0.88 }}
        >
          {label}
        </span>
      )}
    </div>
  );
}

export function ImageUploadField({
  label,
  value,
  onChange,
  placeholder = 'https://... or /images/...',
  accentColor = '#0F172A',
  onUploadFile,
  cloudMode = false,
}: {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  placeholder?: string;
  accentColor?: string;
  onUploadFile?: (file: File) => Promise<string | null>;
  cloudMode?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;
    setError('');
    const validation = validateImageUpload({
      mimeType: file.type,
      size: file.size,
      fileName: file.name,
    });
    if (!validation.valid) {
      setError(validation.error || 'Upload only JPG, PNG, or WebP images (max 3 MB).');
      return;
    }

    if (onUploadFile) {
      setUploading(true);
      try {
        const uploadedUrl = await onUploadFile(file);
        if (uploadedUrl) {
          onChange(uploadedUrl);
          return;
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Cloud upload failed. Please try again.'
        );
        return;
      } finally {
        setUploading(false);
      }
    }

    // Demo Mode / local fallback: base64 Data URL
    if (file.size > 1.5 * 1024 * 1024) {
      setError('Keep uploaded images under 1.5 MB for local storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange(reader.result);
      }
    };
    reader.onerror = () => setError('Could not read selected file.');
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-slate-700">{label}</label>
      <div className="flex items-start gap-3">
        <div className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
          <SafeFoodImage src={value} alt={label} accentColor={accentColor} compact />
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={value}
                onChange={(e) => {
                  setError('');
                  onChange(e.target.value);
                }}
                placeholder={placeholder}
                className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
              {value && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  aria-label={`Clear ${label}`}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFile}
              className="sr-only"
              aria-label={`Upload ${label}`}
            />
          </div>
          {error ? (
            <p className="text-[11px] text-red-600">{error}</p>
          ) : (
            <p className="text-[11px] text-slate-500">
              {cloudMode
                ? 'Paste an image URL or upload JPG, PNG, or WebP to Supabase Storage (max 3 MB).'
                : 'Paste an image URL or upload JPG, PNG, or WebP (max 1.5 MB local preview).'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
