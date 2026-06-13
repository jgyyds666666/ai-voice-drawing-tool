// ============================================================
// 关键词匹配器 — 简单指令的快速通道（零网络延迟）
// 匹配失败时返回 success=false，由调用方 fallback 到 DeepSeek
// ============================================================

import type { DrawingCommand, ParseResult, ShapeType } from '../types/commands'
import {
  COLOR_MAP,
  POSITION_MAP,
  SIZE_MAP,
  DEFAULT_DRAW_PARAMS,
} from '../types/commands'

// ---- 关键词词库 ----

/** 形状关键词 → ShapeType（越具体的模式越靠前，避免被通用模式抢先匹配） */
const SHAPE_PATTERNS: [RegExp, ShapeType][] = [
  [/椭?圆(?:形)?/, 'ellipse'],                       // "椭圆" must come before circle's "圆"
  [/五角星|星星|星形|五芒星/, 'star'],
  [/(\d)边(?:形)?|多边(?:形)?|六边(?:形)?|五边(?:形)?|七边(?:形)?|八边(?:形)?/, 'polygon'],
  [/文字|写(?:一段|一些|个)?|输入.*文字?/, 'text'],
  [/路径|心形|月亮|箭头/, 'path'],
  [/圆(?:形)?|圈|圆圈/, 'circle'],
  [/矩形|长方形/, 'rectangle'],
  [/线(?:\s*条)?|直线/, 'line'],
  [/三角(?:形)?/, 'triangle'],
]

/** 画布操作关键词 */
const CANVAS_CLEAR = ['清除', '清空', '清除画布', '清空画布', '删除所有', '全部删除', '擦掉']
const CANVAS_UNDO = ['撤销', '撤回', '回退', '返回上一步', '上一步', '取消']
const CANVAS_BG = ['背景', '背景色', '背景颜色', '设置背景']

/** 获取所有颜色 key 供正则使用 */
const COLOR_KEYS = Object.keys(COLOR_MAP).sort((a, b) => b.length - a.length)

/** 获取所有位置 key */
const POSITION_KEYS = Object.keys(POSITION_MAP).sort((a, b) => b.length - a.length)

/** 获取所有大小 key */
const SIZE_KEYS = Object.keys(SIZE_MAP).sort((a, b) => b.length - a.length)

// ---- 工具函数 ----

/** 从文本中提取第一个匹配的关键词 */
function extractOne(text: string, keywords: string[]): string | null {
  for (const kw of keywords) {
    if (text.includes(kw)) return kw
  }
  return null
}

/** 从文本中提取颜色关键词 → hex */
function extractColor(text: string): string | null {
  const key = extractOne(text, COLOR_KEYS)
  return key ? COLOR_MAP[key] ?? null : null
}

/** 从文本中提取位置关键词 → 坐标 */
function extractPosition(text: string): { x: number; y: number } | null {
  const key = extractOne(text, POSITION_KEYS)
  return key ? POSITION_MAP[key] ?? null : null
}

/** 从文本中提取大小关键词 → 缩放因子 */
function extractSize(text: string): number {
  const key = extractOne(text, SIZE_KEYS)
  return key ? SIZE_MAP[key] ?? 1.0 : 1.0
}

/** 从文本中提取形状类型 */
function extractShape(text: string): ShapeType | null {
  for (const [pattern, shape] of SHAPE_PATTERNS) {
    if (pattern.test(text)) return shape
  }
  return null
}

/** 从文本中提取数字（用于自定义大小如 "半径50"） */
function extractNumber(text: string): number | null {
  const match = text.match(/(\d+)/)
  return match ? parseInt(match[1]!, 10) : null
}

// ---- 匹配函数 ----

/**
 * 尝试用关键词匹配解析语音输入
 * @param text 语音识别文本
 * @returns ParseResult — success=true 表示匹配成功，走快速通道
 */
export function matchKeywords(text: string): ParseResult {
  const trimmed = text.trim()
  if (!trimmed) {
    return { success: false, commands: [], message: '空输入', source: 'keyword' }
  }

  // ----- 0. 复合对象指令（零延迟快速通道，避免 LLM 调用） -----

  const customColor = extractColor(trimmed)
  const customSizeFactor = extractSize(trimmed)

  /** 对复合对象指令应用用户指定的颜色/大小覆盖 */
  function applyCompositeCustom(commands: DrawingCommand[]): DrawingCommand[] {
    if (!customColor && customSizeFactor === 1.0) return commands
    return commands.map(cmd => {
      if (cmd.action !== 'draw') return cmd
      const p = cmd.params
      if (customColor) p.color = customColor
      if (customSizeFactor !== 1.0) {
        const scale = customSizeFactor
        if (p.radius !== undefined) p.radius = Math.round(p.radius * scale)
        if (p.width !== undefined) p.width = Math.round(p.width * scale)
        if (p.height !== undefined) p.height = Math.round(p.height * scale)
        if (p.size !== undefined) p.size = Math.round(p.size * scale)
        if (p.outerRadius !== undefined) p.outerRadius = Math.round(p.outerRadius * scale)
        if (p.x2 !== undefined && p.x !== undefined) {
          const dx = p.x2 - p.x
          p.x2 = p.x + Math.round(dx * scale)
        }
        if (p.y2 !== undefined && p.y !== undefined) {
          const dy = p.y2 - p.y
          p.y2 = p.y + Math.round(dy * scale)
        }
      }
      return cmd
    })
  }

  // House: rectangle body + triangle roof
  if (/房子|房屋|小屋/.test(trimmed)) {
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'rectangle', params: { color: '#886644', x: 350, y: 280, width: 100, height: 80, strokeWidth: 2 } },
        { action: 'draw', target: 'triangle', params: { color: '#ff4444', x: 400, y: 240, size: 120, strokeWidth: 2 } },
      ]),
      message: `关键词匹配：房子 → 矩形+三角形`,
      source: 'keyword',
    }
  }

  // Tree: rectangle trunk + circle canopy
  if (/树[木林]?|树木/.test(trimmed)) {
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'rectangle', params: { color: '#886644', x: 385, y: 350, width: 30, height: 80, strokeWidth: 2 } },
        { action: 'draw', target: 'circle', params: { color: '#44cc44', x: 400, y: 300, radius: 60, strokeWidth: 2 } },
      ]),
      message: `关键词匹配：树 → 矩形+圆形`,
      source: 'keyword',
    }
  }

  // Sun: circle + 4 rays
  if (/太阳|阳光/.test(trimmed)) {
    const sunColor = customColor ?? '#ffdd44'
    const scale = customSizeFactor
    const r = Math.round(50 * scale)
    const innerR = Math.round(60 * scale)
    const outerR = Math.round(70 * scale)
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'circle', params: { color: sunColor, x: 400, y: 300, radius: r, strokeWidth: 2 } },
        { action: 'draw', target: 'line', params: { color: sunColor, x: 400, y: 300 - innerR, x2: 400, y2: 300 - outerR, strokeWidth: 2 } },
        { action: 'draw', target: 'line', params: { color: sunColor, x: 400, y: 300 + innerR, x2: 400, y2: 300 + outerR, strokeWidth: 2 } },
        { action: 'draw', target: 'line', params: { color: sunColor, x: 400 - innerR, y: 300, x2: 400 - outerR, y2: 300, strokeWidth: 2 } },
        { action: 'draw', target: 'line', params: { color: sunColor, x: 400 + innerR, y: 300, x2: 400 + outerR, y2: 300, strokeWidth: 2 } },
      ]),
      message: `关键词匹配：太阳 → 圆形+光芒`,
      source: 'keyword',
    }
  }

  // Flower: center + 5 petals
  if (/花[朵]?|花朵|小花/.test(trimmed)) {
    const petalColor = customColor ?? '#ff88cc'
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'circle', params: { color: '#ffdd44', x: 400, y: 300, radius: 15, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: petalColor, x: 400, y: 258, radius: 20, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: petalColor, x: 400, y: 342, radius: 20, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: petalColor, x: 358, y: 300, radius: 20, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: petalColor, x: 442, y: 300, radius: 20, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: petalColor, x: 370, y: 265, radius: 20, strokeWidth: 1 } },
      ]),
      message: `关键词匹配：花朵 → 6个圆形`,
      source: 'keyword',
    }
  }

  // Snowman: 2 stacked circles
  if (/雪人/.test(trimmed)) {
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'circle', params: { color: '#ffffff', x: 400, y: 340, radius: 45, strokeWidth: 1 } },
        { action: 'draw', target: 'circle', params: { color: '#ffffff', x: 400, y: 265, radius: 33, strokeWidth: 1 } },
      ]),
      message: `关键词匹配：雪人 → 2个圆形`,
      source: 'keyword',
    }
  }

  // Smiley face: circle face + 2 eyes + mouth
  if (/笑脸|表情|微笑|笑脸/.test(trimmed)) {
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'circle', params: { color: '#ffdd44', x: 400, y: 300, radius: 60, strokeWidth: 2 } },
        { action: 'draw', target: 'circle', params: { color: '#333333', x: 375, y: 280, radius: 5, strokeWidth: 0 } },
        { action: 'draw', target: 'circle', params: { color: '#333333', x: 425, y: 280, radius: 5, strokeWidth: 0 } },
        { action: 'draw', target: 'line', params: { color: '#333333', x: 375, y: 318, x2: 425, y2: 318, strokeWidth: 2 } },
      ]),
      message: `关键词匹配：笑脸 → 圆形+眼睛+嘴巴`,
      source: 'keyword',
    }
  }

  // Cloud: overlapping circles
  if (/云[朵]?|云朵|白云/.test(trimmed)) {
    const cloudColor = customColor ?? '#ffffff'
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'circle', params: { color: cloudColor, x: 370, y: 280, radius: 30, strokeWidth: 0 } },
        { action: 'draw', target: 'circle', params: { color: cloudColor, x: 415, y: 268, radius: 40, strokeWidth: 0 } },
        { action: 'draw', target: 'circle', params: { color: cloudColor, x: 460, y: 280, radius: 28, strokeWidth: 0 } },
        { action: 'draw', target: 'circle', params: { color: cloudColor, x: 395, y: 258, radius: 35, strokeWidth: 0 } },
      ]),
      message: `关键词匹配：云朵 → 4个圆形`,
      source: 'keyword',
    }
  }

  // Flag: pole line + flag rectangle
  if (/旗[子帜]?|旗帜/.test(trimmed)) {
    const flagColor = customColor ?? '#ff4444'
    return {
      success: true,
      commands: applyCompositeCustom([
        { action: 'draw', target: 'line', params: { color: '#888888', x: 340, y: 360, x2: 340, y2: 200, strokeWidth: 3 } },
        { action: 'draw', target: 'rectangle', params: { color: flagColor, x: 340, y: 200, width: 80, height: 55, strokeWidth: 1 } },
      ]),
      message: `关键词匹配：旗子 → 线条+矩形`,
      source: 'keyword',
    }
  }

  // ----- 1. 画布操作指令 -----

  if (CANVAS_CLEAR.some(k => trimmed.includes(k))) {
    return {
      success: true,
      commands: [{ action: 'canvas', target: 'clear' }],
      message: '关键词匹配：清除画布',
      source: 'keyword',
    }
  }

  if (CANVAS_UNDO.some(k => trimmed.includes(k))) {
    return {
      success: true,
      commands: [{ action: 'canvas', target: 'undo' }],
      message: '关键词匹配：撤销操作',
      source: 'keyword',
    }
  }

  // 检查是否有设置背景色的操作
  const bgKeyword = CANVAS_BG.find(k => trimmed.includes(k))
  if (bgKeyword) {
    const bgColor = extractColor(trimmed) ?? '#ffffff'
    return {
      success: true,
      commands: [{ action: 'canvas', target: 'setBackground', params: { color: bgColor } }],
      message: `关键词匹配：设置背景色 ${bgColor}`,
      source: 'keyword',
    }
  }

  // ----- 2. 绘制图形指令 -----

  const shape = extractShape(trimmed)
  if (!shape) {
    return {
      success: false,
      commands: [],
      message: '关键词匹配失败：未识别到形状，需 LLM 解析',
      source: 'keyword',
    }
  }

  // 提取参数，缺失的用默认值
  const color = extractColor(trimmed) ?? DEFAULT_DRAW_PARAMS.color
  const pos = extractPosition(trimmed) ?? DEFAULT_DRAW_PARAMS.position
  const sizeFactor = extractSize(trimmed)
  const baseSize = DEFAULT_DRAW_PARAMS.size
  const scaledSize = Math.round(baseSize * sizeFactor)
  const customNum = extractNumber(trimmed)

  const command: DrawingCommand = {
    action: 'draw',
    target: shape,
    params: {
      color,
      x: pos.x,
      y: pos.y,
      strokeWidth: DEFAULT_DRAW_PARAMS.strokeWidth,
    },
  }

  // 根据形状设置特定参数
  switch (shape) {
    case 'circle':
      command.params.radius = customNum ?? Math.round(scaledSize / 2)
      break
    case 'rectangle':
      command.params.width = customNum ?? scaledSize
      command.params.height = customNum ? Math.round(customNum * 0.7) : Math.round(scaledSize * 0.7)
      break
    case 'line':
      command.params.x2 = pos.x + scaledSize
      command.params.y2 = pos.y
      break
    case 'triangle':
      command.params.size = customNum ?? scaledSize
      break
    case 'ellipse':
      command.params.rx = customNum ?? Math.round(scaledSize / 2)
      command.params.ry = customNum ? Math.round(customNum * 0.7) : Math.round(scaledSize * 0.35)
      break
    case 'star':
      command.params.outerRadius = customNum ?? Math.round(scaledSize / 2)
      command.params.numPoints = 5
      break
    case 'polygon': {
      const sideMatch = trimmed.match(/([二三四五六七八]|[3-8])\s*(边(?:形)?|角(?:形)?)/)
      const digitMap: Record<string, number> = { '二': 3, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8 }
      const sideDigit = trimmed.match(/([3-8])/)
      command.params.sides = sideMatch
        ? (digitMap[sideMatch[1]!] ?? parseInt(sideMatch[1]!))
        : sideDigit
          ? parseInt(sideDigit[1]!)
          : 6
      command.params.size = customNum ?? scaledSize
      break
    }
    case 'text': {
      const textMatch = trimmed.match(/(?:写|文字|输入)(?:一段|一些|个)?[""「]?(.+)/)
      command.params.text = textMatch?.[1]?.trim() ?? trimmed
      command.params.fontSize = 24
      break
    }
    case 'path':
      // path 主要走 LLM（需要生成 SVG path 数据），关键词只做基本识别标记
      command.params.pathData = ''
      break
  }

  const shapeNames: Record<ShapeType, string> = {
    circle: '圆形',
    rectangle: '矩形',
    line: '直线',
    triangle: '三角形',
    ellipse: '椭圆',
    star: '星形',
    polygon: '多边形',
    text: '文字',
    path: '路径',
  }

  return {
    success: true,
    commands: [command],
    message: `关键词匹配：${trimmed.substring(0, 20)} → ${color} ${shapeNames[shape]}`,
    source: 'keyword',
  }
}
