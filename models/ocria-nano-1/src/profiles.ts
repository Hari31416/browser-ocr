export type Profile = 'fast' | 'multilingual' | 'full'

/** What each variant downloads (`scripts`, `layout` are `OcriaNano.fromUrl` options) and how big it is. */
export const PROFILES: Record<
  Profile,
  { scripts: ('latin' | 'cjk' | 'rtl' | 'world')[]; layout: boolean; bytes: number }
> = {
  fast: { scripts: ['latin'], layout: false, bytes: 1.5e6 },
  multilingual: { scripts: ['latin', 'cjk', 'rtl', 'world'], layout: false, bytes: 13e6 },
  full: { scripts: ['latin', 'cjk', 'rtl', 'world'], layout: true, bytes: 30e6 },
}

export const isProfile = (id: string): id is Profile => id in PROFILES
