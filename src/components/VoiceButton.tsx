// ============================================================
// 语音按钮 — 按住说话，松开识别
// ============================================================

import { useRef, useCallback } from 'react'
import './VoiceButton.css'

interface VoiceButtonProps {
  /** 是否正在录音 */
  isListening: boolean
  /** 是否正在处理（解析+绘图） */
  isProcessing: boolean
  /** 浏览器是否支持语音识别 */
  supported: boolean
  /** 开始录音回调 */
  onStart: () => void
  /** 停止录音回调 */
  onStop: () => void
}

export function VoiceButton({
  isListening,
  isProcessing,
  supported,
  onStart,
  onStop,
}: VoiceButtonProps) {
  const isPressedRef = useRef(false)

  const handlePressStart = useCallback(() => {
    if (isProcessing || !supported) return
    isPressedRef.current = true
    onStart()
  }, [isProcessing, supported, onStart])

  const handlePressEnd = useCallback(() => {
    if (!isPressedRef.current) return
    isPressedRef.current = false
    onStop()
  }, [onStop])

  // 触摸离开按钮区域时也要结束（防止滑动取消导致状态不恢复）
  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return
      const el = document.elementFromPoint(touch.clientX, touch.clientY)
      const btn = (e.target as HTMLElement).closest('.voice-button')
      if (!el || !btn || !btn.contains(el)) {
        handlePressEnd()
      }
    },
    [handlePressEnd]
  )

  if (!supported) {
    return (
      <div className="voice-button-container">
        <div className="voice-button unsupported" title="请使用 Chrome 或 Edge 浏览器">
          <span className="voice-icon">🚫</span>
          <span className="voice-label">浏览器不支持语音识别</span>
          <span className="voice-hint">请使用 Chrome 或 Edge</span>
        </div>
      </div>
    )
  }

  return (
    <div className="voice-button-container">
      <button
        className={`voice-button ${isListening ? 'listening' : ''} ${isProcessing ? 'processing' : ''}`}
        onMouseDown={handlePressStart}
        onMouseUp={handlePressEnd}
        onMouseLeave={handlePressEnd}
        onTouchStart={handlePressStart}
        onTouchEnd={handlePressEnd}
        onTouchMove={handleTouchMove}
        disabled={isProcessing}
        aria-label={isListening ? '正在聆听...' : isProcessing ? '处理中...' : '按住说话'}
      >
        <span className="voice-icon">
          {isProcessing ? '⏳' : isListening ? '🎙️' : '🎤'}
        </span>
        <span className="voice-label">
          {isProcessing ? '处理中...' : isListening ? '正在聆听...' : '按住说话'}
        </span>
        <span className="voice-hint">
          {isListening
            ? '松开按钮结束'
            : '点击并按住，说出你的绘图指令'}
        </span>
      </button>

      {/* 脉冲波纹——录音状态视觉反馈 */}
      {isListening && (
        <div className="pulse-rings">
          <div className="pulse-ring" />
          <div className="pulse-ring delay-1" />
          <div className="pulse-ring delay-2" />
        </div>
      )}
    </div>
  )
}
