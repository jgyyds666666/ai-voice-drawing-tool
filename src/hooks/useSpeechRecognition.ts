// ============================================================
// 语音识别 Hook — 双模式：阿里云 ASR (推荐) + Web Speech API (备选)
// 阿里云模式：MediaRecorder 录音 → DashScope qwen3-asr-flash
// Web Speech：浏览器内置 API（Google 服务器，国内被墙）
// ============================================================

import { useState, useRef, useCallback } from 'react'
import { hasAliyunApiKey, startRecording, transcribeAudio } from '../services/aliyunAsr'
import type { RecorderHandle } from '../services/aliyunAsr'

// ---- Web Speech API 类型声明 ----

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

// ---- 导出 ----

export interface SpeechRecognitionResult {
  isListening: boolean
  /** 阿里云 ASR 正在处理中（录音结束，等待识别结果） */
  isProcessing: boolean
  transcript: string
  interim: string
  error: string | null
  supported: boolean
  /** 当前使用的 ASR 提供商 */
  asrProvider: 'aliyun' | 'webspeech' | 'none'
  start: () => void
  stop: () => void
  abort: () => void
  speak: (text: string) => void
}

/** 检查浏览器是否支持 Web Speech API */
export function isSpeechSupported(): boolean {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition)
}

/** 检查是否有任何可用的 ASR 方案 */
function isAnyAsrAvailable(): boolean {
  return hasAliyunApiKey() || isSpeechSupported()
}

/** 确定使用哪个 ASR 提供商 */
function detectAsrProvider(): 'aliyun' | 'webspeech' | 'none' {
  if (hasAliyunApiKey()) return 'aliyun'
  if (isSpeechSupported()) return 'webspeech'
  return 'none'
}

export function useSpeechRecognition(): SpeechRecognitionResult {
  const [isListening, setIsListening] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [supported] = useState(() => isAnyAsrAvailable())
  const [asrProvider, setAsrProvider] = useState<'aliyun' | 'webspeech' | 'none'>(() => detectAsrProvider())

  // ---- 阿里云 ASR 模式 ----
  const recorderRef = useRef<RecorderHandle | null>(null)

  // ---- Web Speech API 模式 ----
  const recognitionRef = useRef<ISpeechRecognition | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ==================== start ====================

  const start = useCallback(() => {
    // 清除之前的错误
    setError(null)
    setTranscript('')
    setInterim('')

    const provider = detectAsrProvider()
    setAsrProvider(provider)

    if (provider === 'aliyun') {
      startAliyunAsr()
    } else if (provider === 'webspeech') {
      startWebSpeech()
    } else {
      setError('没有可用的语音识别方案。请在 .env 中设置 VITE_ALIYUN_API_KEY（国内推荐），或使用 Chrome 浏览器。')
    }
  }, [])

  // ==================== stop ====================

  const stop = useCallback(() => {
    // 阿里云模式：停止录音并发送 ASR 请求
    if (recorderRef.current) {
      stopAliyunAsr()
      return
    }

    // Web Speech 模式
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    recognitionRef.current?.stop()
  }, [])

  // ==================== abort ====================

  const abort = useCallback(() => {
    // 阿里云模式
    if (recorderRef.current) {
      recorderRef.current.abort()
      recorderRef.current = null
      setIsListening(false)
      setInterim('')
      return
    }

    // Web Speech 模式
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    recognitionRef.current?.abort()
    setIsListening(false)
    setInterim('')
  }, [])

  // ==================== 阿里云 ASR 实现 ====================

  const startAliyunAsr = useCallback(() => {
    if (isProcessing) return

    setIsListening(true)
    try {
      const handle = startRecording()
      recorderRef.current = handle
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(`麦克风启动失败: ${msg}`)
      setIsListening(false)
    }
  }, [isProcessing])

  const stopAliyunAsr = useCallback(async () => {
    const handle = recorderRef.current
    recorderRef.current = null

    if (!handle) {
      setIsListening(false)
      return
    }

    setIsListening(false)
    setIsProcessing(true)

    try {
      const audioBlob = await handle.stop()
      if (audioBlob.size < 100) {
        setIsProcessing(false)
        setError('未检测到语音（录音时长太短）。请按住按钮说话，说完再松开。')
        return
      }

      const text = await transcribeAudio(audioBlob)
      setTranscript(text)
      setIsProcessing(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[useSpeechRecognition] 阿里云 ASR 失败:', msg)
      if (msg.includes('未配置')) {
        setError('阿里云 API Key 未配置，请在设置面板中配置或使用文字输入。')
      } else if (msg.includes('401') || msg.includes('403')) {
        setError('阿里云 API Key 无效或已过期，请检查更新。')
      } else if (msg.includes('网络') || msg.includes('fetch') || msg.includes('Failed to fetch')) {
        setError('网络连接失败，无法访问阿里云语音服务。请检查网络连接。')
      } else if (msg.includes('结果为空') || msg.includes('没有检测到语音')) {
        setError('语音识别未检测到有效语音，请大声清晰地说话。')
      } else {
        setError(`语音识别失败: ${msg}`)
      }
      setIsProcessing(false)
    }
  }, [])

  // ==================== Web Speech API 实现 ====================

  const startWebSpeech = useCallback(() => {
    // 清除之前的超时
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }

    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Ctor) {
      setError('浏览器不支持语音识别，请使用 Chrome 或 Edge')
      return
    }

    const rec = new Ctor()
    rec.continuous = false
    rec.interimResults = true
    rec.lang = 'zh-CN'

    let hasResult = false

    rec.onstart = () => {
      setIsListening(true)
      // 6 秒超时
      timeoutRef.current = setTimeout(() => {
        if (!hasResult && recognitionRef.current === rec) {
          setError('语音识别超时：未收到服务器响应（网络不通）。请使用下方输入框直接键入指令。')
          try { rec.abort() } catch { /* ignore */ }
          setIsListening(false)
        }
      }, 6000)
    }

    rec.onresult = (event: SpeechRecognitionEvent) => {
      hasResult = true
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }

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
      if (event.error === 'no-speech') {
        setTranscript('')
        setIsListening(false)
        return
      }
      if (event.error === 'aborted') {
        setIsListening(false)
        return
      }
      if (event.error === 'network') {
        setError('语音识别网络失败：Google 语音服务器不可达（国内网络限制）。请使用页面上的输入框直接键入绘图指令（支持中文），无需语音也可使用。')
        setIsListening(false)
        return
      }
      if (event.error === 'not-allowed') {
        setError('麦克风权限被拒绝。请在浏览器设置中允许访问麦克风后刷新页面。')
        setIsListening(false)
        return
      }
      if (event.error === 'audio-capture') {
        setError('未检测到麦克风设备。请确认电脑已连接麦克风。')
        setIsListening(false)
        return
      }
      if (event.error === 'service-not-allowed') {
        setError('浏览器阻止了语音识别服务。请使用 Chrome 或 Edge，并在设置中允许语音服务。')
        setIsListening(false)
        return
      }
      setError(`语音识别错误 [${event.error}]: ${event.message || '未知错误'}`)
      setIsListening(false)
    }

    rec.onend = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }
      setIsListening(false)
    }

    recognitionRef.current = rec
    try {
      rec.start()
    } catch (err) {
      setError(`启动语音识别失败: ${err}`)
      setIsListening(false)
    }
  }, [])

  // ==================== TTS 语音反馈 ====================

  const speak = useCallback((text: string) => {
    if (!window.speechSynthesis) return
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
    isProcessing,
    transcript,
    interim,
    error,
    supported,
    asrProvider,
    start,
    stop,
    abort,
    speak,
  }
}
