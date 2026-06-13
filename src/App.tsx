import { useState, useCallback, useEffect, useRef } from 'react'
import type { DrawingCommand } from './types/commands'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { useCommandParser } from './hooks/useCommandParser'
import { matchKeywords } from './services/keywordMatcher'
import { hasApiKey } from './services/llmParser'
import { streamParseWithLLM } from './services/llmStreamParser'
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
  const [streamingCommand, setStreamingCommand] = useState<DrawingCommand | null>(null)
  const [canvasObjectCount, setCanvasObjectCount] = useState(0)
  const [canvasCanUndo, setCanvasCanUndo] = useState(false)
  const canvasBgColor = '#1a1a2e'
  const lastTranscriptRef = useRef('')
  const [isParsing, setIsParsing] = useState(false)

  // ---- 语音按钮：按下开始，松开停止并解析 ----
  const handleVoiceStart = useCallback(() => {
    speech.start()
  }, [speech])

  const handleVoiceStop = useCallback(() => {
    speech.stop()
  }, [speech])

  // ---- 通用解析+执行流程（关键词优先 → LLM 流式 fallback） ----
  const processText = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isParsing) return
    if (trimmed === lastTranscriptRef.current) return

    lastTranscriptRef.current = trimmed
    setIsParsing(true)

    // ── 通道 1：关键词匹配（零延迟批量） ──
    const keywordResult = matchKeywords(trimmed)
    if (keywordResult.success) {
      parserActions.addLog({
        transcript: trimmed,
        commands: keywordResult.commands,
        source: 'keyword',
        executed: true,
      })
      setStreamingCommand(null)   // 重置流状态
      setPendingCommands(keywordResult.commands)  // 批量模式
      const count = keywordResult.commands.length
      speech.speak(count === 1 ? '好的' : `好的，执行 ${count} 条指令`)
      setIsParsing(false)
      return
    }

    // ── 通道 2：LLM 流式逐笔绘图 ──
    if (!hasApiKey()) {
      parserActions.addLog({
        transcript: trimmed,
        commands: [],
        source: 'llm',
        executed: false,
        error: '未识别到绘图指令，且未配置 API Key',
      })
      speech.speak('抱歉，请再说一遍')
      setIsParsing(false)
      return
    }

    // 重置状态准备流式接收
    setPendingCommands(null)
    setStreamingCommand(null)
    const collectedCommands: DrawingCommand[] = []

    streamParseWithLLM(trimmed, {
      onCommand: (cmd) => {
        collectedCommands.push(cmd)
        // 🔥 逐笔发送到画布 — 触发增量绘图
        setStreamingCommand({ ...cmd })
      },
      onDone: (allCommands) => {
        const finalCommands = allCommands.length > 0 ? allCommands : collectedCommands
        parserActions.addLog({
          transcript: trimmed,
          commands: finalCommands,
          source: 'llm',
          executed: true,
        })
        setStreamingCommand(null)  // 流结束 → 重置
        setIsParsing(false)
        const count = finalCommands.length
        speech.speak(count === 1 ? '好的' : `好的，执行 ${count} 条指令`)
      },
      onError: (error) => {
        parserActions.addLog({
          transcript: trimmed,
          commands: collectedCommands,
          source: 'llm',
          executed: collectedCommands.length > 0,
          error,
        })
        setStreamingCommand(null)
        setIsParsing(false)
        if (collectedCommands.length === 0) {
          speech.speak('抱歉，请再说一遍')
        }
      },
    })
  }, [isParsing, parserActions, speech])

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

  // ---- 流式绘制开始回调 ----
  const handleStreamStart = useCallback(() => {
    console.log('[App] 流式绘制开始')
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
            streamingCommand={streamingCommand}
            onCommandsExecuted={handleCommandsExecuted}
            onCanvasStateChange={handleCanvasStateChange}
            onStreamStart={handleStreamStart}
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
          isProcessing={isParsing || speech.isProcessing}
          supported={speech.supported}
          onStart={handleVoiceStart}
          onStop={handleVoiceStop}
        />
      </footer>
    </div>
  )
}

export default App
