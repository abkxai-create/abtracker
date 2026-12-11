import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { useProjects } from '../context/ProjectContext';
import {
  CompanyImportProgress,
  CompanyImportResult,
  CompanyImportRow,
} from '../types';
import {
  parseMultiplePhones,
  toCompanyCanonicalKey,
  toCanonicalDisplayCompanyName,
} from '../utils/companyUtils';
import {
  X,
  Upload,
  ClipboardPaste,
  FileSpreadsheet,
  Download,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  Phone,
  UserPlus,
  Search,
} from 'lucide-react';

interface CompanyImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenResetModal?: () => void;
  onImportComplete?: (result: CompanyImportResult) => void;
}

/**
 * Parses tab-separated (Excel clipboard) or comma-separated pasted text into a 2D string grid.
 * Correctly handles quoted multi-line cells copied directly from Excel (e.g. wrapped company names).
 */
function parsePastedTableText(rawText: string): string[][] {
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];

  // Detect delimiter: prefer tab if present (Excel copy-paste always uses tabs)
  const firstLine = text.split('\n')[0] || '';
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';') && !firstLine.includes(',')
    ? ';'
    : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"' && currentCell.length === 0) {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentCell.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim());
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim());
        if (currentRow.some((c) => c !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  currentRow.push(currentCell.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim());
  if (currentRow.some((c) => c !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

/**
 * Heuristic check: does row look like a header row rather than data?
 */
function looksLikeHeaderRow(row: string[]): boolean {
  const headerPatterns = [
    /^(#|no\.?|sr\.?|sl\.?|s\.?\s*no\.?|index|id)$/i,
    /company|legal|client|customer|account|contractor|name/i,
    /phone|mobile|tel|contact|whatsapp|number/i,
    /sales\s*person|sales\s*rep|sales|rep|owner|agent/i,
    /email|mail|remark|note/i,
  ];
  let matches = 0;
  for (const cell of row) {
    const val = String(cell ?? '').trim();
    if (!val) continue;
    if (headerPatterns.some((re) => re.test(val))) {
      matches++;
    }
  }
  return matches >= 2;
}

/**
 * Heuristic column detection when pasted/uploaded data has NO header row
 * (e.g. user copied rows 2-28 directly from Excel: "2 | ABCO CONTRACTING LLC | 0524231250 | OFFICE").
 */
function inferColumnsFromData(
  headers: string[],
  rows: Record<string, string>[]
): {
  companyName: string;
  phone: string;
  salesperson: string;
  contactPerson: string;
  email: string;
  remarks: string;
} {
  const sample = rows.slice(0, 20);
  const scores = headers.map((h) => {
    let numericIndexCount = 0;
    let phoneLikeCount = 0;
    let emailLikeCount = 0;
    let longTextCount = 0;
    let shortRepeatedCount = 0;
    const uniqueVals = new Set<string>();
    let nonEmpty = 0;

    for (const r of sample) {
      const val = String(r[h] ?? '').trim();
      if (!val) continue;
      nonEmpty++;
      uniqueVals.add(val.toLowerCase());

      if (/^\d{1,5}$/.test(val)) {
        numericIndexCount++;
      } else if (/@/.test(val) && /\./.test(val)) {
        emailLikeCount++;
      } else {
        const parsedPhones = parseMultiplePhones(val);
        const digitRatio = val.replace(/\D/g, '').length / Math.max(1, val.length);
        if (parsedPhones.all.length > 0 && digitRatio >= 0.55) {
          phoneLikeCount++;
        } else if (val.length >= 10) {
          longTextCount++;
        } else {
          shortRepeatedCount++;
        }
      }
    }

    const isLikelyIndex = nonEmpty > 0 && numericIndexCount / nonEmpty >= 0.8;
    const isLikelyPhone = nonEmpty > 0 && phoneLikeCount / nonEmpty >= 0.5;
    const isLikelyEmail = nonEmpty > 0 && emailLikeCount / nonEmpty >= 0.5;
    const repetitionRatio = nonEmpty > 1 ? uniqueVals.size / nonEmpty : 1;

    return {
      header: h,
      isLikelyIndex,
      isLikelyPhone,
      isLikelyEmail,
      longTextCount,
      shortRepeatedCount,
      repetitionRatio,
      nonEmpty,
    };
  });

  const phoneCol = scores.find((s) => s.isLikelyPhone)?.header || '';
  const emailCol = scores.find((s) => s.isLikelyEmail)?.header || '';

  const textCandidates = scores.filter(
    (s) => !s.isLikelyIndex && s.header !== phoneCol && s.header !== emailCol && s.nonEmpty > 0
  );

  // Company name usually has the highest distinct long text count
  const sortedForCompany = [...textCandidates].sort(
    (a, b) => b.longTextCount - a.longTextCount || b.repetitionRatio - a.repetitionRatio
  );
  const companyCol = sortedForCompany[0]?.header || '';

  // Salesperson is usually a remaining text column with lower cardinality (e.g. repeated "OFFICE", rep names)
  const remainingForSp = textCandidates.filter((c) => c.header !== companyCol);
  const sortedForSp = [...remainingForSp].sort(
    (a, b) => a.repetitionRatio - b.repetitionRatio || b.shortRepeatedCount - a.shortRepeatedCount
  );
  const spCol = sortedForSp[0]?.header || '';

  return {
    companyName: companyCol,
    phone: phoneCol,
    salesperson: spCol,
    contactPerson: '',
    email: emailCol,
    remarks: '',
  };
}

export const CompanyImportModal: React.FC<CompanyImportModalProps> = ({
  isOpen,
  onClose,
  onOpenResetModal,
  onImportComplete,
}) => {
  const {
    companies,
    allProjectsEver,
    salespersons,
    activeSalespersons,
    bulkImportCompanies,
  } = useProjects();

  const [step, setStep] = useState<'source' | 'preview' | 'result'>('source');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [sourceLabel, setSourceLabel] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [rawGrid, setRawGrid] = useState<string[][]>([]);
  const [hasHeaderRow, setHasHeaderRow] = useState<boolean>(true);
  const [headerRowIndex, setHeaderRowIndex] = useState<number>(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);

  const [mapping, setMapping] = useState({
    companyName: '',
    phone: '',
    salesperson: '',
    contactPerson: '',
    email: '',
    remarks: '',
  });
  const [showOptionalFields, setShowOptionalFields] = useState(false);

  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'merge'>('merge');
  const [fallbackSalespersonId, setFallbackSalespersonId] = useState<string>('');
  const [previewFilter, setPreviewFilter] = useState<'all' | 'multi' | 'duplicates' | 'issues'>('all');
  const [previewSearch, setPreviewSearch] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<CompanyImportProgress | null>(null);
  const [result, setResult] = useState<CompanyImportResult | null>(null);

  const resetState = () => {
    setStep('source');
    setSourceLabel('');
    setPastedText('');
    setRawGrid([]);
    setHasHeaderRow(true);
    setHeaderRowIndex(0);
    setHeaders([]);
    setParsedRows([]);
    setMapping({
      companyName: '',
      phone: '',
      salesperson: '',
      contactPerson: '',
      email: '',
      remarks: '',
    });
    setShowOptionalFields(false);
    setPreviewFilter('all');
    setPreviewSearch('');
    setError(null);
    setImporting(false);
    setProgress(null);
    setResult(null);
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  // Build normalized headers and row objects from raw 2D grid
  const buildFromGrid = (grid: string[][], useHeader: boolean, hdrIdx: number) => {
    if (!grid || grid.length === 0) {
      setError('No rows detected in the provided data.');
      return;
    }

    const maxCols = grid.reduce((max, r) => Math.max(max, r.length), 0);
    if (maxCols === 0) {
      setError('No columns detected.');
      return;
    }

    const detectedHeaders: string[] = [];
    const counts = new Map<string, number>();

    if (useHeader) {
      const hdrRow = grid[hdrIdx] || [];
      for (let c = 0; c < maxCols; c++) {
        let name = String(hdrRow[c] ?? '').trim();
        if (!name) name = `Column ${c + 1}`;
        const seen = counts.get(name) || 0;
        counts.set(name, seen + 1);
        detectedHeaders.push(seen === 0 ? name : `${name} (${seen + 1})`);
      }
    } else {
      for (let c = 0; c < maxCols; c++) {
        detectedHeaders.push(`Column ${c + 1}`);
      }
    }

    const startRow = useHeader ? hdrIdx + 1 : 0;
    const rows: Record<string, string>[] = [];
    for (let r = startRow; r < grid.length; r++) {
      const row = grid[r];
      if (!row || !row.some((cell) => String(cell ?? '').trim() !== '')) continue;
      const obj: Record<string, string> = {};
      detectedHeaders.forEach((h, cIdx) => {
        obj[h] = String(row[cIdx] ?? '').trim();
      });
      rows.push(obj);
    }

    if (rows.length === 0) {
      setError('No data rows found below the header row.');
      return;
    }

    setHeaders(detectedHeaders);
    setParsedRows(rows);
    setHasHeaderRow(useHeader);
    setHeaderRowIndex(hdrIdx);

    if (useHeader) {
      const autoMap = {
        companyName:
          detectedHeaders.find((k) =>
            /company|legal|client|customer|contractor|account/i.test(k)
          ) || '',
        phone:
          detectedHeaders.find((k) =>
            /phone|mobile|tel|whatsapp|contact\s*no|number/i.test(k)
          ) || '',
        salesperson:
          detectedHeaders.find((k) =>
            /sales\s*person|sales\s*rep|sales\s*agent|sales\s*man|salesperson|sales/i.test(k)
          ) || '',
        contactPerson:
          detectedHeaders.find((k) => /contact\s*person|person|pic|attn/i.test(k)) || '',
        email: detectedHeaders.find((k) => /email|e-mail/i.test(k)) || '',
        remarks: detectedHeaders.find((k) => /remark|note|comment/i.test(k)) || '',
      };

      // Fallback to data-shape inference if headers didn't match company/phone
      if (!autoMap.companyName && !autoMap.phone) {
        setMapping(inferColumnsFromData(detectedHeaders, rows));
      } else {
        setMapping(autoMap);
      }
    } else {
      setMapping(inferColumnsFromData(detectedHeaders, rows));
    }

    setError(null);
    setStep('preview');
  };

  // File Upload Handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSourceLabel(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        const wb = XLSX.read(buffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        // raw: false preserves formatted text strings like leading-zero UAE phone numbers ("0524231250")
        const raw2D: any[][] = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          defval: '',
          raw: false,
        });

        const grid: string[][] = raw2D
          .map((row) =>
            Array.isArray(row)
              ? row.map((cell) =>
                  String(cell ?? '')
                    .replace(/\r?\n+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                )
              : []
          )
          .filter((row) => row.some((c) => c !== ''));

        if (grid.length === 0) {
          setError('The uploaded spreadsheet is empty.');
          return;
        }

        // Locate best header row in first 15 rows
        let detectedHeaderIdx = 0;
        let foundHeader = false;
        for (let r = 0; r < Math.min(grid.length, 15); r++) {
          if (looksLikeHeaderRow(grid[r])) {
            detectedHeaderIdx = r;
            foundHeader = true;
            break;
          }
        }

        setRawGrid(grid);
        buildFromGrid(grid, foundHeader, detectedHeaderIdx);
      } catch (err: any) {
        setError('Could not read spreadsheet: ' + (err?.message || 'Invalid file format'));
      }
    };
    reader.readAsArrayBuffer(file);
    // Reset input so re-selecting same file works
    e.target.value = '';
  };

  // Paste from Excel Handler
  const handleParsePaste = () => {
    setError(null);
    const grid = parsePastedTableText(pastedText);
    if (grid.length === 0) {
      setError('Paste at least one row from Excel or CSV before continuing.');
      return;
    }

    const firstRowIsHeader = grid.length > 1 && looksLikeHeaderRow(grid[0]);
    setSourceLabel(`Pasted Data (${grid.length} lines)`);
    setRawGrid(grid);
    buildFromGrid(grid, firstRowIsHeader, 0);
  };

  // Sample Template Download matching the user's Excel screenshot structure
  const handleDownloadTemplate = (format: 'xlsx' | 'csv') => {
    const sampleRows = [
      {
        '#': 1,
        'Company (Legal)': 'ABCO CONTRACTING LLC',
        Phone: '0524231250',
        SalesPerson: 'OFFICE',
      },
      {
        '#': 2,
        'Company (Legal)': 'AHK WORLDWIDE INTERIORS LLC',
        Phone: '0501011657/0569934694/0545613877',
        SalesPerson: 'OFFICE',
      },
      {
        '#': 3,
        'Company (Legal)': 'AL SHUJAA BUILDING CONTRACTING L.L.C',
        Phone: '0507274940/0547028600/0509423190',
        SalesPerson: 'OFFICE',
      },
      {
        '#': 4,
        'Company (Legal)': 'BAB ALZAWIYA BUILDING CONTRACTING L.L.C / AL LAMSA AL TURATHIA BLDG CONT',
        Phone: '0553401250',
        SalesPerson: 'OFFICE',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Companies');

    if (format === 'csv') {
      XLSX.writeFile(wb, 'AB_Tracker_Companies_Template.csv', { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, 'AB_Tracker_Companies_Template.xlsx', { bookType: 'xlsx' });
    }
  };

  // Build live preview rows with multi-phone splitting, duplicate check, and salesperson detection
  const existingKeysSet = useMemo(() => {
    const set = new Set<string>();
    companies.forEach((c) => {
      const k = toCompanyCanonicalKey(c.companyName);
      if (k) set.add(k);
    });
    return set;
  }, [companies]);

  const existingSpLowerSet = useMemo(() => {
    const set = new Set<string>();
    salespersons.forEach((s) => {
      if (s.name) set.add(s.name.trim().toLowerCase());
    });
    return set;
  }, [salespersons]);

  const previewItems = useMemo(() => {
    const seenKeysInFile = new Set<string>();
    return parsedRows.map((row, idx) => {
      const rawName = mapping.companyName ? String(row[mapping.companyName] ?? '').trim() : '';
      const displayName = rawName ? toCanonicalDisplayCompanyName(rawName) : '';
      const canonicalKey = displayName ? toCompanyCanonicalKey(displayName) : '';
      const rawPhone = mapping.phone ? String(row[mapping.phone] ?? '').trim() : '';
      const parsedPhones = parseMultiplePhones(rawPhone);
      const spName = mapping.salesperson ? String(row[mapping.salesperson] ?? '').trim() : '';
      const contactPerson = mapping.contactPerson ? String(row[mapping.contactPerson] ?? '').trim() : '';
      const email = mapping.email ? String(row[mapping.email] ?? '').trim() : '';
      const remarks = mapping.remarks ? String(row[mapping.remarks] ?? '').trim() : '';

      const isMissingName = !displayName;
      const isDuplicateInDb = Boolean(canonicalKey && existingKeysSet.has(canonicalKey));
      const isDuplicateInFile = Boolean(canonicalKey && seenKeysInFile.has(canonicalKey));
      if (canonicalKey) seenKeysInFile.add(canonicalKey);

      const willAutoCreateSp = Boolean(spName && !existingSpLowerSet.has(spName.toLowerCase()));

      return {
        rowNumber: idx + 1,
        companyName: displayName,
        rawPhone,
        primaryPhone: parsedPhones.primary,
        additionalPhones: parsedPhones.additional,
        salespersonName: spName,
        willAutoCreateSp,
        contactPerson,
        email,
        remarks,
        isMissingName,
        isDuplicateInDb,
        isDuplicateInFile,
        hasMultiPhone: parsedPhones.additional.length > 0,
      };
    });
  }, [parsedRows, mapping, existingKeysSet, existingSpLowerSet]);

  const summaryStats = useMemo(() => {
    let validCount = 0;
    let multiPhoneCount = 0;
    let totalExtraPhones = 0;
    let dbDuplicateCount = 0;
    let inFileDuplicateCount = 0;
    let missingNameCount = 0;
    const newSpMap = new Map<string, string>();

    for (const item of previewItems) {
      if (item.isMissingName) {
        missingNameCount++;
      } else {
        validCount++;
      }
      if (item.hasMultiPhone) {
        multiPhoneCount++;
        totalExtraPhones += item.additionalPhones.length;
      }
      if (item.isDuplicateInDb) dbDuplicateCount++;
      if (item.isDuplicateInFile) inFileDuplicateCount++;
      if (item.willAutoCreateSp && item.salespersonName) {
        const lower = item.salespersonName.toLowerCase();
        if (!newSpMap.has(lower)) newSpMap.set(lower, item.salespersonName);
      }
    }

    return {
      totalRows: previewItems.length,
      validCount,
      multiPhoneCount,
      totalExtraPhones,
      dbDuplicateCount,
      inFileDuplicateCount,
      missingNameCount,
      newSalespersons: Array.from(newSpMap.values()),
    };
  }, [previewItems]);

  const filteredPreviewItems = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    return previewItems.filter((item) => {
      if (previewFilter === 'multi' && !item.hasMultiPhone) return false;
      if (previewFilter === 'duplicates' && !item.isDuplicateInDb && !item.isDuplicateInFile) return false;
      if (previewFilter === 'issues' && !item.isMissingName) return false;

      if (q) {
        const matchesName = item.companyName.toLowerCase().includes(q);
        const matchesPhone =
          item.primaryPhone.toLowerCase().includes(q) ||
          item.additionalPhones.some((p) => p.toLowerCase().includes(q));
        const matchesSp = item.salespersonName.toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesSp) return false;
      }
      return true;
    });
  }, [previewItems, previewFilter, previewSearch]);

  // Execute Bulk Import
  const handleRunImport = async () => {
    if (!mapping.companyName || summaryStats.validCount === 0 || importing) return;
    setImporting(true);
    setError(null);
    setProgress({
      phase: 'companies',
      current: 0,
      total: summaryStats.validCount,
      message: 'Preparing company records...',
    });

    try {
      const rowsToImport: CompanyImportRow[] = previewItems
        .filter((item) => !item.isMissingName)
        .map((item) => ({
          companyName: item.companyName,
          rawPhone: item.rawPhone,
          mobile: item.primaryPhone,
          additionalMobiles: item.additionalPhones,
          salespersonName: item.salespersonName,
          contactPerson: item.contactPerson,
          email: item.email,
          remarks: item.remarks,
        }));

      const res = await bulkImportCompanies(
        rowsToImport,
        {
          duplicateMode,
          fallbackSalespersonId: fallbackSalespersonId || undefined,
        },
        (prog) => setProgress(prog)
      );

      setResult(res);
      setStep('result');
      onImportComplete?.(res);
    } catch (err: any) {
      setError(err?.message || 'Company import failed. Please check your permissions and try again.');
    } finally {
      setImporting(false);
    }
  };

  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : importing
      ? 12
      : 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={handleClose}
            className="fixed inset-0 bg-[#0B1526]/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative bg-white rounded-2xl shadow-xl border border-[#E2E8F0] max-w-5xl w-full max-h-[92vh] flex flex-col my-auto z-10 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE] rounded-lg shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#0F172A] truncate">
                    Import Companies
                  </h2>
                  <p className="text-xs text-[#64748B] truncate">
                    Upload Excel/CSV or paste directly from Excel — multi-number phone cells split automatically
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {step === 'source' &&
                  onOpenResetModal &&
                  (companies.length > 0 || allProjectsEver.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenResetModal();
                      }}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] border border-[#FECACA] rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Existing Data First</span>
                    </button>
                  )}
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleClose}
                  className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition cursor-pointer disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Step Indicator Bar */}
            <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center gap-3 text-xs">
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'source' ? 'text-[#2563EB]' : 'text-[#475467]'
                }`}
              >
                1. Source Data
              </span>
              <span className="text-[#CBD5E1]">/</span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'preview' ? 'text-[#2563EB]' : 'text-[#94A3B8]'
                }`}
              >
                2. Map Columns & Preview Phones
              </span>
              <span className="text-[#CBD5E1]">/</span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'result' ? 'text-[#16A34A]' : 'text-[#94A3B8]'
                }`}
              >
                3. Import Summary
              </span>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5 text-xs">
              {error && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="text-[#DC2626] hover:underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 1: INPUT SOURCE (FILE UPLOAD OR PASTE FROM EXCEL)       */}
              {/* ============================================================ */}
              {step === 'source' && (
                <div className="space-y-5">
                  {/* Mode Switcher */}
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl border border-[#E2E8F0]">
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('file');
                          setError(null);
                        }}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                          inputMode === 'file'
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Upload Excel / CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('paste');
                          setError(null);
                        }}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                          inputMode === 'paste'
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Paste from Excel</span>
                      </button>
                    </div>

                    <div className="text-[11px] text-[#64748B]">
                      Expected columns: <span className="font-semibold text-[#334155]">Company (Legal)</span> ·{' '}
                      <span className="font-semibold text-[#334155]">Phone</span> (supports <span className="font-mono">/</span> separated numbers) ·{' '}
                      <span className="font-semibold text-[#334155]">SalesPerson</span>
                    </div>
                  </div>

                  {inputMode === 'file' ? (
                    <div className="space-y-4">
                      {/* Dropzone */}
                      <div className="border-2 border-dashed border-[#CBD5E1] hover:border-[#2563EB] rounded-2xl p-10 text-center bg-[#F8FAFC] hover:bg-[#EFF6FF]/40 transition cursor-pointer relative">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          onChange={handleFileUpload}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                        <Upload className="w-9 h-9 text-[#2563EB] mx-auto mb-3" />
                        <p className="text-sm font-bold text-[#0F172A]">
                          Click to browse or drag your Excel / CSV file here
                        </p>
                        <p className="text-xs text-[#64748B] mt-1">
                          Supports .xlsx, .xls, and .csv — automatically splits multi-number cells like{' '}
                          <span className="font-mono text-[#334155]">0501011657/0569934694/0545613877</span>
                        </p>
                      </div>

                      {/* Sample Template Strip */}
                      <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#0F172A] text-xs">
                            Download ready-to-use company template
                          </p>
                          <p className="text-[11px] text-[#64748B] mt-0.5">
                            Pre-formatted with #, Company (Legal), Phone (single & slash-separated), and SalesPerson columns
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDownloadTemplate('xlsx')}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#334155] font-semibold rounded-lg text-xs transition cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                            <span>Excel (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadTemplate('csv')}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#334155] font-semibold rounded-lg text-xs transition cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                            <span>CSV (.csv)</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="font-semibold text-[#0F172A]">
                          Select rows in Excel, copy (Ctrl+C), and paste below (Ctrl+V)
                        </label>
                        {pastedText && (
                          <button
                            type="button"
                            onClick={() => setPastedText('')}
                            className="text-[11px] text-[#64748B] hover:text-[#DC2626] font-medium cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={11}
                        value={pastedText}
                        onChange={(e) => setPastedText(e.target.value)}
                        placeholder={`#\tCompany (Legal)\tPhone\tSalesPerson\n2\tABCO CONTRACTING LLC\t0524231250\tOFFICE\n4\tAHK WORLDWIDE INTERIORS LLC\t0501011657/0569934694/0545613877\tOFFICE`}
                        className="w-full p-3.5 bg-white border border-[#CBD5E1] rounded-xl font-mono text-xs text-[#0F172A] leading-relaxed focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] placeholder:text-[#94A3B8]"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <span>
                          Works with or without column headers. Leading index numbers (#), dual company names containing /, and multi-number phone lines are detected automatically.
                        </span>
                        <button
                          type="button"
                          disabled={!pastedText.trim()}
                          onClick={handleParsePaste}
                          className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold rounded-lg text-xs shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-40 self-end sm:self-auto"
                        >
                          <span>Parse Pasted Rows</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 2: COLUMN MAPPING, SALESPERSON PREVIEW & LIVE TABLE     */}
              {/* ============================================================ */}
              {step === 'preview' && (
                <div className="space-y-5">
                  {/* Source & Header Row Controls */}
                  <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-bold text-[#0F172A]">{sourceLabel}</span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span className="font-mono tabular-nums text-[#475467]">
                        {summaryStats.totalRows} rows loaded
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => setStep('source')}
                        className="text-[#2563EB] hover:underline font-semibold cursor-pointer"
                      >
                        Change source
                      </button>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-[#334155] font-medium">
                        <input
                          type="checkbox"
                          checked={hasHeaderRow}
                          onChange={(e) => {
                            const next = e.target.checked;
                            buildFromGrid(rawGrid, next, next ? headerRowIndex : 0);
                          }}
                          className="rounded accent-[#2563EB]"
                        />
                        <span>First row is headers</span>
                      </label>

                      {hasHeaderRow && rawGrid.length > 1 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#64748B]">Header row:</span>
                          <select
                            value={headerRowIndex}
                            onChange={(e) => {
                              const idx = parseInt(e.target.value, 10);
                              buildFromGrid(rawGrid, true, idx);
                            }}
                            className="px-2 py-1 bg-white border border-[#CBD5E1] rounded-lg text-xs font-semibold text-[#0F172A] cursor-pointer"
                          >
                            {rawGrid.slice(0, Math.min(10, rawGrid.length)).map((row, idx) => (
                              <option key={idx} value={idx}>
                                Row {idx + 1} ({row.filter(Boolean).slice(0, 3).join(', ') || 'Empty'})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Core Column Mapping Grid */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-[#0F172A]">
                        Column Mapping
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowOptionalFields((v) => !v)}
                        className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                      >
                        {showOptionalFields ? 'Hide optional columns' : '+ Map optional columns (Contact, Email, Remarks)'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-[#334155] mb-1">
                          Company Name <span className="text-[#DC2626]">*</span>
                        </label>
                        <select
                          value={mapping.companyName}
                          onChange={(e) => setMapping({ ...mapping, companyName: e.target.value })}
                          className={`w-full px-3 py-2 bg-white border rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#2563EB] cursor-pointer ${
                            !mapping.companyName ? 'border-[#FCA5A5] bg-[#FEF2F2]/40' : 'border-[#CBD5E1]'
                          }`}
                        >
                          <option value="">Select column...</option>
                          {headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#334155] mb-1">
                          Phone Numbers (Single or / Separated)
                        </label>
                        <select
                          value={mapping.phone}
                          onChange={(e) => setMapping({ ...mapping, phone: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                        >
                          <option value="">None</option>
                          {headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#334155] mb-1">
                          SalesPerson
                        </label>
                        <select
                          value={mapping.salesperson}
                          onChange={(e) => setMapping({ ...mapping, salesperson: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                        >
                          <option value="">Use default fallback</option>
                          {headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>

                      {showOptionalFields && (
                        <>
                          <div>
                            <label className="block font-semibold text-[#334155] mb-1">
                              Contact Person (Optional)
                            </label>
                            <select
                              value={mapping.contactPerson}
                              onChange={(e) => setMapping({ ...mapping, contactPerson: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-medium text-[#0F172A] cursor-pointer"
                            >
                              <option value="">None</option>
                              {headers.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold text-[#334155] mb-1">
                              Email (Optional)
                            </label>
                            <select
                              value={mapping.email}
                              onChange={(e) => setMapping({ ...mapping, email: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-medium text-[#0F172A] cursor-pointer"
                            >
                              <option value="">None</option>
                              {headers.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold text-[#334155] mb-1">
                              Remarks (Optional)
                            </label>
                            <select
                              value={mapping.remarks}
                              onChange={(e) => setMapping({ ...mapping, remarks: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-medium text-[#0F172A] cursor-pointer"
                            >
                              <option value="">None</option>
                              {headers.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Import Options Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#334155]">If company already exists:</span>
                        <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-[#E2E8F0]">
                          <button
                            type="button"
                            onClick={() => setDuplicateMode('merge')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                              duplicateMode === 'merge'
                                ? 'bg-[#2563EB] text-white'
                                : 'text-[#64748B] hover:text-[#0F172A]'
                            }`}
                          >
                            Merge phones & update
                          </button>
                          <button
                            type="button"
                            onClick={() => setDuplicateMode('skip')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                              duplicateMode === 'skip'
                                ? 'bg-[#2563EB] text-white'
                                : 'text-[#64748B] hover:text-[#0F172A]'
                            }`}
                          >
                            Skip existing
                          </button>
                        </div>
                      </div>

                      <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#334155] whitespace-nowrap">
                          Fallback if blank:
                        </span>
                        <select
                          value={fallbackSalespersonId}
                          onChange={(e) => setFallbackSalespersonId(e.target.value)}
                          className="px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-xs font-semibold text-[#0F172A] cursor-pointer max-w-[200px]"
                        >
                          <option value="">First active salesperson</option>
                          {activeSalespersons.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Auto-Create Salespersons Advisory */}
                  {summaryStats.newSalespersons.length > 0 && (
                    <div className="p-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl flex items-start gap-2.5 text-xs text-[#1E40AF]">
                      <UserPlus className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">
                          Auto-create {summaryStats.newSalespersons.length} new salesperson
                          {summaryStats.newSalespersons.length > 1 ? 's' : ''}:
                        </span>{' '}
                        <span className="font-mono font-semibold">
                          {summaryStats.newSalespersons.join(', ')}
                        </span>
                        <span className="block text-[11px] text-[#3B82F6] mt-0.5">
                          These salespersons do not exist yet and will be created automatically before importing companies.
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Summary Metrics Bar (Unboxed Metadata with Separators) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
                    <div className="flex items-center gap-2.5 flex-wrap text-xs text-[#475467]">
                      <span>
                        <strong className="font-mono tabular-nums text-[#0F172A]">
                          {summaryStats.validCount}
                        </strong>{' '}
                        ready
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span>
                        <strong className="font-mono tabular-nums text-[#2563EB]">
                          {summaryStats.multiPhoneCount}
                        </strong>{' '}
                        multi-number rows (+{summaryStats.totalExtraPhones} extra numbers)
                      </span>
                      {summaryStats.dbDuplicateCount > 0 && (
                        <>
                          <span className="text-[#CBD5E1]">·</span>
                          <span>
                            <strong className="font-mono tabular-nums text-[#D97706]">
                              {summaryStats.dbDuplicateCount}
                            </strong>{' '}
                            already in database
                          </span>
                        </>
                      )}
                      {summaryStats.missingNameCount > 0 && (
                        <>
                          <span className="text-[#CBD5E1]">·</span>
                          <span>
                            <strong className="font-mono tabular-nums text-[#DC2626]">
                              {summaryStats.missingNameCount}
                            </strong>{' '}
                            missing name
                          </span>
                        </>
                      )}
                    </div>

                    {/* Preview Filter & Search */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={previewSearch}
                          onChange={(e) => setPreviewSearch(e.target.value)}
                          placeholder="Filter preview..."
                          className="pl-8 pr-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] w-44"
                        />
                      </div>
                      <div className="inline-flex items-center gap-1 p-0.5 bg-[#F1F5F9] rounded-lg">
                        <button
                          type="button"
                          onClick={() => setPreviewFilter('all')}
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                            previewFilter === 'all' ? 'bg-white text-[#0F172A] shadow-2xs' : 'text-[#64748B]'
                          }`}
                        >
                          All ({previewItems.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewFilter('multi')}
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                            previewFilter === 'multi' ? 'bg-white text-[#2563EB] shadow-2xs' : 'text-[#64748B]'
                          }`}
                        >
                          Multi-Phone ({summaryStats.multiPhoneCount})
                        </button>
                        {(summaryStats.dbDuplicateCount > 0 || summaryStats.inFileDuplicateCount > 0) && (
                          <button
                            type="button"
                            onClick={() => setPreviewFilter('duplicates')}
                            className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                              previewFilter === 'duplicates' ? 'bg-white text-[#D97706] shadow-2xs' : 'text-[#64748B]'
                            }`}
                          >
                            Existing ({summaryStats.dbDuplicateCount + summaryStats.inFileDuplicateCount})
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Live Preview Table */}
                  <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                    <div className="max-h-72 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E2E8F0] z-10">
                          <tr className="text-[11px] font-semibold text-[#475467]">
                            <th className="py-2.5 px-3 w-12 font-mono">#</th>
                            <th className="py-2.5 px-3">Company (Legal)</th>
                            <th className="py-2.5 px-3">Primary Phone</th>
                            <th className="py-2.5 px-3">Additional Phones</th>
                            <th className="py-2.5 px-3">SalesPerson</th>
                            <th className="py-2.5 px-3 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9] bg-white">
                          {filteredPreviewItems.slice(0, 200).map((item) => (
                            <tr
                              key={item.rowNumber}
                              className={`hover:bg-[#F8FAFC] transition-colors ${
                                item.isMissingName ? 'bg-[#FEF2F2]/40' : ''
                              }`}
                            >
                              <td className="py-2 px-3 font-mono tabular-nums text-[#94A3B8]">
                                {item.rowNumber}
                              </td>
                              <td className="py-2 px-3 font-semibold text-[#0F172A] max-w-[260px]">
                                {item.companyName || (
                                  <span className="text-[#DC2626] italic font-normal">
                                    Missing company name
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                                {item.primaryPhone || <span className="text-[#94A3B8]">—</span>}
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-[#2563EB]">
                                {item.additionalPhones.length > 0 ? (
                                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                                    {item.additionalPhones.map((num, idx) => (
                                      <span key={idx} className="whitespace-nowrap">
                                        {num}
                                        {idx < item.additionalPhones.length - 1 ? ',' : ''}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-[#CBD5E1]">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap text-[#334155]">
                                <span className="font-medium">
                                  {item.salespersonName || (
                                    <span className="text-[#94A3B8] italic">Default</span>
                                  )}
                                </span>
                                {item.willAutoCreateSp && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-[#2563EB]">
                                    (New)
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap text-[11px] font-semibold">
                                {item.isMissingName ? (
                                  <span className="text-[#DC2626]">Skip (No Name)</span>
                                ) : item.isDuplicateInDb ? (
                                  <span className="text-[#D97706]">
                                    {duplicateMode === 'merge' ? 'Merge' : 'Skip Existing'}
                                  </span>
                                ) : item.isDuplicateInFile ? (
                                  <span className="text-[#2563EB]">Merge Row</span>
                                ) : (
                                  <span className="text-[#16A34A]">New</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {filteredPreviewItems.length > 200 && (
                      <div className="px-4 py-2 bg-[#F8FAFC] border-t border-[#E2E8F0] text-[11px] text-[#64748B]">
                        Showing first 200 of {filteredPreviewItems.length} filtered rows. All{' '}
                        <span className="font-mono font-semibold text-[#0F172A]">
                          {summaryStats.validCount}
                        </span>{' '}
                        valid rows will be imported.
                      </div>
                    )}
                  </div>

                  {/* Live Batch Progress Bar during Import */}
                  {importing && progress && (
                    <div className="p-3.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1E40AF] flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                          <span>{progress.message}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#1E40AF]">
                          {progress.current} / {progress.total}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#DBEAFE] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2563EB] transition-all duration-200"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 3: IMPORT COMPLETION SUMMARY                            */}
              {/* ============================================================ */}
              {step === 'result' && result && (
                <div className="py-6 max-w-md mx-auto text-center space-y-5">
                  <div className="w-14 h-14 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#16A34A] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[#0F172A]">
                      Companies Imported Successfully
                    </h3>
                    <p className="text-xs text-[#64748B] mt-1">
                      Your company directory is updated and ready for project assignment.
                    </p>
                  </div>

                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 text-left divide-y divide-[#E2E8F0] text-xs">
                    <div className="py-2 flex items-center justify-between">
                      <span className="text-[#475467]">New companies created</span>
                      <span className="font-mono tabular-nums font-bold text-[#16A34A]">
                        {result.created}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between">
                      <span className="text-[#475467]">Existing companies updated / merged</span>
                      <span className="font-mono tabular-nums font-bold text-[#2563EB]">
                        {result.updated}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between">
                      <span className="text-[#475467]">Companies with multiple phones saved</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A] flex items-center gap-1">
                        <Phone className="w-3 h-3 text-[#2563EB]" />
                        {result.multiPhoneCount}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between">
                      <span className="text-[#475467]">Duplicates skipped</span>
                      <span className="font-mono tabular-nums font-semibold text-[#D97706]">
                        {result.skipped}
                      </span>
                    </div>
                    {result.autoCreatedSalespersons.length > 0 && (
                      <div className="py-2 flex items-center justify-between gap-2">
                        <span className="text-[#475467]">Auto-created salespersons</span>
                        <span className="font-mono font-semibold text-[#2563EB] text-right">
                          {result.autoCreatedSalespersons.join(', ')}
                        </span>
                      </div>
                    )}
                    {result.errors.length > 0 && (
                      <div className="pt-2.5">
                        <span className="font-semibold text-[#DC2626] block mb-1">
                          Skipped rows ({result.errors.length})
                        </span>
                        <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] text-[#DC2626]">
                          {result.errors.map((e, i) => (
                            <div key={i}>{e}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {step === 'preview' && !importing && (
                  <button
                    type="button"
                    onClick={() => setStep('source')}
                    className="px-3.5 py-2 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#334155] font-semibold rounded-lg text-xs inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleClose}
                  className="px-4 py-2 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#334155] font-semibold rounded-lg text-xs transition cursor-pointer whitespace-nowrap disabled:opacity-40"
                >
                  {step === 'result' ? 'Done' : 'Cancel'}
                </button>
              </div>

              {step === 'preview' && (
                <button
                  type="button"
                  disabled={importing || !mapping.companyName || summaryStats.validCount === 0}
                  onClick={handleRunImport}
                  className="px-5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold rounded-lg text-xs shadow-xs inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none"
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Importing...</span>
                    </>
                  ) : (
                    <>
                      <span>Import {summaryStats.validCount} Companies</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
