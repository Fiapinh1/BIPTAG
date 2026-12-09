export const avatars = [
  {id: 'holandesa', name: 'Holandesa'},
  {id: 'holandesa-vermelha', name: 'Holandesa vermelha'},
  {id: 'jersey', name: 'Jersey'},
  {id: 'girolando', name: 'Girolando'},
  {id: 'gir', name: 'Gir'},
  {id: 'pardo-suico', name: 'Pardo suíço'},
  {id: 'guzera', name: 'Guzerá'},
  {id: 'simental', name: 'Simental'}
].map(avatar => ({...avatar, src: `/biptag_avatares/avatars/${avatar.id}.webp`}));

export const findAvatar = (id: unknown) => avatars.find(avatar => avatar.id === id);
export type ProfileAvatarOption = typeof avatars[number];
