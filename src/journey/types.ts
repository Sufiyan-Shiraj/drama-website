export type BridgeKind = 'white' | 'black' | 'mist' | 'gold';

export type ParticleKind = 'snow' | 'petals' | 'rain' | 'embers' | 'fireflies' | 'none';

export type TransitionEffect =
  | 'fade'
  | 'blizzard-whiteout'
  | 'snow-burial'
  | 'mist-part'
  | 'golden-bloom'
  | 'curtain-rise';

export type JourneyOrder = 'ranking-asc' | 'ranking-desc' | 'watch-asc' | 'watch-desc';

export type FrameDataField = 'rank' | 'title' | 'note' | 'genres' | 'tags' | 'cast';

export interface SpatialAnchor {
  x: number; // % viewport left (0..100)
  y: number; // % viewport top (0..100)
  z: number; // parallax depth factor (-1 far .. +2 foreground)
  rotateY?: number; // subtle 3D Y tilt in deg (aimed toward vanishing center)
  rotateX?: number; // subtle 3D X tilt in deg
  surface?: 'wood' | 'glass' | 'mist' | 'stone' | 'paper';
}

export interface CharacterCutout {
  id: string;
  label?: string;
  imageSrc: string; // Real PNG transparent cutout extracted from drama stills
  startX: number;
  endX: number;
  y?: number;
  z?: number; // Depth multiplier
  scale?: number;
}

export interface SceneFrameConfig {
  caption?: string;
  backdrop?: string;
  midgroundTint?: string;
  vanishingPoint?: { x: number; y: number }; // % focal vanishing point for depth perspective
  characters: CharacterCutout[];
  anchors?: {
    title?: SpatialAnchor;
    genres?: SpatialAnchor;
    tags?: SpatialAnchor;
    note?: SpatialAnchor;
    cast?: SpatialAnchor;
  };
  dataShown: FrameDataField[];
}

export interface SceneMusicConfig {
  title?: string;
  artist?: string;
  youtubeId?: string;
  audioSrc?: string;
  ambientChord?: number[];
}

export interface SceneJsonRaw {
  scene: {
    mood?: string[];
    palette: string[];
    particles: ParticleKind;
    particleIntensity?: number;
    overlay?: {
      color: string;
      opacity: number;
      blendMode?: 'multiply' | 'soft-light' | 'screen' | 'overlay';
    };
    music?: SceneMusicConfig;
    lyrics?: string;
    entrance?: { effect?: TransitionEffect; bridge?: BridgeKind };
    exit?: { effect?: TransitionEffect; bridge?: BridgeKind };
    frames?: SceneFrameConfig[];
  };
}

export interface ResolvedScene {
  id: string;
  isCustom: boolean;
  mood: string[];
  palette: [string, string, string];
  particles: ParticleKind;
  particleIntensity: number;
  overlay: {
    color: string;
    opacity: number;
    blendMode: 'multiply' | 'soft-light' | 'screen' | 'overlay';
  };
  music: SceneMusicConfig;
  lyricsRaw: string | null;
  entrance: { effect: TransitionEffect; bridge: BridgeKind };
  exit: { effect: TransitionEffect; bridge: BridgeKind };
  frames: SceneFrameConfig[];
}

export interface LrcLine {
  timeSec: number;
  zh: string;
  en: string;
}
