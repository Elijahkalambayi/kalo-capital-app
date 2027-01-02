import { Image } from 'react-native'

/** Resolve a Metro asset module (or a raw URL) to a URI the player can load. */
export function assetUri(mod: number | string): string {
  if (typeof mod === 'string') return mod
  const resolved = Image.resolveAssetSource(mod)
  return resolved?.uri ?? ''
}
