import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { analyze } from '../src/analyzer.js';
import { registry } from '../src/patterns.js';

const require = createRequire(import.meta.url);
const wpSyncMeta = require('../src/wp-sync-meta.json');

describe('humanizer-v2 Wikipedia sync metadata & rules', () => {
  it('contains valid wp-sync-meta.json baseline metadata', () => {
    expect(wpSyncMeta.page).toBe('Wikipedia:Signs_of_AI_writing');
    expect(typeof wpSyncMeta.revid).toBe('number');
    expect(wpSyncMeta.revid).toBeGreaterThan(0);
    expect(wpSyncMeta.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Array.isArray(wpSyncMeta.sections)).toBe(true);
    expect(wpSyncMeta.sections.length).toBeGreaterThan(10);
  });

  it('exposes wpSync metadata on analyze() results', () => {
    const result = analyze('This is a simple human sentence about local testing.');
    expect(result.wpSync).toBeDefined();
    expect(result.wpSync.revid).toBe(wpSyncMeta.revid);
    expect(result.wpSync.page).toBe(wpSyncMeta.page);
  });

  it('marks historical WP:AISIGNS indicators and supports includeHistorical: false', () => {
    const historicalIds = registry
      .list()
      .filter((p) => p.historical)
      .map((p) => p.id);
    expect(historicalIds).toContain(13); // Em dash overuse
    expect(historicalIds).toContain(20); // Cutoff disclaimers

    const text =
      'The project — which started last year — has grown — reaching new heights — and continues — steadily.';
    const withHistorical = analyze(text, { includeHistorical: true });
    const withoutHistorical = analyze(text, { includeHistorical: false });

    expect(withHistorical.findings.some((f) => f.patternId === 13)).toBe(true);
    expect(withoutHistorical.findings.some((f) => f.patternId === 13)).toBe(false);
  });

  it('detects extended negative parallelisms (not X, but Y / Y rather than X)', () => {
    const text =
      'The update prioritizes speed rather than visual flair. It is not a minor patch, but a full rewrite.';
    const result = analyze(text, { patternsToCheck: [9] });
    expect(result.findings.length).toBe(1);
    expect(result.findings[0].matchCount).toBeGreaterThanOrEqual(2);
  });

  it('detects flat punctuation profile in longer prose without semicolons, parens, or em dashes', () => {
    const sentence =
      'The team shipped the new service on Monday morning and monitored every metric carefully across the staging cluster until evening.';
    const longFlatText = Array(10).fill(sentence).join(' ');
    const result = analyze(longFlatText, { patternsToCheck: [31] });
    expect(result.findings.length).toBe(1);
    expect(result.findings[0].patternName).toBe('Flat punctuation profile');

    const withParens = `${longFlatText} (Notes were archived in Jira.)`;
    const resultWithParens = analyze(withParens, { patternsToCheck: [31] });
    expect(resultWithParens.findings.length).toBe(0);
  });
});
