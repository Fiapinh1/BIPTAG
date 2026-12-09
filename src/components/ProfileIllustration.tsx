import {useState} from 'react';
import type {ProfileAvatarOption} from '../config/avatars';

/** Decorative portraits use the selected account avatar without changing the page's content. */
export function ProfileIllustration({avatar, variant}: {avatar?: ProfileAvatarOption; variant: 'registration' | 'summary'}) {
  const [failed, setFailed] = useState<string>();
  if (!avatar || failed === avatar.id) return variant === 'registration'
    ? <img className="registration-setup__illustration" src="/images/registration-tag-illustration.webp" alt="" width={720} height={480} decoding="async" />
    : <img className="audit-summary__hero-image" src="/images/farm-summary-hero.webp" alt="" width={960} height={640} decoding="async" />;
  return <div className={`profile-illustration profile-illustration--${variant}`} aria-hidden="true">
    <img src={avatar.src} alt="" width={256} height={256} decoding="async" onError={() => setFailed(avatar.id)} />
  </div>;
}
