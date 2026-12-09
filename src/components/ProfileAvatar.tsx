import {useState} from 'react';
import type {ConnectionKind} from '../services/connection-state';
import {UserIcon} from '../icons/Icons';
import type {avatars} from '../config/avatars';

export function ProfileAvatar({avatar, kind, animated = false, large = false}: {
  avatar?: typeof avatars[number]; kind: ConnectionKind; animated?: boolean; large?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  return <span className={`profile-avatar profile-avatar--${kind}${large ? ' profile-avatar--large' : ''}${animated ? ' is-syncing' : ''}`} aria-hidden="true">
    <span className="profile-avatar__image">{avatar && failed !== avatar.id ? <img src={avatar.src} alt="" width={large ? 100 : 28} height={large ? 100 : 28} onError={() => setFailed(avatar.id)} /> : <UserIcon size={large ? 44 : 23} />}</span>
  </span>;
}
