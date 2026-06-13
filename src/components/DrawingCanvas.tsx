// ============================================================
// 画布容器 — 挂载 Fabric.js canvas 的 DOM 容器
// ============================================================

import { useEffect, useRef } from 'react'
import type { DrawingCommand } from '../types/commands'
import { useCanvas } from '../hooks/useCanvas'
import './DrawingCanvas.css'

interface DrawingCanvasProps {
  /** 外部传入的待执行指令（null 表示无新指令） */
  pendingCommands: DrawingCommand[] | null
  /** 指令执行完毕回调 */
  onCommandsExecuted?: (results: string[]) => void
}

export function DrawingCanvas({ pendingCommands, onCommandsExecuted }: DrawingCanvasProps) {
  const canvasWrapperRef = useRef<HTMLDivElement>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const { canvasRef, initCanvas, isReady, canvasState, execCommands } = useCanvas()

  // 挂载 canvas 元素后初始化 Fabric.js
  useEffect(() => {
    const el = canvasRef.current
    if (!el || canvasElRef.current === el) return
    canvasElRef.current = el
    initCanvas(el)
  }, [canvasRef, initCanvas])

  // 监听待执行的指令
  useEffect(() => {
    if (!pendingCommands || pendingCommands.length === 0) return
    if (!isReady) return

    execCommands(pendingCommands).then(results => {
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
