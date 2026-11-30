import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  Check,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import type { KnowledgeDocument } from '../types/nirnay';
import { api } from '../services/api';

interface KnowledgeBasePageProps {
  documents: KnowledgeDocument[];
  selectedDocIds: string[];
  onToggleDocForStudio: (docId: string) => void;
  onDocumentsChanged: () => Promise<void>;
  onProceedToStudio: () => void;
}

function parseCsvRows(text: string): { headers: string[]; rows: string[][] } | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const cleanLine = (line: string, prefixRegex: RegExp) =>
    line.replace(prefixRegex, '').split(',').map((c) => c.trim());

  const headers = cleanLine(lines[0], /^Header:\s*/i);
  const rows = lines.slice(1, 51).map((line) => cleanLine(line, /^Row\s+\d+:\s*/i));
  return { headers, rows };
}

export function KnowledgeBasePage({
  documents,
  selectedDocIds,
  onToggleDocForStudio,
  onDocumentsChanged,
  onProceedToStudio,
}: KnowledgeBasePageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDocId, setActiveDocId] = useState<string | null>(documents[0]?.id ?? null);
  const [previewMode, setPreviewMode] = useState<'formatted' | 'raw'>('formatted');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredDocs = documents.filter((doc) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      doc.name.toLowerCase().includes(q) ||
      doc.summary.toLowerCase().includes(q) ||
      doc.extractedText.toLowerCase().includes(q)
    );
  });

  const activeDoc =
    filteredDocs.find((d) => d.id === activeDocId) ?? filteredDocs[0] ?? null;

  const parsedCsv = useMemo(() => {
    if (!activeDoc || activeDoc.fileType !== 'csv') return null;
    return parseCsvRows(activeDoc.extractedText);
  }, [activeDoc]);

  const uploadFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const created = await api.uploadDocument(file);
      await onDocumentsChanged();
      setActiveDocId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadFile(file);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await uploadFile(file);
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteDocument(id);
      await onDocumentsChanged();
      if (activeDocId === id) {
        setActiveDocId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  return (
    <div className="space-y-6">
      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`p-5 sm:p-6 rounded-xl nirnay-surface transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          dragging ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-500/10' : ''
        }`}
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Evidence & Document Repository
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            Drag and drop or upload PDF, CSV, and TXT files (max 5 MB). Extracted content is isolated as untrusted reference data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary disabled:opacity-60 cursor-pointer"
          >
            {uploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Extracting Text...
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                Upload PDF / CSV / TXT
              </>
            )}
          </button>
          {selectedDocIds.length > 0 && (
            <button
              type="button"
              onClick={onProceedToStudio}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
            >
              Use {selectedDocIds.length} in Studio
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Document List */}
        <div className="lg:col-span-5 rounded-xl nirnay-surface overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800/80">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search filenames or extracted contents..."
                className="w-full pl-9 pr-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching documents found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[540px] overflow-y-auto">
              {filteredDocs.map((doc) => {
                const isActive = activeDoc?.id === doc.id;
                const isSelectedForStudio = selectedDocIds.includes(doc.id);
                const Icon = doc.fileType === 'csv' ? FileSpreadsheet : FileText;
                return (
                  <div
                    key={doc.id}
                    onClick={() => setActiveDocId(doc.id)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-indigo-50/70 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {doc.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)}
                            {doc.rowCount !== undefined ? ` · ${doc.rowCount} rows` : ''}
                            {doc.pageCount !== undefined ? ` · ${doc.pageCount} pages` : ''}
                            {doc.isIllustrativeSample ? ' · Illustrative' : ''}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(doc.id);
                        }}
                        title="Delete document"
                        aria-label={`Delete ${doc.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {doc.summary}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleDocForStudio(doc.id);
                        }}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          isSelectedForStudio
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                            isSelectedForStudio
                              ? 'liquid-glass-btn-primary text-white'
                              : 'border-slate-400/50 dark:border-white/25'
                          }`}
                        >
                          {isSelectedForStudio && <Check className="w-2.5 h-2.5" />}
                        </span>
                        {isSelectedForStudio ? 'Selected for Studio' : 'Attach to Studio'}
                      </button>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {new Date(doc.uploadedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Document Preview Panel */}
        <div className="lg:col-span-7 rounded-xl nirnay-surface overflow-hidden">
          {!activeDoc ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a document on the left to inspect its extracted content and citations.
            </div>
          ) : (
            <div>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {activeDoc.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeDoc.summary}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {parsedCsv && (
                    <div className="flex items-center p-0.5 rounded-lg liquid-glass-control">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('formatted')}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                          previewMode === 'formatted'
                            ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                            : 'border border-transparent text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Table
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('raw')}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                          previewMode === 'raw'
                            ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                            : 'border border-transparent text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Raw Text
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleDocForStudio(activeDoc.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn whitespace-nowrap cursor-pointer"
                  >
                    {selectedDocIds.includes(activeDoc.id) ? 'Selected for Analysis' : 'Select for Analysis'}
                  </button>
                </div>
              </div>

              <div className="p-5">
                {parsedCsv && previewMode === 'formatted' ? (
                  <div className="overflow-x-auto border border-white/40 dark:border-white/12 rounded-lg max-h-[460px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 liquid-glass-control border-b border-white/40 dark:border-white/12">
                        <tr>
                          {parsedCsv.headers.map((h, i) => (
                            <th
                              key={i}
                              className="py-2.5 px-3 font-mono font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/25 dark:divide-white/10">
                        {parsedCsv.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-white/25 dark:hover:bg-white/[0.05]">
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre className="p-4 rounded-lg liquid-glass-control text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap overflow-y-auto max-h-[460px] leading-relaxed">
                    {activeDoc.extractedText}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
