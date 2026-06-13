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
  const [canvasCanUndo, setCanvasCanUndo] = useState(false)
  const canvasBgColor = '#1a1a2e'
  const lastTranscriptRef = useRef('')

  // ---- 语音按钮：按下开始，松开停止并解析 ----
  const handleVoiceStart = useCallback(() => {
    speech.start()
  }, [speech])

  const handleVoiceStop = useCallback(() => {
    speech.stop()
  }, [speech])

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

  // ---- 画布指令执行完成回调 ----
  const handleCommandsExecuted = useCallback((results: string[]) => {
    console.log('[App] 指令执行完成:', results)
    setPendingCommands(null)
  }, [])

  // ---- 画布状态同步回调（来自 DrawingCanvas 的实时状态） ----
  const handleCanvasStateChange = useCallback((objectCount: number, canUndo: boolean) => {
    setCanvasObjectCount(objectCount)
    setCanvasCanUndo(canUndo)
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
          canUndo: canvasCanUndo,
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
            onCanvasStateChange={handleCanvasStateChange}
          />
        </div>

        <aside className="log-section">
          <CommandLog
            entries={parserState.log}
            onClear={parserActions.clearLog}
          />
        </aside>
      </main>

      {/* 底部：语音按钮 */}
      <footer className="app-footer">
        {/* ---- 识别状态指示 ---- */}
        {speech.isListening && (
          <div className="listening-indicator">
            <span className="listening-dot" />
            正在聆听中... 松开按钮结束
            {speech.asrProvider === 'aliyun' && ' (阿里云 qwen3-asr-flash)'}
          </div>
        )}
        {speech.isProcessing && (
          <div className="listening-indicator processing">
            <span className="listening-dot processing-dot" />
            AI 正在识别语音内容...
          </div>
        )}
        {speech.transcript && !speech.isListening && !speech.isProcessing && (
          <div className="transcript-display">
            识别结果：{speech.transcript}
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
