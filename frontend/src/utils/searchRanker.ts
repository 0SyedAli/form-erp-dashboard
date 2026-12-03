/**
 * High-Performance Pure In-Memory Smart Search & Priority Relevance Ranker
 *
 * Supports:
 * 1. Exact & prefix priority on posDisplayName, productLineName, SKU, and productName.
 * 2. 3D & 2D Dimension normalization: "78 x 36 x 6", "78*36*6", "78×36×6" <-> "78x36x6" / "78x36" + "6".
 * 3. Initials / word-prefix shorthand search without substring noise:
 *    - "m s 2 78x36x6" -> matches "Molty Sleep 2in1 78x36x6"
 *    - "j k f 72x36x2" -> matches "Jet KHI Fold-A-Bed 72x36x2" (hyphen-split words)
 * 4. Compact acronym signatures ("ms2", "jkf") & barcode/SKU partial matching.
 */

const DIM3_REGEX = /(\d+)(?:\s*(?:"|''|inch(?:es)?|in))?\s*[xX*×]\s*(\d+)(?:\s*(?:"|''|inch(?:es)?|in))?\s*[xX*×]\s*(\d+(?:\.\d+)?)/g;
const DIM2_REGEX = /(\d+)(?:\s*(?:"|''|inch(?:es)?|in))?\s*[xX*×]\s*(\d+)/g;
const WORD_SPLIT_REGEX = /[\s\-_/(),]+/;
const DIM_TOKEN_REGEX = /^\d+x\d+(?:x\d+(?:\.\d+)?)?$/;
const STANDALONE_THICKNESS_REGEX = /(?:^|[\s"'])(\d+(?:\.\d+)?)(?:"|''|\s*inch(?:es)?|\s*in)?(?=$|\s)/i;

export interface ParsedSearchQuery {
  rawQuery: string;
  normalizedQuery: string;
  tokens: string[];
  textTokens: string[];
  dimTokens: string[];
  compactAlphaQuery: string;
}

export interface PreparedSearchDocument {
  posText: string;
  productLineText: string;
  productNameText: string;
  skuText: string;
  brandText: string;
  categoryText: string;
  dimensionText: string;
  words: string[];
  wordSet: Set<string>;
  titleSequences: string[][];
  acronyms: string[];
  fullText: string;
}

export interface SearchDocumentInput {
  posDisplayName?: string;
  productLineName?: string;
  productName?: string;
  sku?: string;
  brandName?: string;
  categoryName?: string;
  sizeLabel?: string;
  thicknessLabel?: string;
  dimensions?: string[];
  extraTexts?: string[];
}

export interface ExtractedQueryDimensions {
  dim3d: string | null;
  dim2d: string | null;
  length: number | null;
  width: number | null;
  thickness: number | null;
}

/**
 * Normalizes 3D & 2D dimension spacing (e.g. "78 x 36 x 6" -> "78x36x6", "78 * 42" -> "78x42")
 */
export function normalizeDimensionSpacing(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(DIM3_REGEX, '$1x$2x$3')
    .replace(DIM2_REGEX, '$1x$2');
}

/**
 * Extracts structured 2D size & thickness from a search query such as
 * "m s 2 78x36x6", "78 x 36 x 6", or "Molty 72x36 4".
 */
export function extractQueryDimensions(query: string): ExtractedQueryDimensions {
  const cleaned = normalizeDimensionSpacing(query || '');

  const m3 = cleaned.match(/(\d+)x(\d+)x(\d+(?:\.\d+)?)/);
  if (m3) {
    const length = Number(m3[1]);
    const width = Number(m3[2]);
    const thickness = Number(m3[3]);
    return {
      dim3d: `${length}x${width}x${thickness}`,
      dim2d: `${length}x${width}`,
      length,
      width,
      thickness,
    };
  }

  const m2 = cleaned.match(/(\d+)x(\d+)/);
  const length = m2 ? Number(m2[1]) : null;
  const width = m2 ? Number(m2[2]) : null;
  const dim2d = m2 ? `${length}x${width}` : null;

  // Strip the 2D size before looking for standalone thickness so 78/36 aren't mistaken as thickness
  const without2d = m2 ? cleaned.replace(m2[0], ' ') : cleaned;
  const mThick = without2d.match(STANDALONE_THICKNESS_REGEX);
  const thickness = mThick ? Number(mThick[1]) : null;

  return {
    dim3d: dim2d && thickness !== null ? `${dim2d}x${thickness}` : null,
    dim2d,
    length,
    width,
    thickness,
  };
}

/**
 * Extracts normalized tokens from free text, splitting on spaces and hyphen/punctuation
 * separators so "Fold-A-Bed" yields ["fold", "a", "bed", "foldabed"] for "j k f" matching.
 */
function tokenizeWords(text: string): string[] {
  const norm = normalizeDimensionSpacing(text);
  const rawParts = norm.split(/\s+/).filter(Boolean);
  const out: string[] = [];

  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    const subParts = part.split(WORD_SPLIT_REGEX).filter(Boolean);
    if (subParts.length > 1) {
      for (let j = 0; j < subParts.length; j++) {
        out.push(subParts[j]);
      }
      // Also push collapsed alphanumeric form (e.g. "fold-a-bed" -> "foldabed")
      const collapsed = part.replace(/[^a-z0-9]/g, '');
      if (collapsed && collapsed !== part) {
        out.push(collapsed);
      }
    } else if (subParts.length === 1) {
      out.push(subParts[0]);
    }
  }
  return out;
}

/**
 * Builds an ordered list of primary title words (for sequential initials matching & acronym generation).
 */
function extractPrimaryWordSequence(text: string): string[] {
  const norm = normalizeDimensionSpacing(text);
  return norm.split(WORD_SPLIT_REGEX).filter(Boolean);
}

/**
 * Builds 3D/2D dimension strings from size & thickness fields even when posDisplayName omits them.
 */
export function buildDimensionTokens(
  sizeLabel?: string,
  thicknessLabel?: string,
  sizeLength?: number,
  sizeWidth?: number,
  thicknessValue?: number
): string[] {
  const tokens: string[] = [];

  let len = sizeLength && sizeLength > 0 ? sizeLength : 0;
  let wid = sizeWidth && sizeWidth > 0 ? sizeWidth : 0;

  if ((!len || !wid) && sizeLabel) {
    const normSize = normalizeDimensionSpacing(sizeLabel);
    const m = normSize.match(/(\d+)x(\d+)/);
    if (m) {
      len = Number(m[1]);
      wid = Number(m[2]);
    }
  }

  let thick = thicknessValue && thicknessValue > 0 ? thicknessValue : 0;
  if (!thick && thicknessLabel) {
    const mT = thicknessLabel.match(/(\d+(?:\.\d+)?)/);
    if (mT) {
      thick = Number(mT[1]);
    }
  }

  if (len > 0 && wid > 0) {
    tokens.push(`${len}x${wid}`);
    if (thick > 0) {
      tokens.push(`${len}x${wid}x${thick}`);
    }
  }
  if (thick > 0) {
    tokens.push(`${thick}`, `${thick}"`);
  }
  if (sizeLabel) tokens.push(normalizeDimensionSpacing(sizeLabel));
  if (thicknessLabel) tokens.push(normalizeDimensionSpacing(thicknessLabel));

  return tokens;
}

/**
 * Parses and normalizes a user search string once per keystroke.
 */
export function parseSearchQuery(query: string): ParsedSearchQuery {
  const rawQuery = (query || '').trim().toLowerCase();
  const normalizedQuery = normalizeDimensionSpacing(rawQuery);
  const rawTokens = normalizedQuery.split(/\s+/).filter(Boolean);

  const tokens: string[] = [];
  const textTokens: string[] = [];
  const dimTokens: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    // Split hyphenated non-dimension tokens while keeping dimension tokens intact
    if (DIM_TOKEN_REGEX.test(tok)) {
      tokens.push(tok);
      dimTokens.push(tok);
    } else {
      const subParts = tok.split(/[\-_/(),]+/).filter(Boolean);
      for (let j = 0; j < subParts.length; j++) {
        const sub = subParts[j];
        tokens.push(sub);
        textTokens.push(sub);
      }
    }
  }

  return {
    rawQuery,
    normalizedQuery,
    tokens,
    textTokens,
    dimTokens,
    compactAlphaQuery: textTokens.join(''),
  };
}

/**
 * Precomputes searchable text, word prefixes, 3D/2D dimensions, and acronym signatures once.
 */
export function prepareSearchDocument(input: SearchDocumentInput): PreparedSearchDocument {
  const posText = normalizeDimensionSpacing(input.posDisplayName || '');
  const productLineText = normalizeDimensionSpacing(input.productLineName || '');
  const productNameText = normalizeDimensionSpacing(input.productName || '');
  const skuText = (input.sku || '').toLowerCase();
  const brandText = (input.brandName || '').toLowerCase();
  const categoryText = (input.categoryName || '').toLowerCase();

  const dimList = [
    ...buildDimensionTokens(input.sizeLabel, input.thicknessLabel),
    ...(input.dimensions || []).map((d) => normalizeDimensionSpacing(d)),
  ];
  const dimensionText = dimList.filter(Boolean).join(' ');

  const extra = (input.extraTexts || [])
    .map((t) => normalizeDimensionSpacing(t))
    .filter(Boolean)
    .join(' ');

  const fullText = [
    posText,
    productLineText,
    productNameText,
    brandText,
    categoryText,
    skuText,
    dimensionText,
    extra,
  ]
    .filter(Boolean)
    .join(' ');

  const words = tokenizeWords(fullText);
  const wordSet = new Set(words);

  const titleCandidates = [
    posText,
    productLineText,
    productNameText,
    `${brandText} ${productLineText}`.trim(),
    `${brandText} ${productNameText}`.trim(),
    ...(input.extraTexts || []).map((t) => normalizeDimensionSpacing(t)),
  ].filter(Boolean);

  const titleSequences: string[][] = [];
  const acronyms: string[] = [];
  for (let i = 0; i < titleCandidates.length; i++) {
    const seq = extractPrimaryWordSequence(titleCandidates[i]);
    if (seq.length > 0) {
      titleSequences.push(seq);
      acronyms.push(seq.map((w) => w[0]).join(''));
    }
  }

  return {
    posText,
    productLineText,
    productNameText,
    skuText,
    brandText,
    categoryText,
    dimensionText,
    words,
    wordSet,
    titleSequences,
    acronyms,
    fullText,
  };
}

/**
 * Checks whether `queryTokens` match `wordSeq` in left-to-right sequential order via startsWith.
 * Returns 2 if anchored at index 0, 1 if sequential from later index, 0 if not ordered.
 */
function checkOrderedWordPrefix(wordSeq: string[], queryTokens: string[]): number {
  if (queryTokens.length === 0 || wordSeq.length < queryTokens.length) return 0;

  let qIdx = 0;
  let firstMatchIdx = -1;
  for (let wIdx = 0; wIdx < wordSeq.length && qIdx < queryTokens.length; wIdx++) {
    if (wordSeq[wIdx].startsWith(queryTokens[qIdx])) {
      if (firstMatchIdx === -1) firstMatchIdx = wIdx;
      qIdx++;
    }
  }
  if (qIdx < queryTokens.length) return 0;
  return firstMatchIdx === 0 ? 2 : 1;
}

/**
 * Scores a precomputed document against a parsed query.
 * Returns `null` if the document does not satisfy all tokens.
 */
export function scoreSearchDocument(
  doc: PreparedSearchDocument,
  parsed: ParsedSearchQuery
): number | null {
  const { normalizedQuery, tokens, textTokens, dimTokens, compactAlphaQuery } = parsed;
  if (tokens.length === 0) return 0;

  let hasPrefixOnlyFallback = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    // 1. Dimension tokens (e.g. "78x36x6", "72x36x2", "78x36"): must match dimension representation
    if (DIM_TOKEN_REGEX.test(tok)) {
      if (!doc.wordSet.has(tok) && !doc.dimensionText.includes(tok) && !doc.posText.includes(tok)) {
        return null;
      }
      continue;
    }

    // 2. Single-character tokens ("m", "s", "2", "j", "k", "f"): STRICT word-start prefix only
    // Prevents "m" from randomly matching inside words like "foam" or "comfort".
    if (tok.length === 1) {
      let matchedStart = false;
      for (let w = 0; w < doc.words.length; w++) {
        if (doc.words[w].startsWith(tok)) {
          matchedStart = true;
          break;
        }
      }
      if (!matchedStart) return null;
      hasPrefixOnlyFallback = true;
      continue;
    }

    // 3. Multi-character tokens: word-start prefix OR acronym OR full substring (SKUs, partial codes)
    let matchedWordStart = false;
    for (let w = 0; w < doc.words.length; w++) {
      if (doc.words[w].startsWith(tok)) {
        matchedWordStart = true;
        break;
      }
    }
    if (matchedWordStart) continue;

    const matchedAcronym = doc.acronyms.some((acr) => acr.startsWith(tok));
    if (matchedAcronym) {
      hasPrefixOnlyFallback = true;
      continue;
    }

    if (doc.fullText.includes(tok)) continue;

    return null;
  }

  let score = 0;

  // Exact & prefix matches on primary attributes dominate ordering
  if (doc.skuText === normalizedQuery) {
    score += 4000;
  } else if (doc.skuText && doc.skuText.includes(normalizedQuery)) {
    score += 350;
  }

  if (doc.posText) {
    if (doc.posText === normalizedQuery) score += 3000;
    else if (doc.posText.startsWith(normalizedQuery)) score += 2000;
    else if (doc.posText.includes(normalizedQuery)) score += 1500;

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (doc.posText.startsWith(tok)) score += 350;
      else if (doc.posText.includes(tok)) score += 180;
    }
  }

  if (doc.productLineText) {
    if (doc.productLineText === normalizedQuery) score += 1800;
    else if (doc.productLineText.startsWith(normalizedQuery)) score += 1200;
    else if (doc.productLineText.includes(normalizedQuery)) score += 900;

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (doc.productLineText.startsWith(tok)) score += 250;
      else if (doc.productLineText.includes(tok)) score += 140;
    }
  }

  if (doc.productNameText) {
    if (doc.productNameText === normalizedQuery) score += 1200;
    else if (doc.productNameText.startsWith(normalizedQuery)) score += 600;
    else if (doc.productNameText.includes(normalizedQuery)) score += 320;
  }

  // Exact dimension match bonus ("78x36x6", "72x36x2")
  for (let d = 0; d < dimTokens.length; d++) {
    const dt = dimTokens[d];
    if (doc.wordSet.has(dt)) score += 600;
    else if (doc.dimensionText.includes(dt)) score += 350;
  }

  // Sequential ordered word-prefix bonus (puts "Molty Sleep 2in1" #1 for "m s 2",
  // and "Jet KHI Fold-A-Bed" #1 for "j k f")
  if (textTokens.length > 0) {
    let bestOrderRank = 0;
    for (let s = 0; s < doc.titleSequences.length; s++) {
      const orderRank = checkOrderedWordPrefix(doc.titleSequences[s], textTokens);
      if (orderRank > bestOrderRank) bestOrderRank = orderRank;
      if (bestOrderRank === 2) break;
    }
    if (bestOrderRank === 2) score += 1400;
    else if (bestOrderRank === 1) score += 900;
  }

  // Acronym compact bonus ("ms2", "jkf")
  if (compactAlphaQuery.length >= 2) {
    for (let a = 0; a < doc.acronyms.length; a++) {
      if (doc.acronyms[a] === compactAlphaQuery) {
        score += 1100;
        break;
      } else if (doc.acronyms[a].startsWith(compactAlphaQuery)) {
        score += 700;
        break;
      }
    }
  }

  if (hasPrefixOnlyFallback) {
    score += 50;
  }

  return score;
}

type SearchableItemRecord = Record<string, unknown> & {
  posDisplayName?: string;
  productLineName?: string;
  productLine?: { name?: string };
  productLineId?: { name?: string } | string;
  productName?: string;
  name?: string;
  sku?: string;
  sizeLabel?: string;
  size?: { displayLabel?: string; length?: number; width?: number };
  thicknessLabel?: string;
  thickness?: { displayLabel?: string; value?: number };
  brandName?: string;
  brand?: { name?: string };
  brandId?: { name?: string } | string;
  categoryName?: string;
  category?: { name?: string };
  categoryId?: { name?: string } | string;
  product?: {
    name?: string;
    productLineName?: string;
    productLine?: { name?: string };
  };
  productId?: {
    name?: string;
    posDisplayName?: string;
  };
};

/**
 * Pure, immutable priority search ranker shared across Products, Stock Balances, Receiving, and POS.
 */
export function rankSearchResults<T extends object>(
  items: T[],
  query: string,
  limit: number = 0
): T[] {
  const parsed = parseSearchQuery(query);
  if (parsed.tokens.length === 0) return items;

  const scored: Array<{ item: T; score: number }> = [];

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    if (!raw || typeof raw !== 'object') continue;
    const it = raw as SearchableItemRecord;

    const posDisplayName = it.posDisplayName || it.productId?.posDisplayName || '';
    const productLineName =
      it.productLineName ||
      it.productLine?.name ||
      (typeof it.productLineId === 'object' && it.productLineId ? it.productLineId.name || '' : '') ||
      it.product?.productLineName ||
      it.product?.productLine?.name ||
      '';
    const productName = it.productName || it.product?.name || it.productId?.name || it.name || '';
    const sku = it.sku || '';
    const sizeLabel =
      it.sizeLabel ||
      it.size?.displayLabel ||
      (it.size?.length && it.size?.width ? `${it.size.length}x${it.size.width}` : '');
    const thicknessLabel =
      it.thicknessLabel ||
      it.thickness?.displayLabel ||
      (it.thickness?.value ? `${it.thickness.value}` : '');
    const brandName =
      it.brandName ||
      it.brand?.name ||
      (typeof it.brandId === 'object' && it.brandId ? it.brandId.name || '' : '') ||
      '';
    const categoryName =
      it.categoryName ||
      it.category?.name ||
      (typeof it.categoryId === 'object' && it.categoryId ? it.categoryId.name || '' : '') ||
      '';

    const doc = prepareSearchDocument({
      posDisplayName,
      productLineName,
      productName,
      sku,
      brandName,
      categoryName,
      sizeLabel,
      thicknessLabel,
      dimensions: buildDimensionTokens(
        sizeLabel,
        thicknessLabel,
        it.size?.length,
        it.size?.width,
        it.thickness?.value
      ),
    });

    const score = scoreSearchDocument(doc, parsed);
    if (score !== null) {
      scored.push({ item: raw, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const matched = scored.map((r) => r.item);
  return limit > 0 ? matched.slice(0, limit) : matched;
}
