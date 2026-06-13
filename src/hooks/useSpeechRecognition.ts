// ============================================================
// 语音识别 Hook — 封装 Web Speech API (仅 Chrome/Edge 支持)
// 押住按钮说话 → 松开后得到识别结果
// ============================================================

import { useState, useRef, useCallback } from 'react'

/** Web Speech API 的类型声明（部分浏览器未内置） */
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number
  readonly results: SpeechRecognitionResultList
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string
  readonly message: string
}

interface ISpeechRecognition extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

declare global {
  interface Window {
    SpeechRecognition?: new () => ISpeechRecognition
    webkitSpeechRecognition?: new () => ISpeechRecognition
  }
}

/** 检查浏览器是否支持语音识别 */
export function isSpeechSupported(): boolean {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition)
}

/** 创建 SpeechRecognition 实例 */
function createRecognition(): ISpeechRecognition | null {
  const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition
  if (!Ctor) return null
  const rec = new Ctor()
  rec.continuous = false
  rec.interimResults = true
  rec.lang = 'zh-CN'
  return rec
}

export interface SpeechRecognitionResult {
  /** 是否正在录音 */
  isListening: boolean
  /** 完整的识别结果文本 */
  transcript: string
  /** 中间结果（边说边显示） */
  interim: string
  /** 错误信息，null 表示正常 */
  error: string | null
  /** 浏览器是否支持 */
  supported: boolean
  /** 开始录音 */
  start: () => void
  /** 停止录音并获取结果 */
  stop: () => void
  /** 取消录音 */
  abort: () => void
  /** 语音播报反馈 */
  speak: (text: string) => void
}

export function useSpeechRecognition(): SpeechRecognitionResult {
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [supported] = useState(() => isSpeechSupported())

  const recognitionRef = useRef<ISpeechRecognition | null>(null)

  const start = useCallback(() => {
    if (!supported) {
      setError('浏览器不支持语音识别，请使用 Chrome 或 Edge')
      return
    }

    setError(null)
    setTranscript('')
    setInterim('')

    // 每次 start 都创建新实例（避免复用导致的状态问题）
    const rec = createRecognition()
    if (!rec) return

    rec.onstart = () => {
      setIsListening(true)
    }

    rec.onresult = (event: SpeechRecognitionEvent) => {
      let finalText = ''
      let interimText = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!
        if (result.isFinal) {
          finalText += result[0]?.transcript ?? ''
        } else {
          interimText += result[0]?.transcript ?? ''
        }
      }

      if (finalText) {
        setTranscript(prev => prev + finalText)
        setInterim('')
      } else {
        setInterim(interimText)
      }
    }

    rec.onerror = (event: SpeechRecognitionErrorEvent) => {
      // 'no-speech' 不算错误，用户可能只是没说话
      if (event.error === 'no-speech') {
        setTranscript('')
      } else if (event.error === 'aborted') {
        // 用户取消，忽略
      } else {
        setError(`语音识别错误: ${event.message || event.error}`)
      }
      setIsListening(false)
    }

    rec.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = rec
    try {
      rec.start()
    } catch (err) {
      setError(`启动语音识别失败: ${err}`)
      setIsListening(false)
    }
  }, [supported])

  const stop = useCallback(() => {
    recognitionRef.current?.stop()
  }, [])

  const abort = useCallback(() => {
    recognitionRef.current?.abort()
    setIsListening(false)
    setInterim('')
  }, [])

  /** TTS 语音反馈 */
  const speak = useCallback((text: string) => {
    if (!window.speechSynthesis) return
    // 取消正在进行的语音
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.0
    utterance.pitch = 1.0
    utterance.volume = 0.8
    window.speechSynthesis.speak(utterance)
  }, [])

  return {
    isListening,
    transcript,
    interim,
    error,
    supported,
    start,
    stop,
    abort,
    speak,
  }
}
