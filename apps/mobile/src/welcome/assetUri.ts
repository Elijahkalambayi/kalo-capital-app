import { Asset } from 'expo-asset'
import { Image } from 'react-native'

type AssetLike = { uri?: string; default?: string }

/** Resolve a Metro asset module (or a raw URL) to a URI the player can load. */
export function assetUri(mod: number | string | AssetLike): string {
  if (typeof mod === 'string') return mod
  if (mod && typeof mod === 'object') {
    if (typeof mod.uri === 'string') return mod.uri
    if (typeof mod.default === 'string') return mod.default
  }
  if (typeof mod === 'number') {
    try {
      const uri = Asset.fromModule(mod).uri
      if (uri) return uri
    } catch {
      /* fall through */
    }
    const resolved = typeof Image.resolveAssetSource === 'function' ? Image.resolveAssetSource(mod) : null
    return resolved?.uri ?? ''
  }
  return ''
}
