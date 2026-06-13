// ============================================================
// 状态栏 — 显示连接状态、API 配置、画布信息
// ============================================================

import type { CanvasState } from '../types/commands'
import { hasApiKey } from '../services/llmParser'
import { isSpeechSupported } from '../hooks/useSpeechRecognition'
import './StatusBar.css'

interface StatusBarProps {
  /** 画布状态 */
  canvasState: CanvasState
  /** 是否有错误 */
  error: string | null
}

/** 状态指示项 */
function StatusItem({
  label,
  ok,
  detail,
}: {
  label: string
  ok: boolean
  detail: string
}) {
  return (
    <div className={`status-item ${ok ? 'ok' : 'warn'}`}>
      <span className={`status-indicator ${ok ? 'green' : 'yellow'}`} />
      <span className="status-label">{label}</span>
      <span className="status-detail">{detail}</span>
    </div>
  )
}

export function StatusBar({ canvasState, error }: StatusBarProps) {
  const speechOk = isSpeechSupported()
  const apiOk = hasApiKey()

  return (
    <div className="status-bar">
      <StatusItem
        label="语音"
        ok={speechOk}
        detail={speechOk ? 'Web Speech API' : '不支持'}
      />
      <StatusItem
        label="AI"
        ok={apiOk}
        detail={apiOk ? 'DeepSeek 已配置' : '仅关键词模式'}
      />
      <StatusItem
        label="画布"
        ok={true}
        detail={`${canvasState.objectCount} 对象`}
      />
      {error && <div className="status-error">{error}</div>}
    </div>
  )
}
