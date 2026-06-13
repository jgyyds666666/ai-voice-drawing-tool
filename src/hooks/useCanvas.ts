// ============================================================
// Canvas Hook — 管理 Fabric.js 画布实例的生命周期和操作
// ============================================================

import { useRef, useState, useCallback, useEffect } from 'react'
import type { DrawingCommand, CanvasState } from '../types/commands'
import { executeCommands } from '../utils/drawCommands'

/**
 * 动态导入 fabric（Fabric.js v6 为 ESM 模块）
 * 返回 fabric 的命名空间对象
 */
let fabricModule: typeof import('fabric') | null = null
let fabricLoadPromise: Promise<typeof import('fabric')> | null = null

/** 预加载 Fabric.js 模块（幂等，多次调用返回同一 promise） */
export async function loadFabric(): Promise<typeof import('fabric')> {
  if (fabricModule) return fabricModule
  if (!fabricLoadPromise) {
    fabricLoadPromise = import('fabric').then(mod => {
      fabricModule = mod
      return mod
    })
  }
  return fabricLoadPromise
}

export function useCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fabricRef = useRef<import('fabric').Canvas | null>(null)
  const fabricApiRef = useRef<typeof import('fabric') | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [state, setState] = useState<CanvasState>({
    objectCount: 0,
    canUndo: false,
    backgroundColor: '#1a1a2e',
  })

  /** 更新画布状态快照 */
  const updateState = useCallback(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    const objects = canvas.getObjects()
    setState({
      objectCount: objects.length,
      canUndo: objects.length > 0,
      backgroundColor: (canvas.backgroundColor as string) ?? '#1a1a2e',
    })
  }, [])

  /** 初始化 canvas（绑定到 DOM 元素后调用一次） */
  const initCanvas = useCallback(async (canvasEl: HTMLCanvasElement) => {
    if (fabricRef.current) {
      // 已初始化过了
      return
    }

    canvasRef.current = canvasEl

    try {
      const fabric = await loadFabric()
      fabricApiRef.current = fabric

      const canvas = new fabric.Canvas(canvasEl, {
        width: 800,
        height: 600,
        backgroundColor: '#1a1a2e',
        selection: false,       // 禁用框选（纯语音控制，不需要）
        preserveObjectStacking: true,
        renderOnAddRemove: true,
      })

      fabricRef.current = canvas
      setIsReady(true)
      updateState()

      // 监听对象变化更新状态
      canvas.on('object:added', updateState)
      canvas.on('object:removed', updateState)

      console.log('[useCanvas] Fabric.js canvas 已初始化')
    } catch (err) {
      console.error('[useCanvas] 初始化失败:', err)
    }
  }, [updateState])

  /** 清理 canvas */
  const disposeCanvas = useCallback(() => {
    const canvas = fabricRef.current
    if (canvas) {
      canvas.off('object:added', updateState)
      canvas.off('object:removed', updateState)
      canvas.dispose()
      fabricRef.current = null
      setIsReady(false)
    }
  }, [updateState])

  /** 执行一组绘图指令（支持自动清除 + 批量渲染优化） */
  const execCommands = useCallback(async (
    commands: DrawingCommand[],
    opts?: { autoClear?: boolean }
  ): Promise<string[]> => {
    const canvas = fabricRef.current
    const fabric = fabricApiRef.current
    if (!canvas || !fabric) {
      return ['Canvas 尚未初始化']
    }
    const results = executeCommands(canvas, commands, fabric, { autoClear: opts?.autoClear })
    updateState()
    return results
  }, [updateState])

  /** 撤销上一步 */
  const undo = useCallback(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    const objects = canvas.getObjects()
    if (objects.length > 0) {
      canvas.remove(objects[objects.length - 1]!)
      canvas.renderAll()
      updateState()
    }
  }, [updateState])

  /** 清空画布 */
  const clear = useCallback(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    canvas.clear()
    canvas.backgroundColor = '#1a1a2e'
    canvas.renderAll()
    updateState()
  }, [updateState])

  /** 设置背景色 */
  const setBackground = useCallback((color: string) => {
    const canvas = fabricRef.current
    if (!canvas) return
    canvas.backgroundColor = color
    canvas.renderAll()
    updateState()
  }, [updateState])

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      disposeCanvas()
    }
  }, [disposeCanvas])

  return {
    // ref 挂到 <canvas> 元素上
    canvasRef,
    // 在 canvas 元素挂载后调用 initCanvas(el)
    initCanvas,
    // 画布是否就绪
    isReady,
    // 画布状态（对象数量、是否可撤销等）
    canvasState: state,
    // 操作
    execCommands,
    undo,
    clear,
    setBackground,
  }
}
