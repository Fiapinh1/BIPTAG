import {useId} from 'react';
import type {AnimalWatchPurpose} from '../types/domain';

export function AnimalWatchPurposePicker({value, disabled, onChange}: {
  value: AnimalWatchPurpose; disabled: boolean; onChange: (purpose: AnimalWatchPurpose) => void;
}) {
  const id = useId();
  return <fieldset className="animal-watch-purpose" disabled={disabled}>
    <legend>Finalidade</legend>
    <div>{([{value: 'locate', label: 'Localizar animal'}, {value: 'no_collar', label: 'Não colocar colar'}] as const).map(option => <label key={option.value}>
      <input type="radio" name={`${id}-purpose`} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
      <span>{option.label}</span>
    </label>)}</div>
    <p>{value === 'no_collar' ? 'Impede o vínculo de uma tag no cadastro de novas tags.' : 'Avisa quando você informar este brinco.'}</p>
  </fieldset>;
}
