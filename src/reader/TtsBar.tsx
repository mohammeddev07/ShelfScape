import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  XIcon,
} from '@phosphor-icons/react'
import { getVoices, isTtsSupported, pickDefaultVoice, splitSentences, TTS_SPEEDS } from './tts'
import f from './features.module.css'

export interface TtsBarProps {
  getText: () => string
  onNextPage: () => Promise<void> | void
  onClose: () => void
  pageKey: string
}

export default function TtsBar({ getText, onNextPage, onClose, pageKey }: TtsBarProps) {
  const supported = isTtsSupported()
  const [sentences, setSentences] = useState<string[]>(() => splitSentences(getText()))
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speedIdx, setSpeedIdx] = useState(1) // 1.0x default
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getVoices())
  const [voiceUri, setVoiceUri] = useState<string>('')
  const [ttsError, setTtsError] = useState('')

  const runTokenRef = useRef(0)
  const speakTimerRef = useRef(0)
  const keepAliveRef = useRef(0)
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null)
  const autoAdvanceRef = useRef(false)
  const sentencesRef = useRef(sentences)
  const indexRef = useRef(index)
  const speedRef = useRef<number>(TTS_SPEEDS[speedIdx])
  const voicesRef = useRef(voices)
  const voiceUriRef = useRef(voiceUri)
  const onNextPageRef = useRef(onNextPage)
  const getTextRef = useRef(getText)

  useEffect(() => {
    sentencesRef.current = sentences
    indexRef.current = index
    speedRef.current = TTS_SPEEDS[speedIdx]
    voicesRef.current = voices
    voiceUriRef.current = voiceUri
    onNextPageRef.current = onNextPage
    getTextRef.current = getText
  }, [sentences, index, speedIdx, voices, voiceUri, onNextPage, getText])

  const stopTimers = useCallback(() => {
    window.clearTimeout(speakTimerRef.current)
    window.clearInterval(keepAliveRef.current)
    keepAliveRef.current = 0
  }, [])

  const cancelSpeech = useCallback(() => {
    runTokenRef.current += 1
    stopTimers()
    utterRef.current = null
    if (isTtsSupported()) {
      try {
        const synth = window.speechSynthesis
        if (synth.speaking || synth.pending || synth.paused) {
          synth.cancel()
        }
      } catch {
        // Ignore browser cancel quirks
      }
    }
  }, [stopTimers])

  const speakAt = useCallback(
    (startIndex: number, listOverride?: string[], fromUserGesture = false) => {
      function speakSentence(targetIndex: number, list: string[], immediate: boolean) {
        if (!isTtsSupported()) return
        if (list.length === 0 || targetIndex < 0 || targetIndex >= list.length) {
          setPlaying(false)
          return
        }

        const synth = window.speechSynthesis
        const wasBusy = synth.speaking || synth.pending || synth.paused
        cancelSpeech()
        const token = runTokenRef.current
        setTtsError('')
        setIndex(targetIndex)
        setPlaying(true)

        const dispatch = () => {
          if (runTokenRef.current !== token) return

          const utter = new SpeechSynthesisUtterance(list[targetIndex])
          utter.rate = speedRef.current
          const allVoices = voicesRef.current.length ? voicesRef.current : getVoices()
          const chosen = voiceUriRef.current
            ? allVoices.find((v) => v.voiceURI === voiceUriRef.current)
            : pickDefaultVoice(allVoices)
          if (chosen) {
            utter.voice = chosen
            utter.lang = chosen.lang
          } else {
            utter.lang = document.documentElement.lang || navigator.language || 'en-US'
          }

          // Hold a strong ref so Chrome/Safari GC never collects the active utterance mid-sentence.
          utterRef.current = utter

          utter.onend = () => {
            if (runTokenRef.current !== token) return
            utterRef.current = null
            const nextIdx = targetIndex + 1
            if (nextIdx < list.length) {
              speakSentence(nextIdx, list, true)
            } else {
              // Reached end of page — advance and auto-resume when pageKey updates
              autoAdvanceRef.current = true
              Promise.resolve(onNextPageRef.current()).catch(() => {
                autoAdvanceRef.current = false
                setPlaying(false)
              })
            }
          }

          utter.onerror = (ev) => {
            if (runTokenRef.current !== token) return
            utterRef.current = null
            if (ev.error === 'canceled' || ev.error === 'interrupted') return
            // If a specific voice failed, retry once cleanly with system default lang only
            if (utter.voice) {
              const fallback = new SpeechSynthesisUtterance(list[targetIndex])
              fallback.rate = speedRef.current
              fallback.lang = document.documentElement.lang || navigator.language || 'en-US'
              utterRef.current = fallback
              fallback.onend = utter.onend
              fallback.onerror = () => {
                if (runTokenRef.current !== token) return
                setPlaying(false)
                setTtsError('Voice unavailable on this device')
              }
              try {
                synth.speak(fallback)
                return
              } catch {
                // Fall through to error state
              }
            }
            setPlaying(false)
            setTtsError('Unable to play audio')
          }

          try {
            if (synth.paused) synth.resume()
            synth.speak(utter)
          } catch {
            setPlaying(false)
            setTtsError('Unable to play audio')
          }
        }

        // On Chrome/Safari, calling speak() in the exact same tick after cancel() can silently drop audio.
        // When idle (or inside a fresh user tap on iOS), dispatch synchronously so mobile Safari unlocks audio.
        if (wasBusy && !immediate) {
          speakTimerRef.current = window.setTimeout(dispatch, 60)
        } else {
          dispatch()
        }
      }

      const idle = isTtsSupported() && !window.speechSynthesis.speaking && !window.speechSynthesis.pending
      speakSentence(startIndex, listOverride ?? sentencesRef.current, fromUserGesture && idle)
    },
    [cancelSpeech],
  )

  // Keep voices synchronized when browser loads them asynchronously (no playback reset!)
  useEffect(() => {
    if (!supported) return
    const sync = () => {
      const next = getVoices()
      if (next.length) setVoices(next)
    }
    sync()
    window.speechSynthesis.addEventListener?.('voiceschanged', sync)
    // Safari / mobile WebKit sometimes populates voices shortly after first query without firing voiceschanged
    const retryTimer = window.setTimeout(sync, 400)
    return () => {
      window.clearTimeout(retryTimer)
      window.speechSynthesis.removeEventListener?.('voiceschanged', sync)
    }
  }, [supported])

  // Refresh sentences when pageKey changes, and resume if auto-advancing
  useEffect(() => {
    if (!supported) return
    const shouldResume = autoAdvanceRef.current
    autoAdvanceRef.current = false

    const timer = window.setTimeout(() => {
      const nextSentences = splitSentences(getTextRef.current())
      setSentences(nextSentences)
      setIndex(0)
      if (shouldResume) {
        if (nextSentences.length > 0) {
          speakAt(0, nextSentences, false)
        } else {
          setPlaying(false)
        }
      }
    }, shouldResume ? 220 : 0)

    return () => window.clearTimeout(timer)
  }, [pageKey, supported, speakAt])

  // Cleanly cancel speech on unmount
  useEffect(() => () => cancelSpeech(), [cancelSpeech])

  const handleTogglePlay = () => {
    if (playing) {
      autoAdvanceRef.current = false
      cancelSpeech()
      setPlaying(false)
      return
    }
    const fresh = sentences.length > 0 ? sentences : splitSentences(getText())
    if (fresh !== sentences) setSentences(fresh)
    if (fresh.length === 0) return
    const startIdx = Math.min(index, fresh.length - 1)
    speakAt(startIdx, fresh, true)
  }

  const handleStep = (delta: number) => {
    if (sentences.length === 0) return
    const nextIdx = Math.max(0, Math.min(sentences.length - 1, index + delta))
    setIndex(nextIdx)
    if (playing) {
      speakAt(nextIdx, undefined, false)
    }
  }

  const handleCycleSpeed = () => {
    const nextSpeedIdx = (speedIdx + 1) % TTS_SPEEDS.length
    setSpeedIdx(nextSpeedIdx)
    speedRef.current = TTS_SPEEDS[nextSpeedIdx]
    if (playing) {
      speakAt(indexRef.current, undefined, false)
    }
  }

  const handleVoiceChange = (nextUri: string) => {
    setVoiceUri(nextUri)
    voiceUriRef.current = nextUri
    if (playing) {
      speakAt(indexRef.current, undefined, false)
    }
  }

  const handleClose = () => {
    autoAdvanceRef.current = false
    cancelSpeech()
    setPlaying(false)
    onClose()
  }

  if (!supported) {
    return (
      <div className={f.ttsBar} role="region" aria-label="Read aloud controls">
        <span className={f.ttsMessage}>Read aloud is not supported in this browser.</span>
        <button
          type="button"
          className={f.iconCloseBtn}
          onClick={handleClose}
          aria-label="Close read aloud"
        >
          <XIcon size={16} />
        </button>
      </div>
    )
  }

  const total = sentences.length
  const currentDisplay = total > 0 ? Math.min(index + 1, total) : 0
  const speed = TTS_SPEEDS[speedIdx]
  const speedLabel = `${Number.isInteger(speed) ? `${speed}.0` : speed}×`

  return (
    <div className={f.ttsBar} role="region" aria-label="Read aloud controls">
      <div className={f.ttsTransport}>
        <button
          type="button"
          className={f.ttsStepBtn}
          onClick={() => handleStep(-1)}
          disabled={total === 0 || index <= 0}
          aria-label="Previous sentence"
          title="Previous sentence"
        >
          <SkipBackIcon size={16} weight="fill" />
        </button>

        <button
          type="button"
          className={f.ttsPlayBtn}
          onClick={handleTogglePlay}
          disabled={total === 0}
          aria-label={playing ? 'Pause reading aloud' : 'Start reading aloud'}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? <PauseIcon size={18} weight="fill" /> : <PlayIcon size={18} weight="fill" />}
        </button>

        <button
          type="button"
          className={f.ttsStepBtn}
          onClick={() => handleStep(1)}
          disabled={total === 0 || index >= total - 1}
          aria-label="Next sentence"
          title="Next sentence"
        >
          <SkipForwardIcon size={16} weight="fill" />
        </button>
      </div>

      <button
        type="button"
        className={f.ttsSpeedBtn}
        onClick={handleCycleSpeed}
        aria-label={`Reading speed ${speedLabel}. Click to change.`}
        title="Cycle reading speed"
      >
        {speedLabel}
      </button>

      <span className={f.ttsProgress} aria-live="polite">
        {ttsError ? ttsError : total === 0 ? 'No text on page' : `${currentDisplay} / ${total}`}
      </span>

      {voices.length > 0 && (
        <select
          className={f.ttsVoiceSelect}
          aria-label="Voice"
          value={voiceUri}
          onChange={(e) => handleVoiceChange(e.target.value)}
        >
          <option value="">System voice</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} ({v.lang})
            </option>
          ))}
        </select>
      )}

      <button
        type="button"
        className={f.iconCloseBtn}
        onClick={handleClose}
        aria-label="Close read aloud"
        title="Close"
      >
        <XIcon size={16} />
      </button>
    </div>
  )
}
