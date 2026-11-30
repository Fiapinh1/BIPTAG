import { describe, expect, it } from 'vitest';
import { composeKnownIssueTag, findKnownIssueCandidates, knownIssueTagError } from '../src/services/known-issues';
import type { SmartTagPattern } from '../src/types/domain';

const pattern: SmartTagPattern = { prefix: '9840000', length: 15, numericOnly: true };
const assignments = [
  { tagNumber: '984000010514961', validationStatus: 'valid_tag' as const },
  { tagNumber: '984000098400001', validationStatus: 'valid_tag' as const },
  { tagNumber: '123000010514961', validationStatus: 'suspicious_tag' as const },
  { tagNumber: '9840000123', validationStatus: 'invalid_tag' as const }
];

describe('known issue tags', () => {
  it('accepts an imported valid tag entered as a suffix or a full number', () => {
    for (const input of ['10514961', '984000010514961', '9840000 10514961']) {
      expect(knownIssueTagError(composeKnownIssueTag(input, pattern), assignments, pattern)).toBeNull();
    }
  });

  it('adds the prefix even when the suffix starts with the same digits', () => {
    const tag = composeKnownIssueTag('98400001', pattern);
    expect(tag).toBe('984000098400001');
    expect(knownIssueTagError(tag, assignments, pattern)).toBeNull();
  });

  it('rejects a correctly formatted tag absent from the imported spreadsheet', () => {
    expect(knownIssueTagError('984000099999999', assignments, pattern)).toContain('não está na planilha');
  });

  it('rejects empty input without turning it into a prefix-only tag', () => {
    expect(composeKnownIssueTag('', pattern)).toBe('');
    expect(knownIssueTagError('', assignments, pattern)).toContain('Informe a SmartTag');
  });

  it('preserves a pasted full number with a different prefix and rejects it', () => {
    const tag = composeKnownIssueTag('123000010514961', pattern);
    expect(tag).toBe('123000010514961');
    expect(knownIssueTagError(tag, assignments, pattern)).toContain('não é válida');
  });

  it('rejects an invalid imported tag', () => {
    expect(knownIssueTagError('9840000123', assignments, pattern)).toContain('não é válida');
  });

  it('rechecks a draft against a changed pattern', () => {
    expect(knownIssueTagError(assignments[0].tagNumber, assignments, { ...pattern, prefix: '1230000' })).toContain('não é válida');
  });

  it('accepts valid imported tags when there is no fixed prefix', () => {
    const noPrefix = { ...pattern, prefix: '' };
    expect(composeKnownIssueTag(assignments[0].tagNumber, noPrefix)).toBe(assignments[0].tagNumber);
    expect(knownIssueTagError(assignments[0].tagNumber, assignments, noPrefix)).toBeNull();
  });
});

describe('selecting an animal and SmartTag for an error', () => {
  const rows = [
    { tagNumber: '984000010514961', expectedAnimal: '1415' },
    { tagNumber: '984000010514962', expectedAnimal: '1415' },
    { tagNumber: '984000010514963', expectedAnimal: '14150' },
    { tagNumber: '984000010514964', expectedAnimal: null }
  ];
  it('returns every collar of the exact animal for explicit selection', () => {
    expect(findKnownIssueCandidates(rows, { mode: 'animal', query: '1415', tagNumber: '' }, pattern)).toEqual(rows.slice(0, 2));
    expect(findKnownIssueCandidates(rows, { mode: 'animal', query: '141', tagNumber: '' }, pattern)).toEqual([]);
  });
  it('finds full tags and suffixes and shows an unlinked collar without inventing an animal', () => {
    for (const query of ['10514961', '984000010514961']) expect(findKnownIssueCandidates(rows, { mode: 'tag', query, tagNumber: '' }, pattern)).toEqual([rows[0]]);
    expect(findKnownIssueCandidates(rows, { mode: 'tag', query: '10514964', tagNumber: '' }, pattern)).toEqual([rows[3]]);
  });
  it('does not fall back to another identifier when the search is empty or unknown', () => {
    expect(findKnownIssueCandidates(rows, { mode: 'animal', query: '', tagNumber: '' }, pattern)).toEqual([]);
    expect(findKnownIssueCandidates(rows, { mode: 'tag', query: '99999999', tagNumber: '' }, pattern)).toEqual([]);
  });
});
