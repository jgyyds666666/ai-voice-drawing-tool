import { useState, useCallback, useEffect, useRef } from 'react'
import type { DrawingCommand, ParseResult } from './types/commands'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { useCommandParser } from './hooks/useCommandParser'
import { VoiceButton } from './components/VoiceButton'
import { DrawingCanvas } from './components/DrawingCanvas'
import { CommandLog } from './components/CommandLog'
import { StatusBar } from './components/StatusBar'
import './App.css'

function App() {
  // ---- Hooks ----
  const speech = useSpeechRecognition()
  const [parserState, parserActions] = useCommandParser()

  // ---- 画布相关状态 ----
  const [pendingCommands, setPendingCommands] = useState<DrawingCommand[] | null>(null)
  const [canvasObjectCount, setCanvasObjectCount] = useState(0)
  const canvasBgColor = '#1a1a2e'
  const lastTranscriptRef = useRef('')

  // ---- 文字输入状态（语音识别失败时的兜底方案） ----
  const [textInput, setTextInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // ---- 语音按钮：按下开始，松开停止并解析 ----
  const handleVoiceStart = useCallback(() => {
    setTextInput('')  // 清空输入框，准备显示识别内容
    speech.start()
  }, [speech])

  const handleVoiceStop = useCallback(() => {
    speech.stop()
  }, [speech])

  // ---- 语音识别 interim → 实时显示在输入框 ----
  useEffect(() => {
    if (speech.isListening && speech.interim) {
      setTextInput(speech.interim)
    }
  }, [speech.interim, speech.isListening])

  // ---- 语音识别 final → 显示在输入框 ----
  useEffect(() => {
    if (!speech.isListening && speech.transcript) {
      setTextInput(speech.transcript)
    }
  }, [speech.transcript, speech.isListening])

  // ---- 通用解析+执行流程 ----
  const processText = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed || parserState.isProcessing) return
    if (trimmed === lastTranscriptRef.current) return

    lastTranscriptRef.current = trimmed

    parserActions.parse(trimmed).then((result: ParseResult) => {
      parserActions.addLog({
        transcript: trimmed,
        commands: result.commands,
        source: result.source,
        executed: result.success,
        error: result.success ? undefined : result.message,
      })

      if (result.success && result.commands.length > 0) {
        setPendingCommands(result.commands)
        const count = result.commands.length
        speech.speak(count === 1 ? '好的' : `好的，执行 ${count} 条指令`)
      } else if (!result.success) {
        speech.speak('抱歉，请再说一遍')
      }
    })
  }, [parserState.isProcessing, parserActions, speech])

  // ---- 语音识别完成后 → 解析指令 ----
  useEffect(() => {
    const text = speech.transcript.trim()
    if (!text || speech.isListening) return
    processText(text)
  }, [speech.transcript, speech.isListening, processText])

  // ---- 文字输入提交（回车或点击发送） ----
  const handleTextSubmit = useCallback(() => {
    const text = textInput.trim()
    if (!text) return
    processText(text)
    setTextInput('')
  }, [textInput, processText])

  // ---- 画布指令执行完成回调 ----
  const handleCommandsExecuted = useCallback((results: string[]) => {
    console.log('[App] 指令执行完成:', results)
    setPendingCommands(null)

    // 更新画布状态（从 DrawingCanvas 的 canvasState 获取不太方便，
    // 用简单的计数方式）
    setCanvasObjectCount(prev => {
      // 检查是否有清空操作
      const hasClear = results.some(r => r.includes('清空'))
      return hasClear ? 0 : prev + results.length
    })
  }, [])

  return (
    <div className="app">
      {/* 顶部标题栏 */}
      <header className="app-header">
        <h1>🎨 AI 语音绘图工具</h1>
        <p className="app-subtitle">按住说话，用声音创作你的画作</p>
      </header>

      {/* 状态栏 */}
      <StatusBar
        canvasState={{
          objectCount: canvasObjectCount,
          canUndo: canvasObjectCount > 0,
          backgroundColor: canvasBgColor,
        }}
        error={speech.error ?? parserState.lastResult?.message ?? null}
      />

      {/* 主内容区：画布 + 日志 横向排列 */}
      <main className="app-main">
        <div className="canvas-section">
          <DrawingCanvas
            pendingCommands={pendingCommands}
            onCommandsExecuted={handleCommandsExecuted}
          />
        </div>

        <aside className="log-section">
          <CommandLog
            entries={parserState.log}
            onClear={parserActions.clearLog}
          />
        </aside>
      </main>

      {/* 底部：语音按钮 + 文字输入兜底 */}
      <footer className="app-footer">
        {/* ---- 文字输入栏（实时显示识别内容 / 手动键入） ---- */}
        <div className="text-input-area">
          <input
            ref={inputRef}
            type="text"
            className={`text-input ${speech.isListening ? 'live-transcript' : ''} ${speech.isProcessing ? 'processing-transcript' : ''}`}
            placeholder={
              speech.isListening
                ? '🎙️ 正在聆听，请说话...'
                : speech.isProcessing
                  ? '⏳ AI 正在识别语音...'
                  : speech.supported
                    ? '在此输入绘图指令，或按住下方按钮说话'
                    : '输入绘图指令后按回车，例如："画一个红色的圆"'
            }
            value={textInput}
            onChange={e => setTextInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleTextSubmit()
            }}
            disabled={parserState.isProcessing || speech.isProcessing}
            readOnly={speech.isListening}
          />
          <button
            className="text-send-btn"
            onClick={handleTextSubmit}
            disabled={parserState.isProcessing || speech.isProcessing || !textInput.trim()}
            title="发送指令"
          >
            {parserState.isProcessing || speech.isProcessing ? '⏳' : '📤'}
          </button>
        </div>

        {/* ---- 识别状态指示 ---- */}
        {speech.isListening && (
          <div className="listening-indicator">
            <span className="listening-dot" />
            正在聆听中... 松开按钮结束
            {speech.asrProvider === 'aliyun' && ' (阿里云 ASR)'}
          </div>
        )}
        {speech.isProcessing && (
          <div className="listening-indicator processing">
            <span className="listening-dot processing-dot" />
            ⏳ AI 正在识别语音内容...
          </div>
        )}

        {/* ---- 语音按钮 ---- */}
        <VoiceButton
          isListening={speech.isListening}
          isProcessing={parserState.isProcessing || speech.isProcessing}
          supported={speech.supported}
          onStart={handleVoiceStart}
          onStop={handleVoiceStop}
        />
      </footer>
    </div>
  )
}

export default App
