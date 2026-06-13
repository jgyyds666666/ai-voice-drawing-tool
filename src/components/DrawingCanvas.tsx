// ============================================================
// 画布容器 — 挂载 Fabric.js canvas 的 DOM 容器
// 功能：批量模式 + 流式逐笔模式 + 自动清除 + 批量渲染 + 处理动画
// ============================================================

import { useEffect, useRef, useState } from 'react'
import type { DrawingCommand } from '../types/commands'
import { useCanvas } from '../hooks/useCanvas'
import './DrawingCanvas.css'

interface DrawingCanvasProps {
  /** 批量指令（关键词匹配 / 非流式 LLM），null 表示无新指令 */
  pendingCommands: DrawingCommand[] | null
  /** [流式] 单条指令，每收到一条就立即执行。null 表示流结束 */
  streamingCommand?: DrawingCommand | null
  /** 指令执行完毕回调 */
  onCommandsExecuted?: (results: string[]) => void
  /** 画布状态变化回调（用于同步到 App 的 StatusBar） */
  onCanvasStateChange?: (objectCount: number, canUndo: boolean) => void
  /** [流式] 流开始时回调（用于显示"正在绘制..."） */
  onStreamStart?: () => void
}

export function DrawingCanvas({
  pendingCommands,
  streamingCommand,
  onCommandsExecuted,
  onCanvasStateChange,
  onStreamStart,
}: DrawingCanvasProps) {
  const canvasWrapperRef = useRef<HTMLDivElement>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const { canvasRef, initCanvas, isReady, canvasState, execCommands } = useCanvas()
  const [isExecuting, setIsExecuting] = useState(false)
  // 防止 strict mode 下 effect 重复执行
  const lastProcessedRef = useRef<string>('')
  // 流式状态：追踪是否为流的第一个指令（第一个指令需要 autoClear）
  const streamStartedRef = useRef(false)
  const streamCmdSeqRef = useRef(0)

  // 挂载 canvas 元素后初始化 Fabric.js
  useEffect(() => {
    const el = canvasRef.current
    if (!el || canvasElRef.current === el) return
    canvasElRef.current = el
    initCanvas(el)
  }, [canvasRef, initCanvas])

  // 同步画布状态到父组件
  useEffect(() => {
    onCanvasStateChange?.(canvasState.objectCount, canvasState.canUndo)
  }, [canvasState.objectCount, canvasState.canUndo, onCanvasStateChange])

  // ---- 批量模式：pendingCommands ----
  useEffect(() => {
    if (!pendingCommands || pendingCommands.length === 0) return
    if (!isReady) return

    // 用指令序列号去重，防止 React strict mode 重复执行
    const cmdKey = 'batch:' + pendingCommands.map(c => `${c.action}:${c.target}`).join('|')
    if (cmdKey === lastProcessedRef.current) return
    lastProcessedRef.current = cmdKey

    // 批量指令到达时重置流状态
    streamStartedRef.current = false

    setIsExecuting(true)

    execCommands(pendingCommands, { autoClear: true }).then(results => {
      setIsExecuting(false)
      onCommandsExecuted?.(results)
    })
  }, [pendingCommands, isReady, execCommands, onCommandsExecuted])

  // ---- 流式模式：streamingCommand（逐笔立即执行） ----
  useEffect(() => {
    if (streamingCommand === undefined) return  // prop 未传入，不处理
    if (streamingCommand === null) {
      // 流结束信号 → 重置状态
      streamStartedRef.current = false
      setIsExecuting(false)
      return
    }
    if (!isReady) return

    // 去重：用递增序号 + 指令标识
    streamCmdSeqRef.current++
    const cmdKey = `stream:${streamCmdSeqRef.current}:${streamingCommand.action}:${streamingCommand.target}`
    if (cmdKey === lastProcessedRef.current) return
    lastProcessedRef.current = cmdKey

    const isFirst = !streamStartedRef.current
    streamStartedRef.current = true

    if (isFirst) {
      setIsExecuting(true)
      onStreamStart?.()
    }

    execCommands([streamingCommand], { autoClear: isFirst }).then(() => {
      // 单条指令执行完成，保持 isExecuting 直到流结束（由 streamingCommand=null 重置）
    })
  }, [streamingCommand, isReady, execCommands, onStreamStart])

  return (
    <div className="canvas-container" ref={canvasWrapperRef}>
      <canvas
        ref={canvasRef}
        className="drawing-canvas"
        width={800}
        height={600}
      />

      {/* 执行中动画覆盖层 */}
      {isExecuting && (
        <div className="canvas-executing-overlay">
          <div className="executing-spinner" />
          <span>绘制中...</span>
        </div>
      )}

      {/* 画布状态指示器 */}
      <div className="canvas-status">
        <span className={`status-dot ${isReady ? 'ready' : 'loading'}`} />
        <span>
          {isReady
            ? `${canvasState.objectCount} 个对象`
            : '画布加载中...'}
        </span>
        {canvasState.canUndo && (
          <span className="canvas-hint">说"撤销"可回退</span>
        )}
      </div>
    </div>
  )
}
