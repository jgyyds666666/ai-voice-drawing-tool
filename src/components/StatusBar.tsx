// ============================================================
// 状态栏 — 显示 AI 提供商、API 配置、画布信息
// 支持：阿里云 Qwen（推荐）+ DeepSeek（备选）
// ============================================================

import { useState, useCallback, useEffect } from 'react'
import type { CanvasState } from '../types/commands'
import { hasApiKey, setRuntimeApiKey, getActiveProvider, getActiveProviderConfig, getAllRuntimeKeys } from '../services/llmParser'
import { hasAliyunApiKey } from '../services/aliyunAsr'
import { isSpeechSupported } from '../hooks/useSpeechRecognition'
import './StatusBar.css'

type LlmProvider = 'aliyun' | 'deepseek'

interface StatusBarProps {
  canvasState: CanvasState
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
  const aliyunAsrOk = hasAliyunApiKey()
  const asrOk = aliyunAsrOk || speechOk
  const [apiOk, setApiOk] = useState(() => hasApiKey())
  const [activeProvider, setActiveProvider] = useState<LlmProvider | null>(() => getActiveProvider())
  const [showSettings, setShowSettings] = useState(false)

  // 各提供商的 key 输入状态
  const [keys, setKeys] = useState(() => getAllRuntimeKeys())
  const [showKey, setShowKey] = useState<Record<LlmProvider, boolean>>({ aliyun: false, deepseek: false })

  // 同步状态
  useEffect(() => {
    setApiOk(hasApiKey())
    setActiveProvider(getActiveProvider())
  }, [keys])

  const handleSaveKey = useCallback((provider: LlmProvider) => {
    const trimmed = keys[provider].trim()
    setRuntimeApiKey(provider, trimmed)
    setShowSettings(false)
  }, [keys])

  const handleClearKey = useCallback((provider: LlmProvider) => {
    setRuntimeApiKey(provider, '')
    setKeys(prev => ({ ...prev, [provider]: '' }))
    setShowSettings(false)
  }, [])

  // 构造 ASR 详情文字
  const asrDetail = aliyunAsrOk
    ? '阿里云 qwen3-asr-flash'
    : speechOk
      ? 'Web Speech API (Google)'
      : '不支持'

  // 构造 LLM 详情文字
  const llmDetail = (() => {
    if (!apiOk) return '仅关键词模式'
    const config = getActiveProviderConfig()
    return config ? config.label : '未配置'
  })()

  return (
    <div className="status-bar">
      <StatusItem
        label="语音"
        ok={asrOk}
        detail={asrDetail}
      />
      <StatusItem
        label="AI"
        ok={apiOk}
        detail={llmDetail}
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
          <p className="settings-note" style={{ marginTop: 0, marginBottom: '0.3rem', color: '#999' }}>
            💡 API Key 优先使用页面配置，未配置时使用 <code>.env</code> 环境变量。
            <br />
            🇨🇳 国内推荐阿里云（LLM + 语音均可使用）；DeepSeek 需代理。
          </p>

          {/* ---- 阿里云 Key ---- */}
          <ApiKeyRow
            label="☁️ 阿里云 DashScope"
            helpUrl="https://dashscope.console.aliyun.com/apiKey"
            helpLabel="🔗 获取 Key"
            key_={keys.aliyun}
            showKey={showKey.aliyun}
            onKeyChange={v => setKeys(prev => ({ ...prev, aliyun: v }))}
            onToggleShow={() => setShowKey(prev => ({ ...prev, aliyun: !prev.aliyun }))}
            onSave={() => handleSaveKey('aliyun')}
            onClear={() => handleClearKey('aliyun')}
            active={activeProvider === 'aliyun'}
          />

          {/* ---- DeepSeek Key ---- */}
          <ApiKeyRow
            label="🐋 DeepSeek（备选）"
            helpUrl="https://platform.deepseek.com/api_keys"
            helpLabel="🔗 获取 Key"
            key_={keys.deepseek}
            showKey={showKey.deepseek}
            onKeyChange={v => setKeys(prev => ({ ...prev, deepseek: v }))}
            onToggleShow={() => setShowKey(prev => ({ ...prev, deepseek: !prev.deepseek }))}
            onSave={() => handleSaveKey('deepseek')}
            onClear={() => handleClearKey('deepseek')}
            active={activeProvider === 'deepseek'}
          />
        </div>
      )}
    </div>
  )
}

/** 单个 API Key 输入行 */
function ApiKeyRow({
  label,
  helpUrl,
  helpLabel,
  key_,
  showKey,
  onKeyChange,
  onToggleShow,
  onSave,
  onClear,
  active,
}: {
  label: string
  helpUrl: string
  helpLabel: string
  key_: string
  showKey: boolean
  onKeyChange: (v: string) => void
  onToggleShow: () => void
  onSave: () => void
  onClear: () => void
  active: boolean
}) {
  return (
    <div className={`settings-provider-row ${active ? 'active-provider' : ''}`}>
      <label className="settings-label">
        {label}
        {active && <span className="active-tag">当前使用</span>}
      </label>
      <div className="settings-input-row">
        <input
          type={showKey ? 'text' : 'password'}
          className="settings-input"
          placeholder="sk-xxxxxxxxxxxxxxxx"
          value={key_}
          onChange={e => onKeyChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onSave() }}
        />
        <button
          className="settings-eye-btn"
          onClick={onToggleShow}
          title={showKey ? '隐藏' : '显示'}
        >
          {showKey ? '🙈' : '👁️'}
        </button>
      </div>
      <div className="settings-actions">
        <button className="settings-save-btn" onClick={onSave}>
          💾 保存
        </button>
        {key_ && (
          <button className="settings-clear-btn" onClick={onClear}>
            🗑️ 清除
          </button>
        )}
        <a
          className="settings-help-link"
          href={helpUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {helpLabel}
        </a>
      </div>
    </div>
  )
}
