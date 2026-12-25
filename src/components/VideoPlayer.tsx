import { useEffect, useState } from 'react'

import { useT } from '../i18n/useT'
import { cssVars } from '../ui/cssVars'
import { markdownNote } from '../ui/markdownParts'
import { useGridRest } from './useGridRest'
import styles from './VideoPlayer.module.css'

interface VideoPlayerProps {
  name: string
  /** `text` is a video among text, `file` one shown on its own. */
  size: 'text' | 'file'
  src: string
  /** The width an HTML `<video>` asks for, in pixels or percent. */
  width?: number | string
}

/** A video with the browser's own controls. Its place has the same height before and after the video is read. */
export function VideoPlayer(props: VideoPlayerProps) {
  const t = useT()
  const [broken, setBroken] = useState<string | null>(null)
  if (broken === props.src) return <span className={markdownNote} role="status">{t('common.video.unavailable', { name: props.name })}</span>
  return <Player {...props} onBroken={() => setBroken(props.src)} />
}

function Player({ name, onBroken, size, src, width }: VideoPlayerProps & { onBroken: () => void }) {
  const [ref, rest] = useGridRest<HTMLVideoElement>()
  // A screen that is left stays mounted but hidden, and its effects end: the video does not play on unseen.
  useEffect(() => {
    const video = ref.current
    return () => { if (video && !video.paused) video.pause() }
  }, [ref])
  // React drops the events of an element it has not placed yet, and a video can fail before that.
  useEffect(() => { if (ref.current?.error) onBroken() }, [onBroken, ref])
  const written = /^\d+%?$/u.exec(String(width ?? ''))?.[0]
  const ownWidth = written && (written.endsWith('%') ? written : `${written}px`)
  return <video
    aria-label={name}
    className={styles[size]}
    // The app's own button downloads the file: the player holds only parts of it.
    controls controlsList="nodownload noremoteplayback" disablePictureInPicture
    onError={onBroken}
    preload="metadata"
    ref={ref}
    src={src}
    style={cssVars({ '--grid-rest': `${rest}px`, ...(ownWidth ? { '--video-width': ownWidth } : {}) })}
  />
}
