// Adapted from user-owned repository: https://github.com/chillforai-droid/Talk3d-Charector-Studio
export type CharacterPresetId =
  | 'host'
  | 'indian'
  | 'mythology'
  | 'teacher'
  | 'cop'
  | 'comedy';

export type StudioArchetype =
  | 'studio-host'
  | 'studio-indian'
  | 'studio-mythology'
  | 'studio-teacher'
  | 'studio-cop'
  | 'studio-comedy';

export const STUDIO_ARCHETYPE_TO_PRESET: Record<StudioArchetype, CharacterPresetId> = {
  'studio-host': 'host',
  'studio-indian': 'indian',
  'studio-mythology': 'mythology',
  'studio-teacher': 'teacher',
  'studio-cop': 'cop',
  'studio-comedy': 'comedy',
};

export function isStudioArchetype(archetype: string): archetype is StudioArchetype {
  return archetype in STUDIO_ARCHETYPE_TO_PRESET;
}
