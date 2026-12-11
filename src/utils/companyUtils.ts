import { CompanyRecord } from '../types';

/**
 * Normalizes phone numbers to standard UAE local format (e.g. '0552585480') or standard digits.
 * Removes all formatting artifacts: dashes, spaces, slashes, periods, parentheses.
 * Normalizes +971 or 00971 country code to local '05...' prefix.
 * Also restores leading '0' when Excel strips it from 9-digit UAE numbers (e.g. 524231250 -> 0524231250).
 */
export function normalizeMobileNumber(mobile?: string | number | null): string {
  if (mobile === undefined || mobile === null) return '';
  const digits = String(mobile).replace(/\D/g, '');
  if (!digits) return '';

  // UAE country code: 9715XXXXXXXX -> 05XXXXXXXX
  if (digits.startsWith('9715') && digits.length >= 11) {
    return '05' + digits.substring(4);
  }
  // UAE landline with country code: 9714XXXXXXX / 9712XXXXXXX / 9716XXXXXXX etc.
  if (digits.startsWith('971') && digits.length === 11) {
    return '0' + digits.substring(3);
  }
  // UAE country code with leading 00: 009715XXXXXXXX -> 05XXXXXXXX
  if (digits.startsWith('009715') && digits.length >= 13) {
    return '05' + digits.substring(6);
  }
  // UAE mobile without leading 0 (e.g. 50XXXXXXX, 55XXXXXXX - 9 digits) -> 05XXXXXXX
  if (digits.length === 9 && digits.startsWith('5')) {
    return '0' + digits;
  }
  // UAE landline without leading 0 (e.g. 4XXXXXXX, 2XXXXXXX, 6XXXXXXX - 8 digits) -> 04XXXXXXX
  if (digits.length === 8 && /^[234679]/.test(digits)) {
    return '0' + digits;
  }
  // Already UAE local format e.g. 05XXXXXXXX
  if (digits.startsWith('05') && digits.length === 10) {
    return digits;
  }

  return digits;
}

export interface ParsedPhoneResult {
  primary: string;
  additional: string[];
  all: string[];
  allNormalized: string[];
}

/**
 * Formats a single cleaned phone token for consistent display while preserving
 * restored UAE leading zeros (e.g. 524231250 -> 0524231250).
 */
function formatSinglePhoneToken(token: string): { display: string; normalized: string } | null {
  const trimmed = token.trim().replace(/^[\s\-–—:;,./|]+|[\s\-–—:;,./|]+$/g, '');
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, '');
  // Ignore tokens with fewer than 6 digits (likely stray text or labels)
  if (digits.length < 6) return null;

  const normalized = normalizeMobileNumber(trimmed);
  if (!normalized) return null;

  // If the original input was plain digits missing the UAE leading 0 (e.g. Excel numeric cell 524231250),
  // use the restored normalized form (0524231250) as the display value.
  const isPlainDigits = /^\d+$/.test(trimmed);
  const display = isPlainDigits ? normalized : trimmed;

  return { display, normalized };
}

/**
 * Parses a raw phone cell that may contain ONE or MULTIPLE phone numbers separated by
 * '/', ',', ';', '|', newlines, '&', or ' - ' between distinct phone numbers.
 * Example: "0501011657/0569934694/0545613877" ->
 *   primary: "0501011657"
 *   additional: ["0569934694", "0545613877"]
 *   all: ["0501011657", "0569934694", "0545613877"]
 *   allNormalized: ["0501011657", "0569934694", "0545613877"]
 */
export function parseMultiplePhones(raw?: string | number | null): ParsedPhoneResult {
  if (raw === undefined || raw === null) {
    return { primary: '', additional: [], all: [], allNormalized: [] };
  }

  const str = String(raw).trim();
  if (!str) {
    return { primary: '', additional: [], all: [], allNormalized: [] };
  }

  // First split on explicit multi-number delimiters: / , ; | newline &
  // Also split on " - " or " – " only when surrounded by spaces (so 052-1234567 stays intact!)
  const rawTokens = str
    .split(/[\/,;\|\n\r&]+|\s+[-–—]\s+|\s{2,}/)
    .flatMap((chunk) => {
      const cleaned = chunk.trim();
      if (!cleaned) return [];
      // Handle rare case where two full 9-10 digit UAE numbers are separated by a single space
      // e.g. "0501234567 0559876543"
      const multiSpaceMatch = cleaned.match(/^(?:0?5\d{8}|\+?971\s?5\d{8})(?:\s+(?:0?5\d{8}|\+?971\s?5\d{8}))+$/);
      if (multiSpaceMatch) {
        return cleaned.split(/\s+/);
      }
      return [cleaned];
    });

  const seenNormalized = new Set<string>();
  const all: string[] = [];
  const allNormalized: string[] = [];

  for (const token of rawTokens) {
    const parsed = formatSinglePhoneToken(token);
    if (!parsed) continue;
    if (seenNormalized.has(parsed.normalized)) continue;
    seenNormalized.add(parsed.normalized);
    all.push(parsed.display);
    allNormalized.push(parsed.normalized);
  }

  return {
    primary: all[0] || '',
    additional: all.slice(1),
    all,
    allNormalized,
  };
}

/**
 * Returns all unique phone numbers (primary first, followed by additionalMobiles) for a company.
 */
export function getCompanyAllPhones(
  comp?: Pick<CompanyRecord, 'mobile' | 'additionalMobiles'> | null
): string[] {
  if (!comp) return [];
  const combined = [
    ...(comp.mobile ? parseMultiplePhones(comp.mobile).all : []),
    ...(Array.isArray(comp.additionalMobiles)
      ? comp.additionalMobiles.flatMap((m) => parseMultiplePhones(m).all)
      : []),
  ];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const num of combined) {
    const norm = normalizeMobileNumber(num);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    unique.push(num);
  }
  return unique;
}

/**
 * Merges existing company phone numbers with incoming phone numbers (string or list),
 * preserving the existing primary number if set and appending any newly discovered unique numbers.
 */
export function mergeCompanyPhones(
  existingPrimary?: string,
  existingAdditional?: string[],
  incoming?: string | string[] | null
): ParsedPhoneResult {
  const existingList = getCompanyAllPhones({
    mobile: existingPrimary,
    additionalMobiles: existingAdditional,
  });

  const incomingList = Array.isArray(incoming)
    ? incoming.flatMap((item) => parseMultiplePhones(item).all)
    : incoming
    ? parseMultiplePhones(incoming).all
    : [];

  const seen = new Set<string>();
  const all: string[] = [];
  const allNormalized: string[] = [];

  for (const num of [...existingList, ...incomingList]) {
    const norm = normalizeMobileNumber(num);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    all.push(num);
    allNormalized.push(norm);
  }

  return {
    primary: all[0] || '',
    additional: all.slice(1),
    all,
    allNormalized,
  };
}

/**
 * Normalizes company name into a canonical search & deduplication key.
 * 1. Converts to lowercase.
 * 2. Replaces punctuation and special symbols with space.
 * 3. Normalizes '&' to 'and'.
 * 4. Normalizes legal entity variations (L.L.C., LLC, FZE, FZCO, EST, CO, LTD, WLL, etc.)
 *    WITHOUT stripping essential corporate identifiers like 'CONTRACTING', 'ENGINEERING', 'TRADING'.
 * 5. Collapses repeated whitespace.
 */
export function toCompanyCanonicalKey(name: string): string {
  if (!name) return '';

  let cleaned = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.,\/#!$%\^*;:{}=\-_`~()\[\]"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove common legal suffix patterns at the end of the name or surrounded by word boundaries
  cleaned = cleaned
    .replace(
      /\b(l\s*l\s*c|llc|f\s*z\s*e|fze|f\s*z\s*c\s*o|fzco|f\s*z|fz|p\s*j\s*s\s*c|pjsc|l\s*t\s*d|ltd|limited|corp|corporation|inc|incorporated|est|establishment|w\s*l\s*l|wll|s\s*p\s*c|spc|co|company)\b/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

/**
 * Cleans and capitalizes a company name for authoritative display.
 * Strips duplicate spaces and cleans punctuation formatting.
 * Preserves slashes inside dual legal names (e.g. "COMPANY A / COMPANY B").
 */
export function toCanonicalDisplayCompanyName(name: string): string {
  if (!name) return '';
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

/**
 * Generates a deterministic document ID for a company.
 * E.g., 'comp_sanvee_building_contracting'
 * Because this is deterministic, two users creating the same company simultaneously
 * or importing files will write to the SAME doc ID rather than creating duplicate docs.
 */
export function generateCanonicalCompanyId(name: string): string {
  const key = toCompanyCanonicalKey(name);
  if (!key) {
    return `comp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  }
  const slug = key
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 48);

  return `comp_${slug}`;
}

/**
 * Calculates string similarity using Dice's coefficient on bigrams.
 */
export function computeStringSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 1.0;
  if (!s1 || !s2) return 0.0;

  const getBigrams = (str: string) => {
    const bigrams = new Set<string>();
    for (let i = 0; i < str.length - 1; i++) {
      bigrams.add(str.substring(i, i + 2));
    }
    return bigrams;
  };

  const b1 = getBigrams(s1);
  const b2 = getBigrams(s2);
  if (b1.size === 0 || b2.size === 0) return 0.0;

  let intersection = 0;
  b1.forEach((val) => {
    if (b2.has(val)) intersection++;
  });

  return (2 * intersection) / (b1.size + b2.size);
}

/**
 * Checks whether two company records/names represent the SAME real company.
 * Enforces safety: never merges different companies (e.g. 'ABC CONTRACTING' and 'ABC CONTRACTING & ENGINEERING').
 */
export function isCompanyMatch(
  nameA: string,
  nameB: string,
  mobileA?: string,
  mobileB?: string
): boolean {
  if (!nameA || !nameB) return false;

  const rawA = nameA.trim().toLowerCase();
  const rawB = nameB.trim().toLowerCase();
  if (rawA === rawB) return true;

  const keyA = toCompanyCanonicalKey(nameA);
  const keyB = toCompanyCanonicalKey(nameB);
  if (keyA && keyB && keyA === keyB) return true;

  // If canonical keys differ, check if phone numbers are both present and identical
  const phoneA = normalizeMobileNumber(mobileA);
  const phoneB = normalizeMobileNumber(mobileB);

  if (phoneA && phoneB && phoneA === phoneB && phoneA.length >= 8) {
    // Only match if the names are also very close (similarity >= 0.82)
    // to avoid merging different companies that share a general office landline.
    const sim = computeStringSimilarity(keyA, keyB);
    if (sim >= 0.82) {
      return true;
    }
  }

  return false;
}

/**
 * Finds the canonical company record from a list of existing companies.
 * Returns the matched company or undefined.
 */
export function findCanonicalCompany(
  nameToCheck: string,
  mobileToCheck: string | undefined,
  companies: CompanyRecord[]
): CompanyRecord | undefined {
  if (!nameToCheck || !nameToCheck.trim()) return undefined;

  const targetName = nameToCheck.trim();
  const targetKey = toCompanyCanonicalKey(targetName);
  const targetPhone = normalizeMobileNumber(mobileToCheck);

  // 1. Direct ID match
  const byId = companies.find((c) => c.id === targetName);
  if (byId) return byId;

  // 2. Exact case-insensitive name match
  const exactName = companies.find(
    (c) => c.companyName.trim().toLowerCase() === targetName.toLowerCase()
  );
  if (exactName) return exactName;

  // 3. Exact canonical key match (e.g. 'SANVEE BUILDING CONTRACTING LLC' === 'Sanvee Building Contracting L.L.C.')
  const exactKey = companies.find((c) => toCompanyCanonicalKey(c.companyName) === targetKey);
  if (exactKey) return exactKey;

  // 4. Same canonical phone (checking primary + additional phones) + high name similarity
  if (targetPhone && targetPhone.length >= 8) {
    const byPhone = companies.find((c) => {
      const cPhones = new Set([
        ...(c.normalizedMobiles || []),
        ...getCompanyAllPhones(c).map((m) => normalizeMobileNumber(m)),
      ]);
      if (cPhones.has(targetPhone)) {
        const cKey = toCompanyCanonicalKey(c.companyName);
        return computeStringSimilarity(targetKey, cKey) >= 0.82;
      }
      return false;
    });
    if (byPhone) return byPhone;
  }

  return undefined;
}

/**
 * Fuzzy search to suggest potential duplicates when a user is typing a new company.
 */
export function checkPotentialDuplicateCompany(
  nameToCheck: string,
  companies: CompanyRecord[]
): { isDuplicate: boolean; match?: CompanyRecord; confidence: number } {
  if (!nameToCheck || !nameToCheck.trim()) {
    return { isDuplicate: false, confidence: 0 };
  }

  const targetKey = toCompanyCanonicalKey(nameToCheck);
  let bestMatch: CompanyRecord | undefined = undefined;
  let highestSim = 0;

  for (const c of companies) {
    if (isCompanyMatch(nameToCheck, c.companyName)) {
      return { isDuplicate: true, match: c, confidence: 1.0 };
    }

    const cKey = toCompanyCanonicalKey(c.companyName);
    const sim = computeStringSimilarity(targetKey, cKey);
    if (sim > highestSim) {
      highestSim = sim;
      bestMatch = c;
    }
  }

  if (highestSim >= 0.85 && bestMatch) {
    return { isDuplicate: true, match: bestMatch, confidence: highestSim };
  }

  return { isDuplicate: false, match: bestMatch, confidence: highestSim };
}

/**
 * Deduplicates a list of CompanyRecords into a unique list of canonical companies.
 * Ensures exactly ONE company record per real entity and merges additional phone numbers.
 */
export function deduplicateCompanyRecords(companies: CompanyRecord[]): CompanyRecord[] {
  // 1. Group records by canonical key or ID
  const groups = new Map<string, CompanyRecord[]>();

  for (const comp of companies) {
    if (!comp || !comp.companyName) continue;
    const key = toCompanyCanonicalKey(comp.companyName) || comp.id;
    const list = groups.get(key) || [];
    list.push(comp);
    groups.set(key, list);
  }

  const result: CompanyRecord[] = [];

  for (const [, group] of groups.entries()) {
    if (group.length === 1) {
      const single = { ...group[0] };
      single.normalizedName = toCompanyCanonicalKey(single.companyName);
      const parsed = mergeCompanyPhones(single.mobile, single.additionalMobiles);
      single.mobile = parsed.primary || single.mobile || '';
      single.additionalMobiles = parsed.additional;
      single.normalizedMobile = parsed.allNormalized[0] || normalizeMobileNumber(single.mobile);
      single.normalizedMobiles = parsed.allNormalized;
      result.push(single);
      continue;
    }

    // Sort to choose the authoritative canonical record:
    // Prefer deterministic id `comp_` + slug or oldest createdAt
    const sorted = [...group].sort((a, b) => {
      const isADet = a.id === generateCanonicalCompanyId(a.companyName);
      const isBDet = b.id === generateCanonicalCompanyId(b.companyName);
      if (isADet && !isBDet) return -1;
      if (!isADet && isBDet) return 1;
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });

    const canonical: CompanyRecord = { ...sorted[0] };
    canonical.normalizedName = toCompanyCanonicalKey(canonical.companyName);

    let mergedPhones = mergeCompanyPhones(canonical.mobile, canonical.additionalMobiles);

    // Merge best fields and all unique phone numbers from duplicates
    for (let i = 1; i < sorted.length; i++) {
      const other = sorted[i];
      const otherPhones = getCompanyAllPhones(other);
      if (otherPhones.length > 0) {
        mergedPhones = mergeCompanyPhones(mergedPhones.primary, mergedPhones.additional, otherPhones);
      }
      if (!canonical.contactPerson && other.contactPerson) canonical.contactPerson = other.contactPerson;
      if (!canonical.email && other.email) canonical.email = other.email;
      if (!canonical.remarks && other.remarks) canonical.remarks = other.remarks;
      if (!canonical.defaultSalespersonId && other.defaultSalespersonId) {
        canonical.defaultSalespersonId = other.defaultSalespersonId;
        canonical.defaultSalespersonName = other.defaultSalespersonName;
      }
    }

    canonical.mobile = mergedPhones.primary;
    canonical.additionalMobiles = mergedPhones.additional;
    canonical.normalizedMobile = mergedPhones.allNormalized[0] || '';
    canonical.normalizedMobiles = mergedPhones.allNormalized;
    result.push(canonical);
  }

  return result;
}
