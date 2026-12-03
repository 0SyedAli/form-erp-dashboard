import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDimensionTokens,
  extractQueryDimensions,
  normalizeDimensionSpacing,
  parseSearchQuery,
  prepareSearchDocument,
  rankSearchResults,
  scoreSearchDocument,
} from '@/utils/searchRanker';

describe('Unified Smart Product Search (POS, Products & Inventory)', () => {
  const sampleCatalogue = [
    {
      id: '1',
      sku: 'MF-SLP2-7836-6',
      posDisplayName: 'Molty Sleep 2in1 78x36x6',
      productLineName: 'Molty Sleep 2in1',
      productName: 'Sleep 2in1',
      brandName: 'MoltyFoam',
      categoryName: 'Mattress',
      size: { length: 78, width: 36, displayLabel: '78×36 (Single)' },
      thickness: { value: 6, displayLabel: '6"' },
    },
    {
      id: '2',
      sku: 'JET-FAB-7236-2',
      posDisplayName: 'Jet KHI Fold-A-Bed 72x36x2',
      productLineName: 'Jet KHI Fold-A-Bed',
      productName: 'Fold-A-Bed',
      brandName: 'Jet',
      categoryName: 'Folding',
      size: { length: 72, width: 36, displayLabel: '72×36' },
      thickness: { value: 2, displayLabel: '2"' },
    },
    {
      id: '3',
      sku: 'DURA-COMF-7836-6',
      posDisplayName: 'Dura Comfort 78x36x6',
      productLineName: 'Dura Comfort',
      productName: 'Comfort Foam',
      brandName: 'DuraFoam',
      categoryName: 'Mattress',
      size: { length: 78, width: 36, displayLabel: '78×36 (Single)' },
      thickness: { value: 6, displayLabel: '6"' },
    },
    {
      id: '4',
      sku: 'MF-ORT-7860-8',
      posDisplayName: 'Molty Ortho 78x60x8',
      productLineName: 'Molty Ortho',
      productName: 'Ortho',
      brandName: 'MoltyFoam',
      categoryName: 'Orthopedic',
      size: { length: 78, width: 60, displayLabel: '78×60 (Queen)' },
      thickness: { value: 8, displayLabel: '8"' },
    },
  ];

  it('matches exact full queries like "Molty Sleep 2in1 78x36x6" cleanly at #1', () => {
    const res = rankSearchResults(sampleCatalogue, 'Molty Sleep 2in1 78x36x6');
    expect(res.length).toBeGreaterThanOrEqual(1);
    expect(res[0].id).toBe('1');
  });

  it('matches initials / word-prefix shorthand "m s 2 78x36x6" -> "Molty Sleep 2in1 78x36x6"', () => {
    const res = rankSearchResults(sampleCatalogue, 'm s 2 78x36x6');
    expect(res.map((r) => r.id)).toEqual(['1']);
  });

  it('matches hyphen-split initials "j k f 72x36x2" -> "Jet KHI Fold-A-Bed 72x36x2"', () => {
    const res = rankSearchResults(sampleCatalogue, 'j k f 72x36x2');
    expect(res.map((r) => r.id)).toEqual(['2']);
  });

  it('also supports compact acronym queries like "ms2 78x36x6" and "jkf 72x36x2"', () => {
    expect(rankSearchResults(sampleCatalogue, 'ms2 78x36x6').map((r) => r.id)).toEqual(['1']);
    expect(rankSearchResults(sampleCatalogue, 'jkf 72x36x2').map((r) => r.id)).toEqual(['2']);
  });

  it('matches synthesized 3D dimensions even when posDisplayName omits "78x36x6"', () => {
    const itemsWithoutDimInTitle = [
      {
        id: 'sep-1',
        sku: 'SKU-SEP-1',
        posDisplayName: 'Molty Sleep 2in1',
        productLineName: 'Molty Sleep 2in1',
        brandName: 'MoltyFoam',
        size: { length: 78, width: 36, displayLabel: '78 × 36' },
        thickness: { value: 6, displayLabel: '6"' },
      },
      {
        id: 'sep-2',
        sku: 'SKU-SEP-2',
        posDisplayName: 'Molty Sleep 2in1',
        productLineName: 'Molty Sleep 2in1',
        brandName: 'MoltyFoam',
        size: { length: 78, width: 36, displayLabel: '78 × 36' },
        thickness: { value: 8, displayLabel: '8"' },
      },
    ];

    const fullRes = rankSearchResults(itemsWithoutDimInTitle, 'Molty Sleep 2in1 78x36x6');
    expect(fullRes.map((r) => r.id)).toEqual(['sep-1']);

    const shortRes = rankSearchResults(itemsWithoutDimInTitle, 'm s 2 78 x 36 x 6');
    expect(shortRes.map((r) => r.id)).toEqual(['sep-1']);
  });

  it('prevents 1-character shorthand tokens from matching mid-word substrings like "m" in "foam"', () => {
    const foamOnly = [
      {
        id: 'foam-only',
        sku: 'DURA-FOAM-1',
        posDisplayName: 'Dura Foam 78x36x6',
        productLineName: 'Dura Foam',
        brandName: 'DuraFoam',
      },
    ];
    // 'm' must NOT match 'foam' or 'durafoam' because no word starts with 'm'
    expect(rankSearchResults(foamOnly, 'm 78x36x6')).toEqual([]);
  });

  it('normalizes 3D and 2D dimensions across x, *, × and spacing', () => {
    expect(normalizeDimensionSpacing('Molty 78 * 36 * 6')).toBe('molty 78x36x6');
    expect(normalizeDimensionSpacing('Jet 72 × 36 × 2')).toBe('jet 72x36x2');
    expect(buildDimensionTokens('78" × 36"', '6 inch')).toContain('78x36x6');
  });

  it('extracts size + thickness accurately from 3D search strings for POS modal auto-selection', () => {
    expect(extractQueryDimensions('m s 2 78x36x6')).toEqual({
      dim3d: '78x36x6',
      dim2d: '78x36',
      length: 78,
      width: 36,
      thickness: 6,
    });

    expect(extractQueryDimensions('j k f 72 x 36 x 2')).toEqual({
      dim3d: '72x36x2',
      dim2d: '72x36',
      length: 72,
      width: 36,
      thickness: 2,
    });

    expect(extractQueryDimensions('Molty Ortho 78x60 8"')).toEqual({
      dim3d: '78x60x8',
      dim2d: '78x60',
      length: 78,
      width: 60,
      thickness: 8,
    });
  });

  it('supports precomputed POS product search docs with multiple variant sizes/posDisplayNames', () => {
    const productDoc = prepareSearchDocument({
      posDisplayName: 'Molty Sleep 2in1',
      productLineName: 'Molty Sleep 2in1',
      productName: 'Sleep 2in1',
      brandName: 'MoltyFoam',
      categoryName: 'Mattress',
      sku: 'MF-SLP-7836-6 MF-SLP-7860-8',
      dimensions: [
        ...buildDimensionTokens('78x36', '6"', 78, 36, 6),
        ...buildDimensionTokens('78x60', '8"', 78, 60, 8),
      ],
      extraTexts: ['Molty Sleep 2in1 78x36x6', 'Molty Sleep 2in1 78x60x8'],
    });

    expect(scoreSearchDocument(productDoc, parseSearchQuery('m s 2 78x36x6'))).not.toBeNull();
    expect(scoreSearchDocument(productDoc, parseSearchQuery('Molty Sleep 2in1 78x60x8'))).not.toBeNull();
    expect(scoreSearchDocument(productDoc, parseSearchQuery('m s 2 78x36x4'))).toBeNull();
  });

  it('verifies POSClient and POSProductSearchModal use unified search without brand lock when searching', () => {
    const posClientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/pos/POSClient.tsx'),
      'utf8'
    );
    const searchModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/pos/POSProductSearchModal.tsx'),
      'utf8'
    );

    expect(posClientSrc).toContain('prepareSearchDocument');
    expect(posClientSrc).toContain('scoreSearchDocument');
    expect(posClientSrc).toContain('All Brands Search');

    expect(searchModalSrc).toContain('prepareSearchDocument');
    expect(searchModalSrc).toContain('scoreSearchDocument');
    expect(searchModalSrc).toContain('extractQueryDimensions');
  });
});
