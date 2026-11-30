import 'fake-indexeddb/auto';
import * as XLSX from 'xlsx';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/db';
import type { Audit, AuditRecord, EffectiveTagAssignment, TagAssignment, TagValidationStatus } from '../src/types/domain';
import {
  classifyReading,
  correctConfirmedReading,
  detectReciprocalSwap,
  getPossibleTagTypos,
  markPendingTagsNotFound,
  rebuildEffectiveState,
  saveReading,
  updateConfirmedTagAction
} from '../src/services/audit-engine';
import { deriveReconciliation } from '../src/services/reconciliation';
import { getFieldReadingProgress } from '../src/services/audit-progress';
import { buildAuditReportRows, buildAuditWhatsAppText, createAuditWorkbook, writeStyledAuditWorkbook } from '../src/services/excel';

const AUDIT_ID = 'audit-test';

function now() {
  return new Date().toISOString();
}

async function resetDb() {
  await db.delete();
  await db.open();
}

async function seedAudit(assignmentsInput: Array<{
  tag: string;
  animal: string | null;
  validationStatus?: TagValidationStatus;
  effectiveAnimal?: string | null;
}>) {
  const timestamp = now();
  const audit: Audit = {
    id: AUDIT_ID,
    farmName: 'Teste',
    sourceFileName: 'Tags.xlsx',
    createdAt: timestamp,
    updatedAt: timestamp,
    lastActivityAt: timestamp,
    startedAt: timestamp,
    status: 'in_progress',
    totalTags: assignmentsInput.length,
    totalRows: assignmentsInput.length,
    validTags: assignmentsInput.filter((item) => (item.validationStatus ?? 'valid_tag') === 'valid_tag').length,
    suspiciousTags: assignmentsInput.filter((item) => item.validationStatus === 'suspicious_tag').length,
    invalidTags: assignmentsInput.filter((item) => item.validationStatus === 'invalid_tag').length,
    tagPattern: { prefix: '9840000', length: 15, numericOnly: true },
    linkedTags: assignmentsInput.filter((item) => item.animal).length,
    issueCount: 0
  };
  const assignments: TagAssignment[] = assignmentsInput.map((item, index) => ({
    id: `tag-${index}`,
    auditId: AUDIT_ID,
    tagNumber: item.tag,
    functionName: null,
    typeName: null,
    expectedAnimal: item.animal,
    connectedSince: null,
    lastDetectedAt: null,
    lastDetectedFarm: null,
    validationStatus: item.validationStatus ?? 'valid_tag',
    validationReason: null
  }));
  const effectiveRows: EffectiveTagAssignment[] = assignments.map((assignment, index) => ({
    id: `effective-${index}`,
    auditId: AUDIT_ID,
    tagNumber: assignment.tagNumber,
    originalAnimal: assignment.expectedAnimal,
    effectiveAnimal: assignmentsInput[index].effectiveAnimal ?? null,
    status: assignment.validationStatus === 'invalid_tag'
      ? 'invalid'
      : assignment.validationStatus === 'suspicious_tag'
        ? 'suspicious'
        : 'pending',
    sourceAssignmentId: assignment.id,
    currentRecordId: null,
    relatedRecordId: null,
    updatedAt: timestamp,
    syncedAt: null,
    syncStatus: 'pending'
  }));

  await db.transaction('rw', db.audits, db.tagAssignments, db.effectiveTagAssignments, async () => {
    await db.audits.add(audit);
    await db.tagAssignments.bulkAdd(assignments);
    await db.effectiveTagAssignments.bulkAdd(effectiveRows);
  });

  return { audit, assignments };
}

async function saveConfirmed(input: {
  tag: string;
  assignment: TagAssignment | null;
  observed: string | null;
  status?: AuditRecord['status'];
  existingRecord?: AuditRecord | null;
}) {
  const status = input.status ?? await classifyReading(AUDIT_ID, input.tag, input.assignment, input.observed);
  return saveReading({
    auditId: AUDIT_ID,
    tagNumber: input.tag,
    assignment: input.assignment,
    expectedAnimal: input.assignment?.expectedAnimal ?? null,
    observedAnimal: input.observed,
    status,
    fieldDecision: status === 'correct' ? 'confirmed_match' : 'confirmed_physical_animal',
    source: 'manual',
    existingRecord: input.existingRecord ?? null
  });
}

async function saveTagWithoutAnimal(input: {
  tag: string;
  assignment: TagAssignment | null;
  existingRecord?: AuditRecord | null;
}) {
  return saveReading({
    auditId: AUDIT_ID,
    tagNumber: input.tag,
    assignment: input.assignment,
    expectedAnimal: input.assignment?.expectedAnimal ?? null,
    observedAnimal: null,
    status: 'tag_stored',
    fieldDecision: 'tag_without_animal',
    source: 'manual',
    existingRecord: input.existingRecord ?? null,
    operationalAction: input.assignment?.expectedAnimal ? 'remove_tag' : null,
    actionNote: input.assignment?.expectedAnimal
      ? 'Tag guardada sem animal.'
      : 'Tag ja estava sem animal.'
  });
}

async function saveAnimalWithoutEarTag(input: {
  tag: string;
  assignment: TagAssignment | null;
  existingRecord?: AuditRecord | null;
}) {
  return saveReading({
    auditId: AUDIT_ID,
    tagNumber: input.tag,
    assignment: input.assignment,
    expectedAnimal: input.assignment?.expectedAnimal ?? null,
    observedAnimal: null,
    status: 'animal_without_ear_tag',
    fieldDecision: 'animal_without_ear_tag',
    source: 'manual',
    existingRecord: input.existingRecord ?? null,
    operationalAction: null,
    note: 'Animal sem brinco visual.'
  });
}

function summaryValue(rows: (string | number)[][], label: string) {
  return rows.find((row) => row[0] === label)?.[1];
}

function finalResultRow(rows: ReturnType<typeof buildAuditReportRows>, tagNumber: string) {
  return rows.resultFinalRows.find((row) => row.smartTag === tagNumber);
}

function conferenceDecisionFor(rows: ReturnType<typeof buildAuditReportRows>, tagNumber: string) {
  return rows.conferenceRows.find((row) => row[2] === tagNumber)?.[7];
}

function conferenceConfirmedFor(rows: ReturnType<typeof buildAuditReportRows>, tagNumber: string) {
  return rows.conferenceRows.find((row) => row[2] === tagNumber)?.[5];
}

beforeEach(async () => {
  await resetDb();
});

describe('Effective state persistence during field work', () => {
  it('changes only the confirmed tag and preserves untouched sync metadata', async () => {
    const { assignments } = await seedAudit(Array.from({ length: 120 }, (_, index) => ({
      tag: `9840000${String(index + 1).padStart(8, '0')}`, animal: String(index + 1)
    })));
    const syncedAt = '2026-01-01T00:00:00.000Z';
    await db.effectiveTagAssignments.toCollection().modify({ syncStatus: 'synced', updatedAt: syncedAt, syncedAt });
    const before = await db.effectiveTagAssignments.toArray();
    const assignment = assignments[0];
    const record = await saveConfirmed({ tag: assignment.tagNumber, assignment, observed: assignment.expectedAnimal, status: 'correct' });
    const after = await db.effectiveTagAssignments.toArray();
    expect(after.filter((row) => row.tagNumber !== assignment.tagNumber)).toEqual(before.filter((row) => row.tagNumber !== assignment.tagNumber));
    expect(after.filter((row) => row.syncStatus === 'pending')).toHaveLength(1);
    expect(after.find((row) => row.tagNumber === assignment.tagNumber)).toMatchObject({
      id: 'effective-0', effectiveAnimal: assignment.expectedAnimal, status: 'confirmed', currentRecordId: record.id, syncedAt, syncStatus: 'pending'
    });
    await rebuildEffectiveState(AUDIT_ID);
    expect(await db.effectiveTagAssignments.toArray()).toEqual(after);
  });

  it('still rebuilds the complete result and restores missing or stale related states', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '751' },
      { tag: '984000010514962', animal: '752' },
      { tag: '984000010514963', animal: '753' }
    ]);
    const previous = await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '752', status: 'correct' });
    await db.effectiveTagAssignments.update('effective-1', { effectiveAnimal: 'outdated', status: 'pending', currentRecordId: null, relatedRecordId: 'outdated' });
    await db.effectiveTagAssignments.delete('effective-2');
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751', status: 'correct' });
    expect(await db.effectiveTagAssignments.get('effective-1')).toMatchObject({
      effectiveAnimal: '752', status: 'confirmed', currentRecordId: previous.id, relatedRecordId: null
    });
    expect(await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[2].tagNumber]).first()).toMatchObject({
      originalAnimal: '753', effectiveAnimal: null, status: 'pending', sourceAssignmentId: assignments[2].id, currentRecordId: null, syncedAt: null
    });
    expect(await db.effectiveTagAssignments.count()).toBe(3);
  });

  it('retains physical evidence if the effective batch fails and can recover without duplicating the reading', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const before = await db.effectiveTagAssignments.toArray();
    const failedWrite = vi.spyOn(db.effectiveTagAssignments, 'bulkPut').mockRejectedValueOnce(new Error('Storage unavailable'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let record: AuditRecord;
    try {
      record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751', status: 'correct' });
      expect(warning).toHaveBeenCalled();
    } finally { failedWrite.mockRestore(); warning.mockRestore(); }
    expect(await db.auditRecords.get(record!.id)).toMatchObject({ observedAnimal: '751', status: 'correct', isCurrent: true, syncStatus: 'pending' });
    expect(await db.effectiveTagAssignments.toArray()).toEqual(before);
    await rebuildEffectiveState(AUDIT_ID);
    expect((await db.effectiveTagAssignments.get('effective-0'))?.currentRecordId).toBe(record!.id);
    expect(await db.auditRecords.count()).toBe(1);
  });
});

describe('Simple Excel report', () => {
  const rowsOf = (book: XLSX.WorkBook, sheet: string) => XLSX.utils.sheet_to_json<string[]>(book.Sheets[sheet], { header: 1, defval: '', raw: true });

  async function screenshotExample() {
    const { audit, assignments } = await seedAudit([
      { tag: '984000010772185', animal: '348' },
      { tag: '984000010772194', animal: '336' },
      { tag: '984000010772161', animal: '2' },
      { tag: '984000010772162', animal: '237' },
      { tag: '984000010772187', animal: '347' },
      { tag: '984000010772175', animal: '337' }
    ]);
    audit.farmName = 'Fazenda Santá Fé';
    audit.finishedAt = '2026-10-26T18:23:29.000Z';
    for (const index of [0, 2, 3]) await saveConfirmed({ tag: assignments[index].tagNumber, assignment: assignments[index], observed: assignments[index].expectedAnimal, status: 'correct' });
    await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '337' });
    await saveConfirmed({ tag: assignments[5].tagNumber, assignment: assignments[5], observed: '999' });
    await markPendingTagsNotFound(AUDIT_ID);
    await saveConfirmed({ tag: '984000010772999', assignment: null, observed: '402', status: 'new_tag' });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    return { audit, assignments, records, effective, workbook: createAuditWorkbook(audit, records, [], effective, [], assignments) };
  }

  it('exports the four primary report sections in the required order', async () => {
    const { workbook } = await screenshotExample();
    expect(workbook.SheetNames).toEqual(['CORRIGIR NO NEDAP', 'REVISAR', 'CONFERÊNCIA', 'RESUMO']);
    const actions = rowsOf(workbook, 'CORRIGIR NO NEDAP');
    expect(actions[0]).toEqual(['ACAO', 'SMARTTAG', 'CADASTRO ATUAL', 'CORRIGIR PARA', 'ANIMAL', 'OBSERVACAO']);
    expect(actions.slice(1).map((row) => [row[0], row[2], row[3], row[4]])).toEqual([
      ['MOVER TAG', '336', '337', '337'],
      ['MOVER TAG', '337', '999', '999'],
      ['CADASTRAR TAG', 'SEM CADASTRO', '402', '402']
    ]);
    expect(rowsOf(workbook, 'REVISAR').some((row) => row[0] === 'TAG NAO LOCALIZADA')).toBe(true);
    expect(rowsOf(workbook, 'CONFERÊNCIA')[0]).toEqual([
      'SEQUÊNCIA', 'DATA/HORA', 'TAG', 'ANIMAL NEDAP', 'ANIMAL OBSERVADO', 'CONFIRMADO?', 'ORIGEM', 'DECISÃO', 'EVENTO RELACIONADO', 'OBSERVAÇÃO'
    ]);
    expect(rowsOf(workbook, 'RESUMO').find((row) => row[0] === 'Fazenda')?.[1]).toBe('Fazenda Santá Fé');
    expect(workbook.Sheets['CORRIGIR NO NEDAP']['!autofilter']?.ref).toBe('A1:F4');
  });

  it('preserves the row colors, filters and full SmartTag numbers in a real XLSX file', async () => {
    const { workbook } = await screenshotExample();
    const bytes = await writeStyledAuditWorkbook(workbook);
    const parsed = XLSX.read(bytes, { type: 'array', cellStyles: true, cellNF: true });
    const sheet = parsed.Sheets['CORRIGIR NO NEDAP'];
    expect(sheet.A1.s.fgColor.rgb).toBe('C5D9F1');
    expect(sheet.B2.t).toBe('s');
    expect(sheet.B2.z).toBe('@');
    expect(sheet.B2.v).toBe('984000010772194');
    expect(sheet['!autofilter']?.ref).toBe('A1:F4');
    expect(rowsOf(parsed, 'REVISAR').length).toBeGreaterThan(1);
  });

  it('keeps only the final correction and all previous readings in history', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '3001', existingRecord: first });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, records, [], effective, [], assignments);
    expect(rowsOf(workbook, 'CORRIGIR NO NEDAP').slice(1).map((row) => [row[0], row[3]])).toEqual([['MOVER TAG', '3001']]);
    expect(rowsOf(workbook, 'CONFERÊNCIA').slice(1).map((row) => row[4])).toEqual(['2001', '3001']);
  });

  it('does not mark unread tags as missing or put them among Nedap corrections', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, [], [], effective, [], assignments);
    expect(rowsOf(workbook, 'CORRIGIR NO NEDAP')).toHaveLength(1);
    expect(rowsOf(workbook, 'REVISAR')).toHaveLength(1);
    expect(rowsOf(workbook, 'CONFERÊNCIA')).toHaveLength(1);
  });

  it('keeps removals, replacements and out-of-use decisions explicit, and retains both notes', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000010514961', animal: '1001' },
      { tag: '984000010514962', animal: '1002' },
      { tag: '984000010514963', animal: '1003' },
      { tag: '984000010514964', animal: null }
    ]);
    for (const [index, action] of (['remove_tag', 'replace_tag', 'tag_out_of_use'] as const).entries()) {
      await saveReading({ auditId: AUDIT_ID, tagNumber: assignments[index].tagNumber, assignment: assignments[index], expectedAnimal: assignments[index].expectedAnimal, observedAnimal: assignments[index].expectedAnimal, status: 'correct', fieldDecision: 'confirmed_match', source: 'manual', existingRecord: null, operationalAction: action, note: 'Observação do operador', actionNote: 'Decisão operacional' });
    }
    await saveTagWithoutAnimal({ tag: assignments[3].tagNumber, assignment: assignments[3] });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, records, [], effective, [], assignments);
    expect(rowsOf(workbook, 'CORRIGIR NO NEDAP').slice(1).map((row) => [row[0], row[3]])).toEqual([
      ['REMOVER VINCULO', 'SEM ANIMAL'],
      ['SUBSTITUIR TAG', 'NOVA TAG'],
      ['TAG FORA DE USO', 'FORA DE USO']
    ]);
    expect(rowsOf(workbook, 'CONFERÊNCIA')[1][9]).toBe('Observação do operador | Decisão operacional');
  });

  it('exports both final movements of a reciprocal swap as separate tag rows', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }, { tag: '984000010514962', animal: '1002' }]);
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '1002' });
    const second = await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '1001' });
    await detectReciprocalSwap(second);
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, records, [], effective, [], assignments);
    const actionRows = rowsOf(workbook, 'CORRIGIR NO NEDAP').slice(1);
    expect(actionRows).toHaveLength(1);
    expect(actionRows[0][0]).toBe('TROCAR TAGS');
    expect(actionRows[0][2]).toContain('1001: 984000010514961');
    expect(actionRows[0][2]).toContain('1002: 984000010514962');
    expect(actionRows[0][3]).toContain('1001: 984000010514962');
    expect(actionRows[0][3]).toContain('1002: 984000010514961');
  });

  it('removes a missing result after the tag is physically confirmed', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    await markPendingTagsNotFound(AUDIT_ID);
    const previous = await db.auditRecords.where('auditId').equals(AUDIT_ID).first();
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '1001', existingRecord: previous });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, records, [], effective, [], assignments);
    expect(rowsOf(workbook, 'CORRIGIR NO NEDAP')).toHaveLength(1);
    expect(rowsOf(workbook, 'CONFERÊNCIA').slice(1).map((row) => row[7])).toEqual(['TAG NAO LOCALIZADA', 'CORRETA']);
  });
});

describe('Optional actions after a correct confirmation', () => {
  it('saves a correct reading as keep_tag without another confirmation or history row', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    expect(record.status).toBe('correct');
    expect(record.operationalAction).toBe('keep_tag');
    expect(record.reviewStatus).toBe('not_required');
    expect(await db.auditRecords.count()).toBe(1);
    const state = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, record.tagNumber]).first();
    expect(state?.effectiveAnimal).toBe('751');
  });

  it('applies removal to the selected reading and rebuilds its effective state only', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }, { tag: '984000010514962', animal: '888' }]);
    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '888' });
    const changed = await updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: first.id, action: 'remove_tag', actionNote: 'Retirada no campo' });
    expect(changed?.operationalAction).toBe('remove_tag');
    expect(changed?.scannedAt).toBe(first.scannedAt);
    expect(changed?.fieldDecision).toBe(first.fieldDecision);
    expect(changed?.reviewStatus).toBe('open');
    const states = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    expect(states.find((row) => row.tagNumber === first.tagNumber)?.effectiveAnimal).toBeNull();
    expect(states.find((row) => row.tagNumber === assignments[1].tagNumber)?.effectiveAnimal).toBe('888');
    expect(await db.auditRecords.count()).toBe(2);
  });

  it('adds an observation without replacing an already selected removal', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    await updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: record.id, action: 'remove_tag', actionNote: 'Retirar vínculo após auditoria' });
    const changed = await updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: record.id, note: 'Colar retirado pelo operador' });
    expect(changed?.operationalAction).toBe('remove_tag');
    expect(changed?.actionNote).toBe('Retirar vínculo após auditoria');
    expect(changed?.note).toBe('Colar retirado pelo operador');
    expect(await db.auditRecords.count()).toBe(1);
  });

  it('rejects a superseded reading and cannot erase a newer physical fact', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const previous = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '999', existingRecord: previous });
    expect(await updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: previous.id, action: 'remove_tag' })).toBeNull();
    const state = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, previous.tagNumber]).first();
    expect(state?.effectiveAnimal).toBe('999');
    expect((await db.auditRecords.get(previous.id))?.operationalAction).toBe('keep_tag');
  });

  it('rejects finished audits and readings belonging to another audit', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    expect(await updateConfirmedTagAction({ auditId: 'other', recordId: record.id, action: 'replace_tag' })).toBeNull();
    await db.audits.update(AUDIT_ID, { status: 'finished' });
    expect(await updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: record.id, action: 'replace_tag' })).toBeNull();
    expect((await db.auditRecords.get(record.id))?.operationalAction).toBe('keep_tag');
  });

  it('rolls back the action if rebuilding the effective state fails', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '751' }]);
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '751' });
    const failingUpdate = vi.spyOn(db.effectiveTagAssignments, 'bulkPut').mockRejectedValueOnce(new Error('Storage unavailable'));
    try {
      await expect(updateConfirmedTagAction({ auditId: AUDIT_ID, recordId: record.id, action: 'remove_tag' })).rejects.toThrow('Storage unavailable');
    } finally { failingUpdate.mockRestore(); }
    expect((await db.auditRecords.get(record.id))?.operationalAction).toBe('keep_tag');
    const state = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, record.tagNumber]).first();
    expect(state?.effectiveAnimal).toBe('751');
  });
});

describe('Same-animal tag typos and field reading totals', () => {
  it('flags the reported single-digit typo even when the imported tag passes pattern validation', async () => {
    const { assignments } = await seedAudit([{ tag: '984000009256954', animal: '751' }]);
    expect(await classifyReading(AUDIT_ID, '984000009156954', null, '751')).toBe('possible_typo');
    const candidates = await getPossibleTagTypos(AUDIT_ID, '984000009156954', '751');
    expect(candidates.map((item) => item.tagNumber)).toEqual(['984000009256954']);
    const saved = await saveConfirmed({ tag: '984000009156954', assignment: null, observed: '751' });
    expect(saved.tagNumber).toBe('984000009156954');
    expect((await db.tagAssignments.get(assignments[0].id))?.tagNumber).toBe('984000009256954');
  });

  it('does not suggest a similar number assigned to a different animal', async () => {
    await seedAudit([{ tag: '984000009256954', animal: '751', validationStatus: 'suspicious_tag' }]);
    expect(await classifyReading(AUDIT_ID, '984000009156954', null, '888')).toBe('new_tag');
    expect(await getPossibleTagTypos(AUDIT_ID, '984000009156954', '888')).toEqual([]);
  });

  it('requires exactly one changed digit and excludes invalid-length identifiers', async () => {
    await seedAudit([{ tag: '984000009256955', animal: '751' }, { tag: '98400000915695', animal: '751', validationStatus: 'invalid_tag' }]);
    expect(await classifyReading(AUDIT_ID, '984000009156954', null, '751')).toBe('new_tag');
  });

  it('returns every same-animal candidate without choosing one or changing the registry', async () => {
    await seedAudit([{ tag: '984000009256954', animal: '751' }, { tag: '984000009156955', animal: '751' }]);
    const candidates = await getPossibleTagTypos(AUDIT_ID, '984000009156954', '751');
    expect(candidates).toHaveLength(2);
    expect(await db.tagAssignments.count()).toBe(2);
  });

  it('rechecks typo evidence after correcting the observed animal', async () => {
    await seedAudit([{ tag: '984000009256954', animal: '751' }]);
    const previous = await saveConfirmed({ tag: '984000009156954', assignment: null, observed: '751' });
    const corrected = await correctConfirmedReading({ auditId: AUDIT_ID, originalRecord: previous, assignment: null, observedAnimal: '888' });
    expect(corrected?.status).toBe('new_tag');
    expect(previous.status).toBe('possible_typo');
  });

  it('counts ten physical tags while nine exact identifiers match the ten-row base', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000009256954', animal: '751' },
      ...Array.from({ length: 9 }, (_, index) => ({ tag: `98400001000000${index}`, animal: String(100 + index) }))
    ]);
    for (const assignment of assignments.slice(1)) await saveConfirmed({ tag: assignment.tagNumber, assignment, observed: assignment.expectedAnimal });
    const read = await saveConfirmed({ tag: '984000009156954', assignment: null, observed: '751' });
    const records = await db.auditRecords.toArray();
    const effective = await db.effectiveTagAssignments.toArray();
    expect(getFieldReadingProgress(records, effective, 10)).toEqual({ readCount: 10, outsideBase: 1, fieldPercent: 100 });
    expect(effective.filter((item) => item.sourceAssignmentId && item.status !== 'pending')).toHaveLength(9);
    const report = buildAuditReportRows(audit, records, [], effective, [], assignments);
    expect(report.metrics).toMatchObject({ fieldReadCount: 10, outsideBaseReadCount: 1, baseResolvedCount: 9, totalValid: 10 });
    expect(summaryValue(report.summaryRows, 'Tags lidas no campo')).toBe(10);
    expect(summaryValue(report.summaryRows, 'Percentual concluido')).toBe('90%');
    await correctConfirmedReading({ auditId: AUDIT_ID, originalRecord: read, assignment: null, observedAnimal: '888' });
    expect(getFieldReadingProgress(await db.auditRecords.toArray(), await db.effectiveTagAssignments.toArray(), 10).readCount).toBe(10);
  });

  it('includes extra tags in the final total without counting corrections twice or changing the base target', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000010514961', animal: '751' },
      { tag: '984000010514962', animal: '752' }
    ]);
    for (const assignment of assignments) await saveConfirmed({ tag: assignment.tagNumber, assignment, observed: assignment.expectedAnimal, status: 'correct' });
    const extra = await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '753', status: 'new_tag' });
    await correctConfirmedReading({ auditId: AUDIT_ID, originalRecord: extra, assignment: null, observedAnimal: '754' });
    const records = await db.auditRecords.toArray();
    const effective = await db.effectiveTagAssignments.toArray();
    const report = buildAuditReportRows(audit, records, [], effective, [], assignments);
    expect(report.metrics).toMatchObject({ fieldReadCount: 3, outsideBaseReadCount: 1, baseResolvedCount: 2, totalValid: 2, newTagsCount: 1 });
    expect(summaryValue(report.summaryRows, 'Tags lidas no campo')).toBe(3);
    expect(summaryValue(report.summaryRows, 'Tags lidas fora da planilha')).toBe(1);
    expect(summaryValue(report.summaryRows, 'Percentual concluido')).toBe('100%');
    const text = buildAuditWhatsAppText(audit, records, [], effective, [], assignments);
    expect(text).toContain('Tags lidas no campo: 3');
    expect(text).toContain('Tags lidas fora da planilha: 1');
    // The imported identifiers also classify extras when no effective snapshot is supplied.
    expect(buildAuditReportRows(audit, records, [], [], [], assignments).metrics.outsideBaseReadCount).toBe(1);
  });

  it('does not count marking pending tags missing as physical reads', async () => {
    await seedAudit([{ tag: '984000009256954', animal: '751' }]);
    await markPendingTagsNotFound(AUDIT_ID);
    expect(getFieldReadingProgress(await db.auditRecords.toArray(), await db.effectiveTagAssignments.toArray(), 1).readCount).toBe(0);
  });
});

describe('BIPTAG audit rules', () => {
  it('A. treats Nedap as reference and does not displace an unread pending tag', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '4199' },
      { tag: '984000010514962', animal: '4298', effectiveAnimal: '4298' }
    ]);

    const status = await classifyReading(AUDIT_ID, '984000010514961', assignments[0], '4298');
    const record = await saveConfirmed({ tag: '984000010514961', assignment: assignments[0], observed: '4298', status });

    const moved = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, '984000010514961']).first();
    const unread = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, '984000010514962']).first();
    expect(record.status).toBe('reassignment');
    expect(moved?.status).toBe('reassigned');
    expect(moved?.effectiveAnimal).toBe('4298');
    expect(unread?.status).toBe('pending');
    expect(unread?.currentRecordId).toBeNull();
  });

  it('B. closes a swap only after two reciprocal physical confirmations', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '717' },
      { tag: '984000010514962', animal: '907' }
    ]);

    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '907' });
    expect(await detectReciprocalSwap(first)).toBeNull();

    const second = await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '717' });
    const swap = await detectReciprocalSwap(second);

    expect(swap?.kind).toBe('swap');
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    expect(records.filter((record) => record.status === 'possible_swap')).toHaveLength(2);
    expect(records.every((record) => record.fieldDecision === 'confirmed_physical_animal')).toBe(true);
  });

  it('C. lets later confirmed evidence replace an older swap without creating audit conflict', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '717' },
      { tag: '984000010514962', animal: '907' },
      { tag: '984000010514963', animal: '288' }
    ]);

    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '907' });
    const second = await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '717' });
    await detectReciprocalSwap(second);

    const existingSwapRecord = (await db.auditRecords.get(first.id))!;
    const third = await saveConfirmed({
      tag: assignments[0].tagNumber,
      assignment: assignments[0],
      observed: '288',
      existingRecord: existingSwapRecord
    });
    const fourth = await saveConfirmed({ tag: assignments[2].tagNumber, assignment: assignments[2], observed: '717' });
    const swap = await detectReciprocalSwap(fourth);

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const reconciliation = deriveReconciliation(assignments, records);
    const conflictRecords = records.filter((record) => record.status === 'audit_conflict' || record.status === 'new_tag_conflict');
    const effective961 = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();

    expect(third.status).toBe('reassignment');
    expect(swap?.kind).toBe('swap');
    expect(conflictRecords).toHaveLength(0);
    expect(reconciliation.swapPairs).toHaveLength(1);
    expect(reconciliation.swapPairs[0].left.originalAnimal).toBe('717');
    expect(reconciliation.swapPairs[0].left.finalAnimal).toBe('288');
    expect(effective961?.effectiveAnimal).toBe('288');
  });

  it('D. classifies a real uncatalogued SmartTag as new_tag/register_new_tag', async () => {
    await seedAudit([{ tag: '984000010514961', animal: '717' }]);
    const status = await classifyReading(AUDIT_ID, '984000099999999', null, '4454');
    const record = await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '4454', status });
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, '984000099999999']).first();

    expect(status).toBe('new_tag');
    expect(record.operationalAction).toBe('register_new_tag');
    expect(effective?.status).toBe('new_tag');
  });

  it('E. links a tag without Nedap animal to the observed animal', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514964', animal: null }]);
    const status = await classifyReading(AUDIT_ID, assignments[0].tagNumber, assignments[0], '4110');
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '4110', status });
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();

    expect(status).toBe('linked');
    expect(record.operationalAction).toBe('link_tag');
    expect(effective?.status).toBe('linked');
    expect(effective?.effectiveAnimal).toBe('4110');
  });

  it('F. preserves effective state when a reading is not confirmed', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '717' }]);
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '717', status: 'correct' });
    const before = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();

    await saveReading({
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      assignment: assignments[0],
      expectedAnimal: assignments[0].expectedAnimal,
      observedAnimal: '9999',
      status: 'unconfirmed',
      fieldDecision: 'could_not_confirm',
      source: 'manual',
      existingRecord: null
    });
    const after = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();
    const unconfirmed = await db.auditRecords.where('auditId').equals(AUDIT_ID).and((record) => record.status === 'unconfirmed').first();

    expect(after?.effectiveAnimal).toBe(before?.effectiveAnimal);
    expect(after?.currentRecordId).toBe(before?.currentRecordId);
    expect(unconfirmed?.isCurrent).toBe(false);
  });

  it('G. detects a likely registry typo while keeping the physical tag as final evidence', async () => {
    await seedAudit([{ tag: '904000010514965', animal: '3333', validationStatus: 'suspicious_tag' }]);
    const status = await classifyReading(AUDIT_ID, '984000010514965', null, '3333');
    const record = await saveConfirmed({ tag: '984000010514965', assignment: null, observed: '3333', status });

    expect(status).toBe('possible_typo');
    expect(record.tagNumber).toBe('984000010514965');
    expect(record.operationalAction).toBe('register_new_tag');
  });

  it('H. creates a correction as a new event and keeps the previous evidence in history', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '717' }]);
    const original = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '907' });
    const corrected = await correctConfirmedReading({ auditId: AUDIT_ID, originalRecord: original, assignment: assignments[0], observedAnimal: '288' });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();

    expect(corrected?.status).toBe('reassignment');
    expect(corrected?.supersedesRecordId).toBe(original.id);
    expect(records).toHaveLength(2);
    expect(records.find((record) => record.id === original.id)?.isCurrent).toBe(false);
    expect(effective?.effectiveAnimal).toBe('288');
    expect(records.map((record) => record.observedAnimal).sort()).toEqual(['288', '907']);
  });

  it('I. keeps full chronological evidence with sequence numbers', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '717' }]);
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '717', status: 'correct' });
    await saveReading({
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      assignment: assignments[0],
      expectedAnimal: assignments[0].expectedAnimal,
      observedAnimal: null,
      status: 'unconfirmed',
      fieldDecision: 'could_not_confirm',
      source: 'manual',
      existingRecord: null
    });
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).sortBy('sequence');

    expect(records.map((record) => record.sequence)).toEqual([1, 2]);
    expect(records.map((record) => record.status)).toEqual(['correct', 'unconfirmed']);
  });

  it('J. treats a movement as MOVER TAG, not as a pending swap', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '4199' },
      { tag: '984000010514962', animal: '4298' }
    ]);
    const record = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '4298' });
    const swap = await detectReciprocalSwap(record);

    expect(swap).toBeNull();
    expect(record.status).toBe('reassignment');
    expect(record.operationalAction).toBe('move_tag');
  });

  it('K. resolves a three-tag chain from final confirmed evidence without false animal gaps', async () => {
    const { assignments } = await seedAudit([
      { tag: '984000010514961', animal: '717' },
      { tag: '984000010514962', animal: '907' },
      { tag: '984000010514963', animal: '288' }
    ]);

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '907' });
    await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '288' });
    await saveConfirmed({ tag: assignments[2].tagNumber, assignment: assignments[2], observed: '717' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const reconciliation = deriveReconciliation(assignments, records);

    expect(reconciliation.swapPairs).toHaveLength(0);
    expect(reconciliation.animalsWithoutConfirmedTag).toHaveLength(0);
    expect(reconciliation.stateByTag.get(assignments[0].tagNumber)?.finalAnimal).toBe('907');
    expect(reconciliation.stateByTag.get(assignments[1].tagNumber)?.finalAnimal).toBe('288');
    expect(reconciliation.stateByTag.get(assignments[2].tagNumber)?.finalAnimal).toBe('717');
  });

  it('L. uses the latest confirmed evidence when the same new tag is read in another animal', async () => {
    await seedAudit([{ tag: '984000010514961', animal: '717' }]);

    const first = await saveConfirmed({
      tag: '984000099999999',
      assignment: null,
      observed: '4454',
      status: 'new_tag'
    });
    const second = await saveConfirmed({
      tag: '984000099999999',
      assignment: null,
      observed: '288',
      status: 'new_tag',
      existingRecord: first
    });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, '984000099999999']).first();
    const reconciliation = deriveReconciliation([], records);

    expect(records).toHaveLength(2);
    expect(records.find((record) => record.id === first.id)?.isCurrent).toBe(false);
    expect(second.isCurrent).toBe(true);
    expect(records.filter((record) => record.status === 'audit_conflict' || record.status === 'new_tag_conflict')).toHaveLength(0);
    expect(effective?.effectiveAnimal).toBe('288');
    expect(reconciliation.stateByTag.get('984000099999999')?.finalAnimal).toBe('288');
  });

  it('M. reports no Nedap correction when the tag is correct', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '1001', status: 'correct' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(rows.actionRows).toHaveLength(1);
    expect(effective[0].status).toBe('confirmed');
  });

  it('N. keeps only the final animal gap when the old animal receives another tag', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000010514961', animal: '1001' },
      { tag: '984000010514962', animal: '1002' }
    ]);

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });
    await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '1001' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const reconciliation = deriveReconciliation(assignments, records);
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(reconciliation.stateByTag.get(assignments[0].tagNumber)?.finalAnimal).toBe('2001');
    expect(reconciliation.stateByTag.get(assignments[1].tagNumber)?.finalAnimal).toBe('1001');
    expect(reconciliation.animalsWithoutConfirmedTag.map((gap) => gap.animal)).toEqual(['1002']);
    expect(rows.animalGapRows).toContainEqual(expect.arrayContaining(['1002', assignments[1].tagNumber]));
    expect(rows.animalGapRows.slice(1).map((row) => row[0])).not.toContain('1001');
  });

  it('O. stores a tag without animal and suggests removing the Nedap link', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);

    await saveTagWithoutAnimal({ tag: assignments[0].tagNumber, assignment: assignments[0] });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(effective[0].status).toBe('without_animal');
    expect(effective[0].effectiveAnimal).toBeNull();
    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['REMOVER VINCULO', assignments[0].tagNumber, '1001', 'SEM ANIMAL']));
  });

  it('P. records a stored tag that was already without animal without Nedap action', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: null }]);

    await saveTagWithoutAnimal({ tag: assignments[0].tagNumber, assignment: assignments[0] });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(effective[0].status).toBe('without_animal');
    expect(rows.actionRows).toHaveLength(1);
  });

  it('Q. records animal without ear tag without inventing a movement', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);

    await saveAnimalWithoutEarTag({ tag: assignments[0].tagNumber, assignment: assignments[0] });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(records[0].observedAnimal).toBeNull();
    expect(records[0].operationalAction).toBeNull();
    expect(effective[0].status).toBe('unresolved');
    expect(effective[0].effectiveAnimal).toBe('1001');
    expect(rows.actionRows).toHaveLength(1);
    expect(rows.reviewRows).toContainEqual(expect.arrayContaining(['ANIMAL SEM BRINCO', assignments[0].tagNumber]));
  });

  it('R. keeps known alerts separate from the physical final state', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    const now = new Date().toISOString();
    await db.knownIssues.add({
      id: 'known-1',
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      type: 'stopped_sending',
      note: 'Parou de enviar antes da ordenha.',
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending'
    });

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const knownIssues = await db.knownIssues.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, knownIssues, assignments);

    expect(effective[0].effectiveAnimal).toBe('2001');
    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '1001', '2001']));
    expect(rows.reviewRows).toContainEqual(expect.arrayContaining(['PROBLEMA CONHECIDO', assignments[0].tagNumber]));
  });

  it('S. marks not located tags only when pending tags are finalized as missing', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000010514961', animal: '1001' },
      { tag: '984000010514962', animal: '1002' },
      { tag: '984000010514963', animal: '1003' }
    ]);
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '1001', status: 'correct' });
    await saveConfirmed({ tag: assignments[1].tagNumber, assignment: assignments[1], observed: '1002', status: 'correct' });

    let effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    expect(effective.find((item) => item.tagNumber === assignments[2].tagNumber)?.status).toBe('pending');

    await markPendingTagsNotFound(AUDIT_ID);
    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(effective.find((item) => item.tagNumber === assignments[2].tagNumber)?.status).toBe('not_found');
    expect(rows.reviewRows).toContainEqual(expect.arrayContaining(['TAG NAO LOCALIZADA', assignments[2].tagNumber]));
  });

  it('T. derives the Nedap report only from the final confirmed state', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '3001', existingRecord: first });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(records).toHaveLength(2);
    expect(effective[0].effectiveAnimal).toBe('3001');
    expect(rows.conferenceRows).toHaveLength(3);
    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '1001', '3001']));
    expect(rows.actionRows.flat().join(' ')).not.toContain('2001');
  });

  it('U. preserves all three readings in history while final state uses only the latest', async () => {
    const { assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);
    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });
    const second = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2002', existingRecord: first });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2003', existingRecord: second });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).sortBy('sequence');
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();

    expect(records.map((record) => record.observedAnimal)).toEqual(['2001', '2002', '2003']);
    expect(effective?.effectiveAnimal).toBe('2003');
  });

  it('V. TESTE A: stored tag wins after an intermediate movement and report removes original Nedap link', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);

    const movement = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '2001' });
    await saveTagWithoutAnimal({ tag: assignments[0].tagNumber, assignment: assignments[0], existingRecord: movement });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).sortBy('sequence');
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();
    const rows = buildAuditReportRows(audit, records, [], effective ? [effective] : [], [], assignments);
    const removeAction = rows.actionRows.find((row) => String(row[0]).startsWith('REMOVER'));

    expect(records.map((record) => record.observedAnimal)).toEqual(['2001', null]);
    expect(effective?.status).toBe('without_animal');
    expect(effective?.effectiveAnimal).toBeNull();
    expect(removeAction).toEqual(expect.arrayContaining([assignments[0].tagNumber, '1001', 'SEM ANIMAL']));
    expect(rows.actionRows.flat().join(' ')).not.toContain('2001');
    expect(rows.conferenceRows.flat().join(' ')).toContain('2001');
  });

  it('W. TESTE B: latest confirmed animal wins after a tag was stored without animal', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);

    const stored = await saveTagWithoutAnimal({ tag: assignments[0].tagNumber, assignment: assignments[0] });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '3001', existingRecord: stored });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).sortBy('sequence');
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();
    const rows = buildAuditReportRows(audit, records, [], effective ? [effective] : [], [], assignments);

    expect(records.map((record) => record.observedAnimal)).toEqual([null, '3001']);
    expect(effective?.effectiveAnimal).toBe('3001');
    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '1001', '3001']));
    expect(rows.actionRows.find((row) => String(row[0]).startsWith('REMOVER'))).toBeUndefined();
  });

  it('X. TESTE C: animal without ear tag does not erase the last confirmed physical link', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000010514961', animal: '1001' }]);

    const physicalLink = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '3001' });
    await saveAnimalWithoutEarTag({ tag: assignments[0].tagNumber, assignment: assignments[0], existingRecord: physicalLink });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).sortBy('sequence');
    const effective = await db.effectiveTagAssignments.where('[auditId+tagNumber]').equals([AUDIT_ID, assignments[0].tagNumber]).first();
    const rows = buildAuditReportRows(audit, records, [], effective ? [effective] : [], [], assignments);

    expect(records.map((record) => record.status)).toEqual(['reassignment', 'animal_without_ear_tag']);
    expect(records[1].observedAnimal).toBeNull();
    expect(records[1].operationalAction).toBeNull();
    expect(effective?.effectiveAnimal).toBe('3001');
    expect(rows.reviewRows).toContainEqual(expect.arrayContaining(['ANIMAL SEM BRINCO', assignments[0].tagNumber]));
  });

  it('Report 1. new field tags do not increase base coverage', async () => {
    const base = Array.from({ length: 9 }, (_, index) => ({
      tag: `98400001235000${index + 1}`,
      animal: `600${index + 1}`
    }));
    const { audit, assignments } = await seedAudit(base);

    for (const assignment of assignments.slice(0, 8)) {
      await saveConfirmed({ tag: assignment.tagNumber, assignment, observed: assignment.expectedAnimal, status: 'correct' });
    }
    await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '6018', status: 'new_tag' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(rows.metrics.totalValid).toBe(9);
    expect(rows.metrics.baseResolvedCount).toBe(8);
    expect(rows.metrics.newTagsCount).toBe(1);
    expect(summaryValue(rows.resultRows, 'Tags da base com resultado')).toBe(8);
    expect(summaryValue(rows.resultRows, 'Tags novas encontradas')).toBe(1);
  });

  it('Report 2. final confirmed state does not remain as a generic pending item', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6104' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6204', existingRecord: first });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);
    const tagReviewRows = rows.reviewRows.filter((row) => row[1] === assignments[0].tagNumber);

    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '6004', '6204']));
    expect(rows.actionRows.flat().join(' ')).not.toContain('6104');
    expect(tagReviewRows.map((row) => row[0])).not.toContain('PENDENCIA');
  });

  it('Report 3. animal without ear tag appears once and not as generic pending', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350006', animal: '6006' }]);

    await saveAnimalWithoutEarTag({ tag: assignments[0].tagNumber, assignment: assignments[0] });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);
    const tagRows = rows.reviewRows.filter((row) => row[1] === assignments[0].tagNumber);

    expect(tagRows.filter((row) => row[0] === 'ANIMAL SEM BRINCO')).toHaveLength(1);
    expect(tagRows.map((row) => row[0])).not.toContain('PENDENCIA');
  });

  it('Report 4. known issue does not automatically become INVESTIGAR when physical state is resolved', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350010', animal: '6010' }]);
    const timestamp = now();
    await db.knownIssues.add({
      id: 'known-report-1',
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      type: 'stopped_sending',
      note: 'Parou de enviar dados.',
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pending'
    });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6010', status: 'correct' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const knownIssues = await db.knownIssues.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, knownIssues, assignments);
    const knownIssueRow = rows.reviewRows.find((row) => row[0] === 'PROBLEMA CONHECIDO');

    expect(knownIssueRow?.[4]).not.toBe('INVESTIGAR');
    expect(finalResultRow(rows, assignments[0].tagNumber)?.acaoNoNedap).toBe('NENHUMA');
  });

  it('Report 5. confirmed animal outside imported base generates only a definitive move', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    const status = await classifyReading(AUDIT_ID, assignments[0].tagNumber, assignments[0], '6204');
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6204', status });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);
    const alertRow = rows.reviewRows.find((row) => row[0] === 'ANIMAL FORA DA BASE');

    expect(status).toBe('reassignment');
    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '6004', '6204']));
    expect(alertRow).toBeUndefined();
    expect(rows.reviewRows.flat().join(' ')).not.toContain('INVESTIGAR');
    expect(rows.reviewRows.filter((row) => row[1] === assignments[0].tagNumber).map((row) => row[0])).not.toContain('PENDENCIA');
  });

  it('Report 6. confirmed new tag receives CADASTRAR TAG decision in history', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350001', animal: '6001' }]);

    await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '6018', status: 'new_tag' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(conferenceDecisionFor(rows, '984000099999999')).toBe('CADASTRAR TAG');
  });

  it('Report 7. not located tag receives TAG NAO LOCALIZADA decision in history', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350009', animal: '6009' }]);

    await markPendingTagsNotFound(AUDIT_ID);

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(conferenceDecisionFor(rows, assignments[0].tagNumber)).toBe('TAG NAO LOCALIZADA');
  });

  it('Report 8. final result includes correct tags', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350001', animal: '6001' }]);

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6001', status: 'correct' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(finalResultRow(rows, assignments[0].tagNumber)?.status).toBe('CORRETA');
    expect(finalResultRow(rows, assignments[0].tagNumber)?.acaoNoNedap).toBe('NENHUMA');
  });

  it('Report 9. final result includes new tags found in field', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350001', animal: '6001' }]);

    await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '6018', status: 'new_tag' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(finalResultRow(rows, '984000099999999')?.status).toBe('NOVA');
    expect(finalResultRow(rows, '984000099999999')?.acaoNoNedap).toBe('CADASTRAR -> 6018');
  });

  it('Report 10. final result does not duplicate SmartTags', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6104' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6204', existingRecord: first });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);
    const smartTags = rows.resultFinalRows.map((row) => row.smartTag);

    expect(smartTags).toHaveLength(new Set(smartTags).size);
  });

  it('Report 11. special physical outcomes count as found tags but not located tags do not', async () => {
    const { audit, assignments } = await seedAudit([
      { tag: '984000012350001', animal: '6001' },
      { tag: '984000012350005', animal: '6005' },
      { tag: '984000012350006', animal: '6006' },
      { tag: '984000012350009', animal: '6009' }
    ]);

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6001', status: 'correct' });
    await saveTagWithoutAnimal({ tag: assignments[1].tagNumber, assignment: assignments[1] });
    await saveAnimalWithoutEarTag({ tag: assignments[2].tagNumber, assignment: assignments[2] });
    await markPendingTagsNotFound(AUDIT_ID);
    await saveConfirmed({ tag: '984000099999999', assignment: null, observed: '6018', status: 'new_tag' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(rows.metrics.baseResolvedCount).toBe(4);
    expect(rows.metrics.basePhysicallyFoundCount).toBe(3);
    expect(rows.metrics.baseNotLocatedCount).toBe(1);
    expect(rows.metrics.newTagsCount).toBe(1);
    expect(conferenceConfirmedFor(rows, assignments[1].tagNumber)).toBe('SIM');
    expect(conferenceConfirmedFor(rows, assignments[2].tagNumber)).toBe('SIM');
    expect(conferenceConfirmedFor(rows, assignments[3].tagNumber)).toBe('NAO');
  });

  it('Report 12. WhatsApp uses final Nedap action rows instead of stale operationalAction', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    await saveReading({
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      assignment: assignments[0],
      expectedAnimal: assignments[0].expectedAnimal,
      observedAnimal: '6204',
      status: 'animal_not_in_base',
      fieldDecision: 'confirmed_physical_animal',
      source: 'manual',
      existingRecord: null,
      operationalAction: 'investigate'
    });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const text = buildAuditWhatsAppText(audit, records, [], effective, [], assignments);

    expect(text).toContain('Tags da base com resultado: 1/1');
    expect(text).toContain('MOVER TAG: 6004 -> 6204, tag 984000012350004');
    expect(text).not.toContain('INVESTIGAR: animal 6204');
  });

  it('Report 13. SmartTag cells are exported as text without scientific notation in every sheet', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350001', animal: '6001' }]);

    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6001', status: 'correct' });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const workbook = createAuditWorkbook(audit, records, [], effective, [], assignments);
    const smartTagCells = workbook.SheetNames.flatMap((sheetName) =>
      Object.values(workbook.Sheets[sheetName]).filter((cell) =>
        typeof cell === 'object' &&
        cell !== null &&
        'v' in cell &&
        String(cell.v).includes(assignments[0].tagNumber)
      )
    );

    expect(smartTagCells.length).toBeGreaterThan(0);
    for (const cell of smartTagCells) {
      expect(cell.t).toBe('s');
      expect(cell.z).toBe('@');
      expect(String(cell.v)).not.toMatch(/e\+|E\+/);
    }
  });

  it('Report 14. Corrigir no Nedap contains only the final state', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    const first = await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6104' });
    await saveConfirmed({ tag: assignments[0].tagNumber, assignment: assignments[0], observed: '6204', existingRecord: first });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(rows.actionRows).toContainEqual(expect.arrayContaining(['MOVER TAG', assignments[0].tagNumber, '6004', '6204']));
    expect(rows.actionRows.flat().join(' ')).not.toContain('6104');
    expect(rows.actionRows.map((row) => row[0])).not.toContain('MANTER TAG');
  });

  it('keeps Bluetooth as the source in the conference history', async () => {
    const { audit, assignments } = await seedAudit([{ tag: '984000012350004', animal: '6004' }]);

    await saveReading({
      auditId: AUDIT_ID,
      tagNumber: assignments[0].tagNumber,
      assignment: assignments[0],
      expectedAnimal: assignments[0].expectedAnimal,
      observedAnimal: '6004',
      status: 'correct',
      fieldDecision: 'confirmed_match',
      source: 'bluetooth',
      existingRecord: null
    });

    const records = await db.auditRecords.where('auditId').equals(AUDIT_ID).toArray();
    const effective = await db.effectiveTagAssignments.where('auditId').equals(AUDIT_ID).toArray();
    const rows = buildAuditReportRows(audit, records, [], effective, [], assignments);

    expect(rows.conferenceRows.find((row) => row[2] === assignments[0].tagNumber)?.[6]).toBe('Bluetooth');
  });
});
