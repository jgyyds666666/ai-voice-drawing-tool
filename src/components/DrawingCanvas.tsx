// ============================================================
// 画布容器 — 挂载 Fabric.js canvas 的 DOM 容器
// 功能：自动清除模式 + 批量渲染 + 处理状态动画
// ============================================================

import { useEffect, useRef, useState } from 'react'
import type { DrawingCommand } from '../types/commands'
import { useCanvas } from '../hooks/useCanvas'
import './DrawingCanvas.css'

interface DrawingCanvasProps {
  /** 外部传入的待执行指令（null 表示无新指令） */
  pendingCommands: DrawingCommand[] | null
  /** 指令执行完毕回调 */
  onCommandsExecuted?: (results: string[]) => void
  /** 画布状态变化回调（用于同步到 App 的 StatusBar） */
  onCanvasStateChange?: (objectCount: number, canUndo: boolean) => void
}

export function DrawingCanvas({ pendingCommands, onCommandsExecuted, onCanvasStateChange }: DrawingCanvasProps) {
  const canvasWrapperRef = useRef<HTMLDivElement>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const { canvasRef, initCanvas, isReady, canvasState, execCommands } = useCanvas()
  const [isExecuting, setIsExecuting] = useState(false)
  // 防止 strict mode 下 effect 重复执行
  const lastProcessedRef = useRef<string>('')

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

  // 监听待执行的指令（自动清除模式：每次新语音指令绘图前自动清空画布）
  useEffect(() => {
    if (!pendingCommands || pendingCommands.length === 0) return
    if (!isReady) return

    // 用指令序列号去重，防止 React strict mode 重复执行
    const cmdKey = pendingCommands.map(c => `${c.action}:${c.target}`).join('|')
    if (cmdKey === lastProcessedRef.current) return
    lastProcessedRef.current = cmdKey

    setIsExecuting(true)

    execCommands(pendingCommands, { autoClear: true }).then(results => {
      setIsExecuting(false)
      onCommandsExecuted?.(results)
    })
  }, [pendingCommands, isReady, execCommands, onCommandsExecuted])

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
