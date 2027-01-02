/**
 * Welcome background playlist.
 *
 * Aerial drone shots over ten cities, opening on Manchester.
 *
 * To swap the clips: drop the new `.mp4` and matching `poster-*.jpg`
 * files into `assets/welcome/`, then edit this list only (and the required
 * file list in `scripts/postexport.mjs`). Keep a poster for every clip.
 * Order here is the playback order.
 *
 * Encode new clips with scripts/encode-welcome-clip.sh (540x960, ~1.3 Mbps, 1s keyframes,
 * faststart). Any number of clips works; each plays once per scene (see useClipCycle).
 */
import manchesterVideo from '../../assets/welcome/manchester.mp4'
import denverVideo from '../../assets/welcome/denver.mp4'
import durbanVideo from '../../assets/welcome/durban.mp4'
import kinshasaVideo from '../../assets/welcome/kinshasa.mp4'
import saopauloVideo from '../../assets/welcome/saopaulo.mp4'
import londonVideo from '../../assets/welcome/london.mp4'
import mumbaiVideo from '../../assets/welcome/mumbai.mp4'
import dubaiVideo from '../../assets/welcome/dubai.mp4'
import tokyoVideo from '../../assets/welcome/tokyo.mp4'
import newyorkVideo from '../../assets/welcome/newyork.mp4'
import manchesterPoster from '../../assets/welcome/poster-manchester.jpg'
import denverPoster from '../../assets/welcome/poster-denver.jpg'
import durbanPoster from '../../assets/welcome/poster-durban.jpg'
import kinshasaPoster from '../../assets/welcome/poster-kinshasa.jpg'
import saopauloPoster from '../../assets/welcome/poster-saopaulo.jpg'
import londonPoster from '../../assets/welcome/poster-london.jpg'
import mumbaiPoster from '../../assets/welcome/poster-mumbai.jpg'
import dubaiPoster from '../../assets/welcome/poster-dubai.jpg'
import tokyoPoster from '../../assets/welcome/poster-tokyo.jpg'
import newyorkPoster from '../../assets/welcome/poster-newyork.jpg'

export type WelcomeClip = {
  id: string
  video: number
  poster: number
}

/** Crossfade duration between clips. */
export const WELCOME_CROSSFADE_MS = 1000

/**
 * Longest hold before the next crossfade. Each scene's hold is fitted to its clip's real
 * length (so short clips never visibly loop) and capped here for long clips. Also used for
 * the poster-only fallback.
 */
export const WELCOME_HOLD_MS = 5000

/** The next clip starts playing (still hidden) this long before its crossfade. */
export const WELCOME_PREROLL_MS = 300

export const WELCOME_CLIPS: WelcomeClip[] = [
  { id: 'manchester', video: manchesterVideo, poster: manchesterPoster },
  { id: 'denver', video: denverVideo, poster: denverPoster },
  { id: 'durban', video: durbanVideo, poster: durbanPoster },
  { id: 'kinshasa', video: kinshasaVideo, poster: kinshasaPoster },
  { id: 'saopaulo', video: saopauloVideo, poster: saopauloPoster },
  { id: 'london', video: londonVideo, poster: londonPoster },
  { id: 'mumbai', video: mumbaiVideo, poster: mumbaiPoster },
  { id: 'dubai', video: dubaiVideo, poster: dubaiPoster },
  { id: 'tokyo', video: tokyoVideo, poster: tokyoPoster },
  { id: 'newyork', video: newyorkVideo, poster: newyorkPoster },
]
