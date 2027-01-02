/**
 * Welcome background playlist.
 *
 * To swap the lifestyle clips: drop the new `.mp4` and matching `poster-*.jpg`
 * files into `assets/welcome/`, then edit this list only. Keep a poster for
 * every clip. Order here is the playback order.
 *
 * Each clip holds for `holdMs` (about 4–6 seconds), then crossfades to the next
 * over `crossfadeMs`. Short cinemagraphs loop during their hold.
 */
import cafeVideo from '../../assets/welcome/cafe.mp4'
import nurseVideo from '../../assets/welcome/nurse.mp4'
import taxiVideo from '../../assets/welcome/taxi.mp4'
import cafePoster from '../../assets/welcome/poster-cafe.jpg'
import nursePoster from '../../assets/welcome/poster-nurse.jpg'
import taxiPoster from '../../assets/welcome/poster-taxi.jpg'

export type WelcomeClip = {
  id: string
  video: number
  poster: number
}

/** Crossfade duration between clips. */
export const WELCOME_CROSSFADE_MS = 1000

/** How long each clip (or poster fallback) stays before the next crossfade. */
export const WELCOME_HOLD_MS = 5000

export const WELCOME_CLIPS: WelcomeClip[] = [
  { id: 'taxi', video: taxiVideo, poster: taxiPoster },
  { id: 'cafe', video: cafeVideo, poster: cafePoster },
  { id: 'nurse', video: nurseVideo, poster: nursePoster },
]
