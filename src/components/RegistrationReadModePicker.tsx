import { ChevronRightIcon, KeyboardIcon, StickReaderIcon } from '../icons/Icons';
import { NfcReaderIcon } from './NfcReaderIcon';

export type RegistrationReadMode = 'choose' | 'manual' | 'phone' | 'bluetooth';

export function RegistrationReadModePicker({ onSelect }: { onSelect: (mode: RegistrationReadMode) => void }) {
  return <div className="registration-mode-picker" role="group" aria-labelledby="registration-mode-title">
    <div className="registration-mode-picker__intro"><span className="eyebrow">NOVO VÍNCULO</span><h2 id="registration-mode-title">Como você quer cadastrar?</h2><p>Escolha como informar a SmartTag.</p></div>
    {[
      { mode: 'manual' as const, icon: <KeyboardIcon size={28} />, title: 'Digitar manualmente', text: 'Use um prefixo fixo e digite só o final.' },
      { mode: 'bluetooth' as const, icon: <StickReaderIcon size={32} />, title: 'Usar bastão Bluetooth', text: 'Leia com o HHR5000SN e informe o brinco.' },
      { mode: 'phone' as const, icon: <NfcReaderIcon size={36} />, title: 'Usar NFC do telefone', text: 'Encoste a tag no celular e informe o brinco.' }
    ].map(option => <button type="button" key={option.mode} className={`audit-mode-option audit-mode-option--${option.mode}`} onClick={() => onSelect(option.mode)}>
      <span className="audit-mode-option__icon">{option.icon}</span><span className="audit-mode-option__copy"><strong>{option.title}</strong><small>{option.text}</small></span><ChevronRightIcon size={20} />
    </button>)}
  </div>;
}
