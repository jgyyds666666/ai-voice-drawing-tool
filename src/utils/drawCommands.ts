// ============================================================
// 绘图指令执行器 — 将 DrawingCommand[] 渲染到 Fabric.js canvas
// ============================================================

import type { Canvas as FabricCanvas } from 'fabric'
import type { DrawingCommand, DrawAction } from '../types/commands'
import { DEFAULT_DRAW_PARAMS } from '../types/commands'

/**
 * 执行单条绘图指令到指定的 Fabric.js canvas
 * @returns 执行结果说明
 */
export function executeDrawCommand(
  canvas: FabricCanvas,
  command: DrawingCommand,
  fabric: typeof import('fabric')
): string {
  if (command.action === 'canvas') {
    return executeCanvasAction(canvas, command)
  }

  if (command.action === 'draw') {
    return executeDrawAction(canvas, command as DrawAction, fabric)
  }

  return `未知指令类型`
}

/**
 * 批量执行绘图指令（支持多步骤复杂指令）
 */
export function executeCommands(
  canvas: FabricCanvas,
  commands: DrawingCommand[],
  fabric: typeof import('fabric'),
  options?: { autoClear?: boolean }
): string[] {
  // 批量执行时暂停自动渲染，避免中间态闪烁，最后统一渲染一次
  const prevRenderOnAddRemove = canvas.renderOnAddRemove
  canvas.renderOnAddRemove = false

  // 自动清除：新绘图指令前先清空画布（除非已包含 clear 操作）
  const hasClear = commands.some(c => c.action === 'canvas' && c.target === 'clear')
  const hasDraw = commands.some(c => c.action === 'draw')
  if (options?.autoClear && hasDraw && !hasClear) {
    canvas.clear()
    // 保持背景色一致
    canvas.backgroundColor = (canvas.backgroundColor as string) ?? '#1a1a2e'
  }

  const results: string[] = []
  for (const cmd of commands) {
    try {
      const result = executeDrawCommand(canvas, cmd, fabric)
      results.push(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      results.push(`执行失败: ${msg}`)
      console.error('[drawCommands] 指令执行异常:', msg, cmd)
    }
  }

  canvas.renderOnAddRemove = prevRenderOnAddRemove
  canvas.renderAll()
  return results
}

// ---- 内部实现 ----

function executeCanvasAction(
  canvas: FabricCanvas,
  command: DrawingCommand
): string {
  switch (command.target) {
    case 'clear': {
      canvas.clear()
      // 清除后重新设置背景色
      canvas.backgroundColor = DEFAULT_DRAW_PARAMS.color === '#333333'
        ? '#1a1a2e'
        : canvas.backgroundColor ?? '#1a1a2e'
      canvas.renderAll()
      return '画布已清空'
    }

    case 'undo': {
      const objects = canvas.getObjects()
      if (objects.length > 0) {
        canvas.remove(objects[objects.length - 1]!)
        canvas.renderAll()
        return '已撤销上一步'
      }
      return '没有可撤销的操作'
    }

    case 'setBackground': {
      const color = command.params?.color ?? '#1a1a2e'
      canvas.backgroundColor = color
      canvas.renderAll()
      return `背景色已设为 ${color}`
    }

    default:
      return `未知画布操作: ${command.target}`
  }
}

function executeDrawAction(
  canvas: FabricCanvas,
  command: DrawAction,
  fabric: typeof import('fabric')
): string {
  const p = command.params
  const color = p.color ?? DEFAULT_DRAW_PARAMS.color
  const strokeWidth = p.strokeWidth ?? DEFAULT_DRAW_PARAMS.strokeWidth

  switch (command.target) {
    case 'circle': {
      const cx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const cy = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const radius = p.radius ?? DEFAULT_DRAW_PARAMS.size / 2

      const circle = new fabric.Circle({
        left: cx - radius,
        top: cy - radius,
        radius,
        fill: color,
        stroke: '#222',
        strokeWidth,
        selectable: false,
        evented: false,
      })
      canvas.add(circle)
      canvas.renderAll()
      return `绘制圆形 (${cx},${cy}) r=${radius} ${color}`
    }

    case 'rectangle': {
      const rx = p.x ?? DEFAULT_DRAW_PARAMS.position.x - DEFAULT_DRAW_PARAMS.size / 2
      const ry = p.y ?? DEFAULT_DRAW_PARAMS.position.y - DEFAULT_DRAW_PARAMS.size * 0.35
      const width = p.width ?? DEFAULT_DRAW_PARAMS.size
      const height = p.height ?? Math.round(DEFAULT_DRAW_PARAMS.size * 0.7)

      const rect = new fabric.Rect({
        left: rx,
        top: ry,
        width,
        height,
        fill: color,
        stroke: '#222',
        strokeWidth,
        selectable: false,
        evented: false,
        rx: 2,
        ry: 2,
      })
      canvas.add(rect)
      canvas.renderAll()
      return `绘制矩形 (${rx},${ry}) ${width}×${height} ${color}`
    }

    case 'triangle': {
      const tx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const ty = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const size = p.size ?? DEFAULT_DRAW_PARAMS.size
      const h = size * (Math.sqrt(3) / 2) // 等边三角形高度

      const triangle = new fabric.Triangle({
        left: tx,
        top: ty - h / 2,
        width: size,
        height: h,
        fill: color,
        stroke: '#222',
        strokeWidth,
        selectable: false,
        evented: false,
      })
      canvas.add(triangle)
      canvas.renderAll()
      return `绘制三角形 (${tx},${ty}) size=${size} ${color}`
    }

    case 'line': {
      const x1 = p.x ?? DEFAULT_DRAW_PARAMS.position.x - DEFAULT_DRAW_PARAMS.size / 2
      const y1 = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const x2 = p.x2 ?? x1 + DEFAULT_DRAW_PARAMS.size
      const y2 = p.y2 ?? y1

      const line = new fabric.Line([x1, y1, x2, y2], {
        stroke: color,
        strokeWidth: Math.max(strokeWidth, 2),
        selectable: false,
        evented: false,
      })
      canvas.add(line)
      canvas.renderAll()
      return `绘制直线 (${x1},${y1})→(${x2},${y2}) ${color}`
    }

    default:
      return `未知图形类型: ${command.target}`
  }
}
