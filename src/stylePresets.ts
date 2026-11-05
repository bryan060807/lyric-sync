import {
  AspectRatio,
  LyricAppearance,
  LyricFontFamily,
  ProjectSettings,
  Resolution,
  TextAnimation,
  TextStylePreset,
  TextTransform,
  TextWeight,
} from './types';

export const STYLE_PRESET_LABELS: Record<TextStylePreset, string> = {
  clean: 'Clean',
  neon: 'Neon Glow',
  cinematic: 'Bold Cinematic',
  karaoke: 'Punchy Karaoke',
  dreamy: 'Dreamy Soft',
  trap: 'Trap/Subtitles',
};

type StylePresetValues = Omit<ProjectSettings, 'resolution' | 'aspectRatio' | 'textStylePreset'>;

export const STYLE_PRESETS: Record<TextStylePreset, StylePresetValues> = {
  clean: {
    fontFamily: 'Montserrat',
    fontColor: '#ffffff',
    fontSize: 72,
    textAnimation: 'fade-up',
    textTransform: 'uppercase',
    textWeight: 'bold',
    outlineColor: '#000000',
    outlineWidth: 1,
    shadowColor: '#000000',
    shadowBlur: 12,
    shadowOffsetY: 6,
    glowColor: '#ffffff',
    glowIntensity: 0,
    backgroundEnabled: false,
    backgroundColor: '#000000',
    backgroundOpacity: 0.3,
    backgroundRadius: 18,
    letterSpacing: -1,
    lineHeight: 0.95,
    verticalPosition: 78,
  },
  neon: {
    fontFamily: 'Montserrat',
    fontColor: '#f8fbff',
    fontSize: 76,
    textAnimation: 'glow-pulse',
    textTransform: 'uppercase',
    textWeight: 'extrabold',
    outlineColor: '#17102a',
    outlineWidth: 2,
    shadowColor: '#000000',
    shadowBlur: 18,
    shadowOffsetY: 8,
    glowColor: '#8b5cf6',
    glowIntensity: 0.9,
    backgroundEnabled: false,
    backgroundColor: '#12071f',
    backgroundOpacity: 0.25,
    backgroundRadius: 22,
    letterSpacing: 1,
    lineHeight: 0.92,
    verticalPosition: 76,
  },
  cinematic: {
    fontFamily: 'Georgia',
    fontColor: '#f5ead5',
    fontSize: 70,
    textAnimation: 'slide-up',
    textTransform: 'none',
    textWeight: 'bold',
    outlineColor: '#050505',
    outlineWidth: 2,
    shadowColor: '#000000',
    shadowBlur: 20,
    shadowOffsetY: 10,
    glowColor: '#f59e0b',
    glowIntensity: 0.2,
    backgroundEnabled: true,
    backgroundColor: '#050505',
    backgroundOpacity: 0.42,
    backgroundRadius: 18,
    letterSpacing: 0,
    lineHeight: 1.02,
    verticalPosition: 74,
  },
  karaoke: {
    fontFamily: 'Impact',
    fontColor: '#fff200',
    fontSize: 82,
    textAnimation: 'scale-punch',
    textTransform: 'uppercase',
    textWeight: 'extrabold',
    outlineColor: '#000000',
    outlineWidth: 4,
    shadowColor: '#000000',
    shadowBlur: 8,
    shadowOffsetY: 6,
    glowColor: '#ff7a00',
    glowIntensity: 0.3,
    backgroundEnabled: false,
    backgroundColor: '#000000',
    backgroundOpacity: 0.25,
    backgroundRadius: 20,
    letterSpacing: 0,
    lineHeight: 0.9,
    verticalPosition: 78,
  },
  dreamy: {
    fontFamily: 'Trebuchet MS',
    fontColor: '#f7eaff',
    fontSize: 68,
    textAnimation: 'pop',
    textTransform: 'none',
    textWeight: 'bold',
    outlineColor: '#2b1640',
    outlineWidth: 1,
    shadowColor: '#10051f',
    shadowBlur: 22,
    shadowOffsetY: 8,
    glowColor: '#f0abfc',
    glowIntensity: 0.55,
    backgroundEnabled: true,
    backgroundColor: '#150820',
    backgroundOpacity: 0.28,
    backgroundRadius: 999,
    letterSpacing: 0,
    lineHeight: 1.04,
    verticalPosition: 76,
  },
  trap: {
    fontFamily: 'Arial',
    fontColor: '#ffffff',
    fontSize: 58,
    textAnimation: 'pop',
    textTransform: 'uppercase',
    textWeight: 'extrabold',
    outlineColor: '#000000',
    outlineWidth: 2,
    shadowColor: '#000000',
    shadowBlur: 10,
    shadowOffsetY: 5,
    glowColor: '#22d3ee',
    glowIntensity: 0.25,
    backgroundEnabled: true,
    backgroundColor: '#000000',
    backgroundOpacity: 0.62,
    backgroundRadius: 10,
    letterSpacing: 2,
    lineHeight: 0.95,
    verticalPosition: 82,
  },
};

export const DEFAULT_SETTINGS: ProjectSettings = {
  resolution: '4K',
  aspectRatio: '16:9',
  textStylePreset: 'clean',
  ...STYLE_PRESETS.clean,
};

const RESOLUTIONS: Resolution[] = ['1080p', '4K'];
const ASPECT_RATIOS: AspectRatio[] = ['16:9', '9:16', '1:1'];
export const FONT_FAMILIES: LyricFontFamily[] = ['Montserrat', 'Arial', 'Impact', 'Georgia', 'Trebuchet MS', 'Courier New'];
const STYLE_PRESET_KEYS = Object.keys(STYLE_PRESETS) as TextStylePreset[];
export const TEXT_ANIMATIONS: TextAnimation[] = ['fade-up', 'slide-up', 'pop', 'scale-punch', 'glow-pulse'];
const TEXT_TRANSFORMS: TextTransform[] = ['none', 'uppercase'];
export const TEXT_WEIGHTS: TextWeight[] = ['normal', 'bold', 'extrabold'];

function choice<T extends string>(value: unknown, values: T[], fallback: T): T {
  return values.includes(value as T) ? value as T : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
}

function color(value: unknown, fallback: string) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function normalizeProjectSettings(
  settings: Partial<ProjectSettings> | null | undefined,
): ProjectSettings {
  const preset = choice(settings?.textStylePreset, STYLE_PRESET_KEYS, DEFAULT_SETTINGS.textStylePreset);
  const defaults = {
    ...DEFAULT_SETTINGS,
    ...STYLE_PRESETS[preset],
    textStylePreset: preset,
  };

  return {
    resolution: choice(settings?.resolution, RESOLUTIONS, defaults.resolution),
    aspectRatio: choice(settings?.aspectRatio, ASPECT_RATIOS, defaults.aspectRatio),
    fontColor: color(settings?.fontColor, defaults.fontColor),
    fontFamily: choice(settings?.fontFamily, FONT_FAMILIES, defaults.fontFamily),
    fontSize: clamp(settings?.fontSize, 24, 120, defaults.fontSize),
    textStylePreset: preset,
    textAnimation: choice(settings?.textAnimation, TEXT_ANIMATIONS, defaults.textAnimation),
    textTransform: choice(settings?.textTransform, TEXT_TRANSFORMS, defaults.textTransform),
    textWeight: choice(settings?.textWeight, TEXT_WEIGHTS, defaults.textWeight),
    outlineColor: color(settings?.outlineColor, defaults.outlineColor),
    outlineWidth: clamp(settings?.outlineWidth, 0, 8, defaults.outlineWidth),
    shadowColor: color(settings?.shadowColor, defaults.shadowColor),
    shadowBlur: clamp(settings?.shadowBlur, 0, 40, defaults.shadowBlur),
    shadowOffsetY: clamp(settings?.shadowOffsetY, -20, 40, defaults.shadowOffsetY),
    glowColor: color(settings?.glowColor, defaults.glowColor),
    glowIntensity: clamp(settings?.glowIntensity, 0, 1.5, defaults.glowIntensity),
    backgroundEnabled: typeof settings?.backgroundEnabled === 'boolean'
      ? settings.backgroundEnabled
      : defaults.backgroundEnabled,
    backgroundColor: color(settings?.backgroundColor, defaults.backgroundColor),
    backgroundOpacity: clamp(settings?.backgroundOpacity, 0, 1, defaults.backgroundOpacity),
    backgroundRadius: clamp(settings?.backgroundRadius, 0, 999, defaults.backgroundRadius),
    letterSpacing: clamp(settings?.letterSpacing, -4, 12, defaults.letterSpacing),
    lineHeight: clamp(settings?.lineHeight, 0.75, 1.5, defaults.lineHeight),
    verticalPosition: clamp(settings?.verticalPosition, 0, 100, defaults.verticalPosition),
  };
}

export function applyStylePreset(settings: ProjectSettings, preset: TextStylePreset): ProjectSettings {
  return {
    ...settings,
    ...STYLE_PRESETS[preset],
    textStylePreset: preset,
  };
}

export function resolveLyricAppearance(project: ProjectSettings, appearance?: LyricAppearance) {
  const preset = choice(appearance?.textStylePreset, STYLE_PRESET_KEYS, project.textStylePreset);
  const base = appearance?.textStylePreset === preset
    ? applyStylePreset(project, preset)
    : project;
  const settings = normalizeProjectSettings({
    ...base,
    fontFamily: choice(appearance?.fontFamily, FONT_FAMILIES, base.fontFamily),
    fontSize: clamp(appearance?.fontSize, 24, 120, base.fontSize),
    fontColor: color(appearance?.fontColor, base.fontColor),
    textWeight: choice(appearance?.textWeight, TEXT_WEIGHTS, base.textWeight),
    textAnimation: choice(appearance?.textAnimation, TEXT_ANIMATIONS, base.textAnimation),
  });
  return {
    settings,
    x: clamp(appearance?.x, 0, 100, 50),
    y: clamp(appearance?.y, 0, 100, settings.verticalPosition),
    rotation: appearance?.orientation === 'vertical-down' ? 90
      : appearance?.orientation === 'vertical-up' ? -90 : 0,
  };
}
