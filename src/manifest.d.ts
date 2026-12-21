declare module '@manifest' {
  import type { RoomKey, Slot } from './room';
  export type TextureInfo = {
    slug: string;
    name: string;
    category: 'wood' | 'stone' | 'fabric' | 'wall' | 'ground';
    poliigonUrl: string;
    sizeCm: [number, number];
    mood: { l: number; w: number; s: number }; // lightness, warmth and softness, 0 to 1 (PRD 17.6)
  };
  const manifest: {
    set: 'free' | 'premium' | 'fixture';
    defaults: Partial<Record<RoomKey, Partial<Record<Slot, string>>>>;
    textures: TextureInfo[];
    // Cozy, Bright and Moody per room (PRD 17.5, 17.10). Checked by the set check in scripts/build-textures.mjs.
    recipes?: Partial<Record<RoomKey, Record<'cozy' | 'bright' | 'moody', { time: number; textures: Partial<Record<Slot, string>> }>>>;
  };
  export default manifest;
}
