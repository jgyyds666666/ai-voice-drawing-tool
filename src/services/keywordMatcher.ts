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

/** 形状关键词 → ShapeType */
const SHAPE_PATTERNS: [RegExp, ShapeType][] = [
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
  }

  const shapeNames: Record<ShapeType, string> = {
    circle: '圆形',
    rectangle: '矩形',
    line: '直线',
    triangle: '三角形',
  }

  return {
    success: true,
    commands: [command],
    message: `关键词匹配：${trimmed.substring(0, 20)} → ${color} ${shapeNames[shape]}`,
    source: 'keyword',
  }
}
