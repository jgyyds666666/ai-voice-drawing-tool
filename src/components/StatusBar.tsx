// ============================================================
// 状态栏 — 显示连接状态、API 配置、画布信息
// 新增：页面内 DeepSeek API Key 配置（localStorage 持久化）
// ============================================================

import { useState, useCallback, useEffect } from 'react'
import type { CanvasState } from '../types/commands'
import { hasApiKey, setRuntimeApiKey, getRuntimeApiKey } from '../services/llmParser'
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
  const [apiOk, setApiOk] = useState(() => hasApiKey())
  const [showSettings, setShowSettings] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState(() => getRuntimeApiKey())
  const [showKey, setShowKey] = useState(false)

  // 同步 API Key 状态
  useEffect(() => {
    setApiOk(hasApiKey())
  }, [apiKeyInput])

  const handleSaveKey = useCallback(() => {
    const trimmed = apiKeyInput.trim()
    setRuntimeApiKey(trimmed)
    setApiOk(trimmed.length > 0)
    setShowSettings(false)
  }, [apiKeyInput])

  const handleClearKey = useCallback(() => {
    setRuntimeApiKey('')
    setApiKeyInput('')
    setApiOk(false)
    setShowSettings(false)
  }, [])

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

      {/* 设置按钮 */}
      <button
        className={`settings-toggle ${showSettings ? 'active' : ''}`}
        onClick={() => setShowSettings(v => !v)}
        title="配置 API Key"
      >
        ⚙️
      </button>

      {error && <div className="status-error">{error}</div>}

      {/* 可折叠的 API Key 配置面板 */}
      {showSettings && (
        <div className="settings-panel">
          <label className="settings-label">
            DeepSeek API Key
          </label>
          <div className="settings-input-row">
            <input
              type={showKey ? 'text' : 'password'}
              className="settings-input"
              placeholder="sk-xxxxxxxxxxxxxxxx"
              value={apiKeyInput}
              onChange={e => setApiKeyInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSaveKey() }}
            />
            <button
              className="settings-eye-btn"
              onClick={() => setShowKey(v => !v)}
              title={showKey ? '隐藏' : '显示'}
            >
              {showKey ? '🙈' : '👁️'}
            </button>
          </div>
          <div className="settings-actions">
            <button className="settings-save-btn" onClick={handleSaveKey}>
              💾 保存
            </button>
            <button className="settings-clear-btn" onClick={handleClearKey}>
              🗑️ 清除
            </button>
            <a
              className="settings-help-link"
              href="https://platform.deepseek.com/api_keys"
              target="_blank"
              rel="noopener noreferrer"
            >
              🔗 获取 Key
            </a>
          </div>
          <p className="settings-note">
            优先使用页面配置的 Key（存储在浏览器本地），未配置时使用 .env 中的环境变量。
          </p>
        </div>
      )}
    </div>
  )
}
