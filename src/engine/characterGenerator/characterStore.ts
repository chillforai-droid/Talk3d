import type { CharacterAppearanceOverride, CharacterConfig } from '../../types/talk3d';
import type { CharacterSpec } from './types';

const STORAGE_KEY = 'talk3d:generated-chars-v1';
const APPEARANCE_STORAGE_KEY = 'talk3d:model-appearance-v1';
const MAX_SAVED = 32;

export function loadSavedAppearanceOverrides(): Record<string, CharacterAppearanceOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveModelAppearanceOverride(
  characterId: string,
  override: CharacterAppearanceOverride
): Record<string, CharacterAppearanceOverride> {
  const existing = loadSavedAppearanceOverrides();
  const next = { ...existing, [characterId]: override };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function clearModelAppearanceOverride(
  characterId: string
): Record<string, CharacterAppearanceOverride> {
  const existing = loadSavedAppearanceOverrides();
  const next = { ...existing };
  delete next[characterId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function loadSavedGeneratedSpecs(): CharacterSpec[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGeneratedSpec(spec: CharacterSpec): CharacterSpec[] {
  const existing = loadSavedGeneratedSpecs().filter((item) => item.id !== spec.id);
  const next = [spec, ...existing].slice(0, MAX_SAVED);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function deleteGeneratedSpec(specId: string): CharacterSpec[] {
  const next = loadSavedGeneratedSpecs().filter((item) => item.id !== specId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function generatedSpecToCharacterConfig(spec: CharacterSpec): CharacterConfig {
  const isAnimal = spec.kind === 'animal';
  const isHero = spec.chassis === 'hero-studio';
  const label = isHero
    ? isAnimal
      ? 'Hero Animal · 3D'
      : spec.gender === 'female'
        ? 'Hero Female · 3D'
        : 'Hero Male · 3D'
    : isAnimal
      ? `${spec.species.charAt(0).toUpperCase() + spec.species.slice(1)} · Custom 3D`
      : `${spec.gender === 'female' ? 'Female' : 'Male'} · Custom 3D`;

  return {
    id: spec.id,
    name: spec.name,
    emotion: spec.expression === 'sad' ? 'sad' : spec.expression === 'angry' ? 'angry' : spec.expression === 'surprised' ? 'shocked' : 'funny',
    defaultReaction:
      spec.expression === 'sad'
        ? 'sad'
        : spec.expression === 'angry'
          ? 'angry'
          : spec.expression === 'surprised'
            ? 'shocked'
            : 'funny',
    archetype: isHero
      ? isAnimal
        ? 'panda'
        : spec.gender === 'female'
          ? 'meera'
          : 'veer'
      : isAnimal
        ? spec.species === 'donkey' || spec.species === 'monkey' || spec.species === 'lion' || spec.species === 'cat' || spec.species === 'dog' || spec.species === 'cow' || spec.species === 'goat'
          ? spec.species
          : 'monkey'
        : spec.gender === 'female'
          ? 'girl'
          : 'studio-host',
    speciesGroup: isAnimal ? 'animal' : 'human',
    emotionLabel: label,
    tagline: isHero
      ? 'Custom character built on the new TALK3D Hero 3D cartoon chassis'
      : `Custom rigged TALK3D ${isAnimal ? spec.species : spec.gender} with 14 lip-sync morphs & 5-finger hands`,
    description: spec.referenceNotes || `Generated procedural 3D character (${spec.name}) with real skeleton, PBR materials, lip-sync morph targets, and GLB export.`,
    featured: false,
    planTier: 'free',
    accentColor: spec.outfitColor || '#2563EB',
    stageBackdrop: isAnimal
      ? 'linear-gradient(155deg, #0F172A 0%, #334155 52%, #0EA5E9 100%)'
      : spec.gender === 'female'
        ? 'linear-gradient(155deg, #3B0764 0%, #9D174D 54%, #F43F5E 100%)'
        : 'linear-gradient(155deg, #0B1226 0%, #1D4ED8 54%, #7C3AED 100%)',
    skinColor: isAnimal ? spec.furColor : spec.skinTone,
    outfitColor: spec.outfitColor,
    outfitAccent: spec.outfitAccent,
    hairColor: isAnimal ? spec.furSecondaryColor : spec.hairColor,
    eyeColor: spec.eyeColor,
    cheekColor: '#FB7185',
    source: 'custom',
    searchKeywords: [
      spec.name.toLowerCase(),
      spec.kind,
      spec.species,
      spec.outfitStyle,
      spec.bottomStyle ?? 'auto',
      spec.glassesStyle ?? 'none',
      isHero ? 'hero' : 'classic',
      'custom',
      'generated',
      '3d',
    ],
    generatedSpec: spec,
  };
}
