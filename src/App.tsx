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

  // ---- 语音按钮：按下开始，松开停止并解析 ----
  const handleVoiceStart = useCallback(() => {
    speech.start()
  }, [speech])

  const handleVoiceStop = useCallback(() => {
    speech.stop()
  }, [speech])

  // ---- 语音识别完成后 → 解析指令 ----
  useEffect(() => {
    const text = speech.transcript.trim()
    if (!text || text === lastTranscriptRef.current) return
    if (speech.isListening) return // 还在录音中，不处理

    lastTranscriptRef.current = text

    let cancelled = false

    parserActions.parse(text).then((result: ParseResult) => {
      if (cancelled) return

      // 记录日志
      const addLog = parserActions.addLog
      addLog({
        transcript: text,
        commands: result.commands,
        source: result.source,
        executed: result.success,
        error: result.success ? undefined : result.message,
      })

      // 如果有指令 → 传给画布执行
      if (result.success && result.commands.length > 0) {
        setPendingCommands(result.commands)

        // TTS 反馈
        const count = result.commands.length
        speech.speak(count === 1 ? '好的' : `好的，执行 ${count} 条指令`)
      } else if (!result.success) {
        speech.speak('抱歉，请再说一遍')
      }
    })

    return () => { cancelled = true }
  }, [speech.transcript, speech.isListening, parserActions.parse, parserActions.addLog, speech.speak])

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

      {/* 底部：语音按钮 */}
      <footer className="app-footer">
        <VoiceButton
          isListening={speech.isListening}
          isProcessing={parserState.isProcessing}
          supported={speech.supported}
          onStart={handleVoiceStart}
          onStop={handleVoiceStop}
        />
        {/* 实时转录文本 */}
        {speech.isListening && speech.interim && (
          <div className="interim-text">
            {speech.interim}
          </div>
        )}
        {!speech.isListening && speech.transcript && (
          <div className="final-text">
            识别结果：{speech.transcript}
          </div>
        )}
      </footer>
    </div>
  )
}

export default App
