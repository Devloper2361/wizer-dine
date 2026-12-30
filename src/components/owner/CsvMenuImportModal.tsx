'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { SAMPLE_MENU_CSV, parseMenuImportCsv } from '@/src/lib/csv';
import { formatINR } from '@/src/lib/billing';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import type { BulkMenuImportItem, Category, Restaurant } from '@/src/types';

interface CsvMenuImportModalProps {
  restaurant: Restaurant;
  existingCategories: Category[];
  onClose: () => void;
  onConfirmImport: (items: BulkMenuImportItem[]) => Promise<void> | void;
}

export function CsvMenuImportModal({
  restaurant,
  existingCategories,
  onClose,
  onConfirmImport,
}: CsvMenuImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [rawCsv, setRawCsv] = useState<string>('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    if (!rawCsv) return null;
    return parseMenuImportCsv(rawCsv, existingCategories);
  }, [rawCsv, existingCategories]);

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_MENU_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${restaurant.slug || 'thalidesk'}-sample-menu.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawCsv(content);
    };
    reader.onerror = () => {
      setImportError('Could not read the selected CSV file.');
    };
    reader.readAsText(file);
  };

  const handleConfirm = async () => {
    if (!parsed || parsed.validItems.length === 0 || importing) return;
    setImportError(null);
    setImporting(true);
    try {
      await onConfirmImport(parsed.validItems);
      onClose();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to import menu items.'
      );
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
      data-testid="csv-import-modal"
    >
      <div className="bg-white rounded-2xl border border-zinc-200/80 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-zinc-900 shrink-0" />
            <div className="min-w-0">
              <h2
                id="csv-import-title"
                className="text-base font-bold text-zinc-900 truncate"
              >
                Bulk Import Menu CSV
              </h2>
              <p className="text-xs text-zinc-500 truncate">
                Scoped to {restaurant.name} ({restaurant.id}) · Missing categories are created automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk CSV importer"
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto max-h-[70vh] p-6 space-y-4">
          {/* Upload Controls & Sample Download */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900">
                Upload a <code className="font-mono">.csv</code> menu file
              </p>
              <p className="text-[11px] text-slate-500">
                Columns:{' '}
                <code className="font-mono text-slate-700">
                  category,name,description,price,isVeg,imageUrl,inStock
                </code>
              </p>
              {fileName && (
                <p className="text-[11px] font-medium text-emerald-700">
                  Loaded: {fileName}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadSample}
                data-testid="download-sample-csv-button"
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download Sample CSV
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                aria-label="Upload menu CSV file"
                data-testid="csv-file-input"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {fileName ? 'Choose Another CSV' : 'Upload CSV File'}
              </button>
            </div>
          </div>

          {importError && (
            <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {importError}
            </div>
          )}

          {parsed?.headerError && (
            <div
              data-testid="csv-header-error"
              className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2.5 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{parsed.headerError}</span>
            </div>
          )}

          {/* Summary Bar */}
          {parsed && !parsed.headerError && (
            <div className="space-y-3">
              <div
                data-testid="csv-preview-summary"
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {parsed.validCount} Valid {parsed.validCount === 1 ? 'Row' : 'Rows'}
                </span>
                {parsed.errorCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-red-800 font-semibold inline-flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {parsed.errorCount} {parsed.errorCount === 1 ? 'Error' : 'Errors'} (skipped)
                  </span>
                )}
                {parsed.newCategories.length > 0 && (
                  <span className="px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-900 font-medium">
                    +{parsed.newCategories.length} New{' '}
                    {parsed.newCategories.length === 1 ? 'Category' : 'Categories'}:{' '}
                    {parsed.newCategories.join(', ')}
                  </span>
                )}
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-3 py-2.5 w-12">Row</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Dish</th>
                      <th className="px-3 py-2.5 text-right">Price</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsed.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        data-testid={`csv-row-${row.rowNumber}`}
                        className={row.valid ? 'bg-white' : 'bg-red-50/70'}
                      >
                        <td className="px-3 py-2.5 font-mono text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.valid ? (
                            <span className="text-emerald-700 font-semibold">Valid</span>
                          ) : (
                            <div className="text-red-700">
                              <span className="font-semibold">Error</span>
                              <div className="text-[11px] font-normal max-w-[200px]">
                                {row.errors.join(' · ')}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-medium text-slate-900">
                            {row.categoryName || '—'}
                          </span>
                          {row.valid && row.isNewCategory && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                              New
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 max-w-[260px]">
                          <div className="font-semibold text-slate-900 truncate">
                            {row.name || '—'}
                          </div>
                          {row.description && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {row.description}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {row.valid ? formatINR(row.price) : row.rawPrice || '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            <FoodTypeBadge isVeg={row.isVeg} size="sm" />
                            <span className="text-[11px] text-slate-600">
                              {row.isVeg ? 'Veg' : 'Non-Veg'}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600 whitespace-nowrap">
                          {row.inStock ? 'In Stock' : 'Sold Out'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!parsed && (
            <div className="py-10 px-4 text-center rounded-xl border border-slate-200 bg-white">
              <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">
                Ready to onboard a menu in seconds
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Download the sample CSV template, fill in your restaurant&apos;s dishes,
                and upload it above to preview valid rows and errors before importing.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-zinc-200/80 bg-zinc-50/90 shrink-0">
          <p className="text-[11px] text-zinc-500">
            Invalid rows are automatically skipped when importing.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsed || parsed.validCount === 0 || importing}
              onClick={() => void handleConfirm()}
              data-testid="confirm-csv-import-button"
              className="h-9 px-4 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {importing
                ? 'Importing...'
                : parsed && parsed.validCount > 0
                  ? `Confirm Import (${parsed.validCount} ${parsed.validCount === 1 ? 'Item' : 'Items'})`
                  : 'Confirm Import'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
