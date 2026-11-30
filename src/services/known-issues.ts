import { validateSmartTag } from './excel';
import type { SmartTagPattern, TagAssignment } from '../types/domain';

export function composeKnownIssueTag(input: string, pattern?: SmartTagPattern | null) {
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits || !pattern?.prefix || digits.length >= pattern.length) return digits;
  return `${pattern.prefix}${digits}`;
}

export function knownIssueTagError(
  tagNumber: string,
  assignments: Pick<TagAssignment, 'tagNumber' | 'validationStatus'>[],
  pattern?: SmartTagPattern | null
): string | null {
  if (!tagNumber) return 'Informe a SmartTag do erro e selecione o cadastro.';
  const matches = assignments.filter((item) => item.tagNumber === tagNumber);
  if (!matches.length) return 'Esta SmartTag não está na planilha importada. Confira o número e tente novamente.';
  if (!matches.some((item) => item.validationStatus === 'valid_tag')
    || (pattern && validateSmartTag(tagNumber, pattern).status !== 'valid_tag')) {
    return 'Esta SmartTag não é válida para o padrão confirmado. Confira o número e o padrão da planilha.';
  }
  return null;
}

export type KnownIssueSelection = { mode: 'animal' | 'tag'; query: string; tagNumber: string };
export const emptyKnownIssueSelection = (): KnownIssueSelection => ({ mode: 'animal', query: '', tagNumber: '' });
type IssueAssignment = Pick<TagAssignment, 'tagNumber' | 'expectedAnimal'>;

export function findKnownIssueCandidates(assignments: IssueAssignment[], selection: KnownIssueSelection, pattern?: SmartTagPattern | null) {
  const query = selection.query.trim();
  if (!query) return [];
  const tag = composeKnownIssueTag(query, pattern);
  const unique = new Map<string, IssueAssignment>();
  for (const item of assignments) {
    const matches = selection.mode === 'animal'
      ? item.expectedAnimal?.toUpperCase() === query.toUpperCase()
      : item.tagNumber === tag;
    if (matches) unique.set(`${item.tagNumber}:${item.expectedAnimal ?? ''}`, item);
  }
  return [...unique.values()];
}
