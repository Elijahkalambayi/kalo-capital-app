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
import taxiVideo from '../../assets/welcome/taxi.mp4'
import cafeVideo from '../../assets/welcome/cafe.mp4'
import riderVideo from '../../assets/welcome/rider.mp4'
import nurseVideo from '../../assets/welcome/nurse.mp4'
import warehouseVideo from '../../assets/welcome/warehouse.mp4'
import busstopVideo from '../../assets/welcome/busstop.mp4'
import taxiPoster from '../../assets/welcome/poster-taxi.jpg'
import cafePoster from '../../assets/welcome/poster-cafe.jpg'
import riderPoster from '../../assets/welcome/poster-rider.jpg'
import nursePoster from '../../assets/welcome/poster-nurse.jpg'
import warehousePoster from '../../assets/welcome/poster-warehouse.jpg'
import busstopPoster from '../../assets/welcome/poster-busstop.jpg'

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
  { id: 'rider', video: riderVideo, poster: riderPoster },
  { id: 'nurse', video: nurseVideo, poster: nursePoster },
  { id: 'warehouse', video: warehouseVideo, poster: warehousePoster },
  { id: 'busstop', video: busstopVideo, poster: busstopPoster },
]
