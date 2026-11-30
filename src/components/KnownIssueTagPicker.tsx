import { useId } from 'react';
import type { SmartTagPattern, TagAssignment } from '../types/domain';
import { findKnownIssueCandidates, type KnownIssueSelection } from '../services/known-issues';
import { CheckIcon, CowIcon, TagIcon } from '../icons/Icons';

export function KnownIssueTagPicker({ assignments, pattern, selection, onChange, disabled = false }: {
  assignments: Pick<TagAssignment, 'tagNumber' | 'expectedAnimal'>[]; pattern?: SmartTagPattern | null;
  selection: KnownIssueSelection; onChange: (selection: KnownIssueSelection) => void; disabled?: boolean;
}) {
  const inputId = useId();
  const candidates = findKnownIssueCandidates(assignments, selection, pattern);
  return <div className="known-tag-picker">
    <div className="known-tag-picker__modes" role="group" aria-label="Buscar erro por"><button type="button" disabled={disabled} aria-pressed={selection.mode === 'animal'} onClick={() => onChange({ mode: 'animal', query: '', tagNumber: '' })}><CowIcon size={17} />Animal</button><button type="button" disabled={disabled} aria-pressed={selection.mode === 'tag'} onClick={() => onChange({ mode: 'tag', query: '', tagNumber: '' })}><TagIcon size={17} />Tag</button></div>
    <label className="field-label" htmlFor={inputId}>{selection.mode === 'animal' ? 'Brinco do animal' : 'SmartTag'}</label>
    <input id={inputId} className="text-input" inputMode={selection.mode === 'animal' ? 'text' : 'numeric'} placeholder={selection.mode === 'animal' ? 'Ex.: 1415' : 'Tag completa ou dígitos finais'} disabled={disabled} value={selection.query} onChange={event => onChange({ ...selection, query: event.target.value.replace(selection.mode === 'animal' ? /[^0-9A-Za-z_-]/g : /[^0-9]/g, ''), tagNumber: '' })} />
    {selection.query && <div className="known-tag-picker__results" aria-live="polite">
      {candidates.length ? <><p>{candidates.length > 1 ? 'Selecione a SmartTag que apresenta o erro.' : 'Confirme o animal e a SmartTag.'}</p>{candidates.map(item => <button type="button" key={`${item.tagNumber}:${item.expectedAnimal}`} disabled={disabled} aria-pressed={selection.tagNumber === item.tagNumber} onClick={() => onChange({ ...selection, tagNumber: item.tagNumber })}>
        <span><small>Animal</small><strong>{item.expectedAnimal || 'Sem vínculo'}</strong></span><span><small>SmartTag</small><strong>{item.tagNumber}</strong></span>{selection.tagNumber === item.tagNumber ? <CheckIcon size={20} /> : <span className="known-tag-picker__select">Selecionar</span>}
      </button>)}</> : <p>Nenhum cadastro encontrado na planilha. Confira o número.</p>}
    </div>}
  </div>;
}
