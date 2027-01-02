'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  ChefHat,
  Clock,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_KDS_OVERDUE_MINUTES,
  DEFAULT_KDS_WARN_MINUTES,
  KDS_MAX_STATIONS,
  KDS_MAX_STATION_LENGTH,
  sanitizeKdsStations,
  validateKdsThresholds,
} from '@/src/lib/kdsEngine';

interface KdsSettingsModalProps {
  initialStations: string[];
  initialWarnMinutes: number;
  initialOverdueMinutes: number;
  accentColor: string;
  onClose: () => void;
  onSave: (next: {
    stations: string[];
    warnMinutes: number;
    overdueMinutes: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function KdsSettingsModal({
  initialStations,
  initialWarnMinutes,
  initialOverdueMinutes,
  accentColor,
  onClose,
  onSave,
}: KdsSettingsModalProps) {
  const [stations, setStations] = useState<string[]>(() =>
    initialStations.length > 0 ? [...initialStations] : ['Hot Kitchen']
  );
  const [newStationName, setNewStationName] = useState('');
  const [warnMinutes, setWarnMinutes] = useState<string>(
    String(initialWarnMinutes || DEFAULT_KDS_WARN_MINUTES)
  );
  const [overdueMinutes, setOverdueMinutes] = useState<string>(
    String(initialOverdueMinutes || DEFAULT_KDS_OVERDUE_MINUTES)
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAddStation = () => {
    const trimmed = newStationName.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    if (stations.length >= KDS_MAX_STATIONS) {
      setError(`Maximum ${KDS_MAX_STATIONS} kitchen stations are allowed.`);
      return;
    }
    if (trimmed.length > KDS_MAX_STATION_LENGTH) {
      setError(`Station names must be ${KDS_MAX_STATION_LENGTH} characters or fewer.`);
      return;
    }
    if (stations.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setError(`"${trimmed}" is already in your station list.`);
      return;
    }
    setStations((prev) => [...prev, trimmed]);
    setNewStationName('');
    setError(null);
  };

  const handleRenameStation = (index: number, value: string) => {
    setStations((prev) => prev.map((st, idx) => (idx === index ? value : st)));
    if (error) setError(null);
  };

  const handleRemoveStation = (index: number) => {
    if (stations.length <= 1) {
      setError('At least 1 kitchen station is required.');
      return;
    }
    setStations((prev) => prev.filter((_, idx) => idx !== index));
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stationsCheck = sanitizeKdsStations(stations);
    if (!stationsCheck.ok) {
      setError(stationsCheck.error);
      return;
    }
    const thresholdCheck = validateKdsThresholds(Number(warnMinutes), Number(overdueMinutes));
    if (!thresholdCheck.ok) {
      setError(thresholdCheck.error);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await onSave({
        stations: stationsCheck.stations,
        warnMinutes: thresholdCheck.warnMinutes,
        overdueMinutes: thresholdCheck.overdueMinutes,
      });
      if (!result.ok) {
        setError(result.error || 'Could not save KDS settings.');
        return;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save KDS settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kds-settings-title"
      data-testid="kds-settings-modal"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <ChefHat className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="kds-settings-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                KDS Stations &amp; SLA Timers
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Configure kitchen prep lines and warning thresholds
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close KDS settings"
            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Prep Stations ({stations.length}/{KDS_MAX_STATIONS})
              </h3>
              <span className="text-[11px] text-slate-400">
                Max {KDS_MAX_STATION_LENGTH} chars each
              </span>
            </div>

            <div className="space-y-2">
              {stations.map((station, index) => (
                <div key={`station-${index}`} className="flex items-center gap-2">
                  <span className="w-6 text-center text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                    {index + 1}
                  </span>
                  <input
                    type="text"
                    value={station}
                    maxLength={KDS_MAX_STATION_LENGTH}
                    onChange={(e) => handleRenameStation(index, e.target.value)}
                    aria-label={`Kitchen station ${index + 1}`}
                    className="flex-1 h-10 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveStation(index)}
                    disabled={stations.length <= 1}
                    aria-label={`Remove ${station}`}
                    className="w-10 h-10 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center shrink-0 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {stations.length < KDS_MAX_STATIONS && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newStationName}
                  maxLength={KDS_MAX_STATION_LENGTH}
                  onChange={(e) => setNewStationName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddStation();
                    }
                  }}
                  placeholder="Add station (e.g., Chaat Counter)"
                  className="flex-1 h-10 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-500"
                />
                <button
                  type="button"
                  onClick={handleAddStation}
                  className="h-10 px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            )}
          </section>

          <section className="space-y-3 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Ticket SLA Timer Thresholds
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Tickets turn amber at Warning minutes and pulse rose at Overdue minutes.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                  Warning Alert (mins)
                </span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={warnMinutes}
                  onChange={(e) => {
                    setWarnMinutes(e.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full h-10 rounded-lg border border-amber-300 bg-white px-3 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-400/30"
                />
                <span className="block text-[11px] text-amber-700">Allowed: 1–60 mins</span>
              </label>

              <label className="block rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-rose-800">
                  Overdue Alert (mins)
                </span>
                <input
                  type="number"
                  min={2}
                  max={120}
                  step={1}
                  value={overdueMinutes}
                  onChange={(e) => {
                    setOverdueMinutes(e.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full h-10 rounded-lg border border-rose-300 bg-white px-3 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-400/30"
                />
                <span className="block text-[11px] text-rose-700">Allowed: 2–120 mins</span>
              </label>
            </div>
          </section>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-4 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 transition hover:opacity-95 disabled:opacity-60"
            style={{ backgroundColor: accentColor }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
