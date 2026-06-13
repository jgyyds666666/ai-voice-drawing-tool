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
      return '画布已清空'
    }

    case 'undo': {
      const objects = canvas.getObjects()
      if (objects.length > 0) {
        canvas.remove(objects[objects.length - 1]!)
        return '已撤销上一步'
      }
      return '没有可撤销的操作'
    }

    case 'setBackground': {
      const color = command.params?.color ?? '#1a1a2e'
      canvas.backgroundColor = color
      return `背景色已设为 ${color}`
    }

    default:
      return `未知画布操作: ${command.target}`
  }
}

/** 计算星形顶点坐标（交替外圈/内圈） */
function calculateStarPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  numPoints: number,
): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = []
  const step = Math.PI / numPoints
  // 从顶部开始 (-PI/2)，交替外圈和内圈
  for (let i = 0; i < numPoints * 2; i++) {
    const angle = -Math.PI / 2 + i * step
    const r = i % 2 === 0 ? outerR : innerR
    points.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    })
  }
  return points
}

function executeDrawAction(
  canvas: FabricCanvas,
  command: DrawAction,
  fabric: typeof import('fabric')
): string {
  const p = command.params
  const color = p.color ?? DEFAULT_DRAW_PARAMS.color
  const strokeWidth = p.strokeWidth ?? DEFAULT_DRAW_PARAMS.strokeWidth
  const opacity = p.opacity ?? 1
  const defaultShadow = new fabric.Shadow({
    color: 'rgba(0,0,0,0.3)',
    blur: 8,
    offsetX: 3,
    offsetY: 3,
  })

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
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(circle)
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
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
        rx: 2,
        ry: 2,
      })
      canvas.add(rect)
      return `绘制矩形 (${rx},${ry}) ${width}×${height} ${color}`
    }

    case 'triangle': {
      const tx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const ty = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const size = p.size ?? DEFAULT_DRAW_PARAMS.size
      const h = size * (Math.sqrt(3) / 2) // 等边三角形高度

      const triangle = new fabric.Triangle({
        left: tx - size / 2,
        top: ty - h / 2,
        width: size,
        height: h,
        fill: color,
        stroke: '#222',
        strokeWidth,
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(triangle)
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
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(line)
      return `绘制直线 (${x1},${y1})→(${x2},${y2}) ${color}`
    }

    case 'ellipse': {
      const cx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const cy = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const rx = p.rx ?? DEFAULT_DRAW_PARAMS.size / 2
      const ry = p.ry ?? Math.round(DEFAULT_DRAW_PARAMS.size * 0.35)

      const ellipse = new fabric.Ellipse({
        left: cx - rx,
        top: cy - ry,
        rx,
        ry,
        fill: color,
        stroke: '#222',
        strokeWidth,
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(ellipse)
      return `绘制椭圆 (${cx},${cy}) rx=${rx} ry=${ry} ${color}`
    }

    case 'star': {
      const cx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const cy = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const numPoints = p.numPoints ?? 5
      const outerR = p.outerRadius ?? DEFAULT_DRAW_PARAMS.size / 2
      const innerR = p.innerRadius ?? Math.round(outerR * 0.4)

      const starPoints = calculateStarPoints(cx, cy, outerR, innerR, numPoints)
      const star = new fabric.Polygon(starPoints, {
        fill: color,
        stroke: '#222',
        strokeWidth,
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(star)
      return `绘制${numPoints}角星 (${cx},${cy}) ${color}`
    }

    case 'polygon': {
      const cx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const cy = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const sides = p.sides ?? 6
      const size = p.size ?? DEFAULT_DRAW_PARAMS.size / 2

      const pathData = fabric.util.getRegularPolygonPath(sides, size)
      const polygon = new fabric.Path(pathData, {
        left: cx,
        top: cy,
        originX: 'center',
        originY: 'center',
        fill: color,
        stroke: '#222',
        strokeWidth,
        shadow: defaultShadow,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(polygon)
      return `绘制正${sides}边形 (${cx},${cy}) ${color}`
    }

    case 'text': {
      const tx = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const ty = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const textContent = p.text ?? ''
      const fontSize = p.fontSize ?? 24
      const fontFamily = p.fontFamily ?? 'Arial'

      const textObj = new fabric.FabricText(textContent, {
        left: tx,
        top: ty,
        fontSize,
        fontFamily,
        fill: color,
        opacity,
        selectable: false,
        evented: false,
      })
      canvas.add(textObj)
      return `绘制文字 "${textContent}" at (${tx},${ty})`
    }

    case 'path': {
      const px = p.x ?? DEFAULT_DRAW_PARAMS.position.x
      const py = p.y ?? DEFAULT_DRAW_PARAMS.position.y
      const pathData = p.pathData ?? ''
      if (!pathData) return '路径数据为空，无法绘制'

      try {
        const pathObj = new fabric.Path(pathData, {
          left: px,
          top: py,
          originX: 'center',
          originY: 'center',
          fill: color,
          stroke: '#222',
          strokeWidth,
          selectable: false,
          evented: false,
        })
        canvas.add(pathObj)
        return `绘制路径 at (${px},${py}) ${color}`
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return `路径解析失败: ${msg}`
      }
    }

    default:
      return `未知图形类型: ${command.target}`
  }
}
