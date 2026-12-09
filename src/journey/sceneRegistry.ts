import { slugifyTitle } from '../lib/formatters';
import type { Drama } from '../lib/types';
import type {
  BridgeKind,
  CharacterCutout,
  ParticleKind,
  ResolvedScene,
  SceneFrameConfig,
  SceneJsonRaw,
} from './types';

const rawSceneModules = import.meta.glob<SceneJsonRaw>('/scenes/**/scene.json', {
  eager: true,
  import: 'default',
});

const rawAssetModules = import.meta.glob<string>(
  '/scenes/**/*.{png,jpg,jpeg,webp,avif,svg,mp3,ogg,wav}',
  {
    eager: true,
    import: 'default',
  }
);

const rawTextModules = import.meta.glob<string>('/scenes/**/*.{lrc,txt}', {
  eager: true,
  query: '?raw',
  import: 'default',
});

function resolveFolderAsset(folder: string, ref: string | undefined): string | undefined {
  if (!ref) return undefined;
  if (/^https?:\/\//i.test(ref) || ref.startsWith('/')) {
    return ref;
  }
  const cleanRef = ref.replace(/^\.\//, '');
  const fullKey = `/scenes/${folder}/${cleanRef}`;
  return rawAssetModules[fullKey] ?? rawAssetModules[`${fullKey}.webp`] ?? undefined;
}

function resolveFolderText(folder: string, ref: string | undefined): string | null {
  if (!ref) return null;
  const cleanRef = ref.replace(/^\.\//, '');
  const fullKey = `/scenes/${folder}/${cleanRef}`;
  return rawTextModules[fullKey] ?? null;
}

const CUSTOM_SCENES_BY_KEY = new Map<string, { folder: string; raw: SceneJsonRaw }>();
for (const [pathKey, raw] of Object.entries(rawSceneModules)) {
  const parts = pathKey.split('/');
  if (parts.length >= 4 && parts[1] === 'scenes') {
    CUSTOM_SCENES_BY_KEY.set(parts[2], { folder: parts[2], raw });
  }
}

interface DefaultMoodProfile {
  particles: ParticleKind;
  bridge: BridgeKind;
  palette: [string, string, string];
  overlayColor: string;
  overlayOpacity: number;
  chord: number[];
  moodWords: string[];
}

function pickDefaultMood(drama: Drama): DefaultMoodProfile {
  const genres = drama.genres.map((g) => g.toLowerCase());
  const tags = drama.tags.map((t) => t.toLowerCase());
  const all = new Set([...genres, ...tags]);

  if (all.has('wuxia') || all.has('historical') || all.has('fantasy') || all.has('costume')) {
    return {
      particles: 'embers',
      bridge: 'black',
      palette: ['#15252e', '#263a47', '#f0945a'],
      overlayColor: '#1b2b38',
      overlayOpacity: 0.3,
      chord: [196.0, 220.0, 293.66, 392.0],
      moodWords: ['historic', 'sweeping', 'emberlit'],
    };
  }

  if (all.has('gloomy') || all.has('melodrama') || all.has('sad') || all.has('tragedy')) {
    return {
      particles: 'rain',
      bridge: 'mist',
      palette: ['#132732', '#264454', '#7dd3fc'],
      overlayColor: '#132b38',
      overlayOpacity: 0.34,
      chord: [174.61, 207.65, 261.63, 311.13],
      moodWords: ['rainy', 'yearning', 'mist'],
    };
  }

  if (all.has('sports') || all.has('e-sports') || all.has('gaming') || all.has('business')) {
    return {
      particles: 'fireflies',
      bridge: 'gold',
      palette: ['#132d35', '#214d52', '#f0bc6e'],
      overlayColor: '#1a3c42',
      overlayOpacity: 0.28,
      chord: [220.0, 277.18, 329.63, 440.0],
      moodWords: ['driven', 'electric', 'bright'],
    };
  }

  if (all.has('youth') || all.has('high school') || all.has('coming of age') || all.has('comedy')) {
    return {
      particles: 'petals',
      bridge: 'gold',
      palette: ['#1a3c3c', '#2b554e', '#f7b2c4'],
      overlayColor: '#1e423d',
      overlayOpacity: 0.24,
      chord: [261.63, 329.63, 392.0, 493.88],
      moodWords: ['warm', 'youthful', 'tender'],
    };
  }

  return {
    particles: 'fireflies',
    bridge: 'mist',
    palette: ['#133336', '#214c48', '#f0bc6e'],
    overlayColor: '#16383b',
    overlayOpacity: 0.28,
    chord: [220.0, 261.63, 329.63, 392.0],
    moodWords: ['cinematic', 'intimate', 'jade'],
  };
}

export function resolveSceneForDrama(drama: Drama): ResolvedScene {
  const customEntry =
    CUSTOM_SCENES_BY_KEY.get(drama.id) ?? CUSTOM_SCENES_BY_KEY.get(slugifyTitle(drama.title));

  if (customEntry) {
    const { folder, raw } = customEntry;
    const s = raw.scene;
    const frames: SceneFrameConfig[] = (s.frames && s.frames.length > 0 ? s.frames : []).map(
      (frame) => ({
        ...frame,
        backdrop:
          resolveFolderAsset(folder, frame.backdrop) ||
          drama.cover_path ||
          drama.cover_thumb_path ||
          undefined,
        characters: (frame.characters || [])
          .map((c: CharacterCutout) => ({
            ...c,
            imageSrc: resolveFolderAsset(folder, c.imageSrc) || '',
          }))
          .filter((c) => Boolean(c.imageSrc)),
      })
    );

    const resolvedAudioSrc = resolveFolderAsset(folder, s.music?.audioSrc);

    return {
      id: drama.id,
      isCustom: true,
      mood: s.mood && s.mood.length > 0 ? s.mood : ['custom'],
      palette: [s.palette[0] || '#133133', s.palette[1] || '#1e473c', s.palette[2] || '#f0bc6e'],
      particles: s.particles || 'none',
      particleIntensity: s.particleIntensity ?? 0.85,
      overlay: {
        color: s.overlay?.color || '#133133',
        opacity: s.overlay?.opacity ?? 0.25,
        blendMode: s.overlay?.blendMode || 'soft-light',
      },
      music: {
        ...s.music,
        audioSrc:
          resolvedAudioSrc ??
          (s.music?.audioSrc && /^https?:\/\//i.test(s.music.audioSrc)
            ? s.music.audioSrc
            : undefined),
      },
      lyricsRaw: resolveFolderText(folder, s.lyrics),
      entrance: {
        effect: s.entrance?.effect || 'fade',
        bridge: s.entrance?.bridge || 'mist',
      },
      exit: {
        effect: s.exit?.effect || 'fade',
        bridge: s.exit?.bridge || 'mist',
      },
      frames:
        frames.length > 0
          ? frames
          : [
              {
                backdrop: drama.cover_path || drama.cover_thumb_path || undefined,
                characters: [],
                dataShown: ['rank', 'title', 'genres', 'tags', 'cast', 'note'],
              },
            ],
    };
  }

  // Default world scene using the drama's cover still + spatial anchors
  const profile = pickDefaultMood(drama);
  const backdrop = drama.cover_path || drama.cover_thumb_path || undefined;

  return {
    id: drama.id,
    isCustom: false,
    mood: profile.moodWords,
    palette: profile.palette,
    particles: profile.particles,
    particleIntensity: 0.65,
    overlay: {
      color: profile.overlayColor,
      opacity: profile.overlayOpacity,
      blendMode: 'multiply',
    },
    music: {
      title: `${drama.title} Score`,
      artist: 'Ambient Atmosphere',
      ambientChord: profile.chord,
    },
    lyricsRaw: null,
    entrance: {
      effect: profile.bridge === 'gold' ? 'golden-bloom' : profile.bridge === 'mist' ? 'mist-part' : 'fade',
      bridge: profile.bridge,
    },
    exit: {
      effect: profile.bridge === 'gold' ? 'golden-bloom' : profile.bridge === 'mist' ? 'mist-part' : 'fade',
      bridge: profile.bridge,
    },
    frames: [
      {
        backdrop,
        midgroundTint: `radial-gradient(circle at 50% 45%, ${profile.palette[2]}22, transparent 64%)`,
        vanishingPoint: { x: 50, y: 48 },
        characters: [],
        anchors: {
          title: { x: 26, y: 26, z: 0.55, rotateY: 8, surface: 'mist' },
          genres: { x: 24, y: 58, z: 0.85, rotateY: 10, surface: 'glass' },
          tags: { x: 75, y: 60, z: 0.78, rotateY: -10, surface: 'paper' },
          note: { x: 50, y: 74, z: 0.95, rotateX: 4, surface: 'mist' },
          cast: { x: 74, y: 34, z: 0.68, rotateY: -8, surface: 'mist' },
        },
        dataShown: ['rank', 'title', 'genres', 'tags', 'cast', 'note'],
      },
    ],
  };
}
