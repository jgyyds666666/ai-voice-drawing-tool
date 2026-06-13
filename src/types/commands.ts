// ============================================================
// 绘图指令类型定义
// 所有语音输入统一转换为此格式，供关键词匹配和 LLM 解析器输出
// ============================================================

/** 支持的形状类型 */
export type ShapeType =
  | 'circle' | 'rectangle' | 'line' | 'triangle'
  | 'ellipse' | 'star' | 'polygon' | 'text' | 'path'

/** 画布操作类型 */
export type CanvasOp = 'clear' | 'undo' | 'setBackground'

/** 绘制图形指令 */
export interface DrawAction {
  action: 'draw'
  target: ShapeType
  params: {
    /** 颜色（支持中文名如 "红色"、hex 如 "#ff0000"） */
    color?: string
    /** 圆心 X / 矩形左上角 X / 线起点 X / 三角形中心 X */
    x?: number
    /** 圆心 Y / 矩形左上角 Y / 线起点 Y / 三角形中心 Y */
    y?: number
    /** 圆半径 */
    radius?: number
    /** 矩形宽度 */
    width?: number
    /** 矩形高度 */
    height?: number
    /** 线终点 X */
    x2?: number
    /** 线终点 Y */
    y2?: number
    /** 三角形边长 */
    size?: number
    /** 线条粗细 */
    strokeWidth?: number
    /** 文本标签（如绘制带文字说明的图形） */
    label?: string
    /** [ellipse] 水平半径 */
    rx?: number
    /** [ellipse] 垂直半径 */
    ry?: number
    /** [star] 角的数量，默认 5 */
    numPoints?: number
    /** [star] 外半径 */
    outerRadius?: number
    /** [star] 内半径，默认 outerRadius * 0.4 */
    innerRadius?: number
    /** [polygon] 边数 (3-8) */
    sides?: number
    /** [text] 文字内容 */
    text?: string
    /** [text] 字号，默认 24 */
    fontSize?: number
    /** [text] 字体，默认 Arial */
    fontFamily?: string
    /** [path] SVG 路径数据字符串 */
    pathData?: string
    /** 透明度 0-1，默认 1（完全不透明） */
    opacity?: number
  }
}

/** 画布操作指令 */
export interface CanvasAction {
  action: 'canvas'
  target: CanvasOp
  params?: {
    /** 背景色（仅 setBackground 时有效） */
    color?: string
  }
}

/** 统一绘图指令 = 画图形 OR 操作画布 */
export type DrawingCommand = DrawAction | CanvasAction

/** 指令解析结果：一组可执行的绘图指令 */
export type CommandResult = DrawingCommand[]

/** 指令解析器返回：解析成功 → commands，解析失败 → error */
export interface ParseResult {
  /** 是否成功解析 */
  success: boolean
  /** 解析出的指令列表 */
  commands: DrawingCommand[]
  /** 解析失败时的错误描述，或匹配到的原始规则描述 */
  message: string
  /** 解析来源：keyword = 关键词匹配, llm = DeepSeek API */
  source: 'keyword' | 'llm'
}

/** 语音识别状态 */
export interface SpeechState {
  /** 当前识别到的文字 */
  transcript: string
  /** 是否正在录音 */
  isListening: boolean
  /** 是否正在处理（解析+绘图） */
  isProcessing: boolean
  /** 错误信息，null 表示正常 */
  error: string | null
}

/** 命令执行历史记录条目 */
export interface CommandLogEntry {
  /** 唯一 ID */
  id: string
  /** 识别到的原始语音文本 */
  transcript: string
  /** 解析出的指令 */
  commands: DrawingCommand[]
  /** 解析方式 */
  source: ParseResult['source']
  /** 执行时间戳 */
  timestamp: number
  /** 是否执行成功 */
  executed: boolean
  /** 失败时的错误信息 */
  error?: string
}

/** 画布状态 */
export interface CanvasState {
  /** canvas 中当前对象数量 */
  objectCount: number
  /** 是否可撤销 */
  canUndo: boolean
  /** 当前画布背景色 */
  backgroundColor: string
}

/** 颜色映射：中文颜色名 → hex（Material Design 柔和色系） */
export const COLOR_MAP: Record<string, string> = {
  '红': '#e57373', '红色': '#e57373',
  '蓝': '#64b5f6', '蓝色': '#64b5f6',
  '绿': '#81c784', '绿色': '#81c784',
  '黄': '#fff176', '黄色': '#fff176',
  '黑': '#546e7a', '黑色': '#546e7a',
  '白': '#eceff1', '白色': '#eceff1',
  '紫': '#ba68c8', '紫色': '#ba68c8',
  '橙': '#ffb74d', '橙色': '#ffb74d',
  '粉': '#f06292', '粉色': '#f06292',
  '灰': '#b0bec5', '灰色': '#b0bec5',
  '棕': '#a1887f', '棕色': '#a1887f',
}

/** 位置映射：中文位置名 → 画布坐标 (800×600 画布) */
export const POSITION_MAP: Record<string, { x: number; y: number }> = {
  '中间': { x: 400, y: 300 },
  '中央': { x: 400, y: 300 },
  '左边': { x: 150, y: 300 },
  '左': { x: 150, y: 300 },
  '右边': { x: 650, y: 300 },
  '右': { x: 650, y: 300 },
  '上面': { x: 400, y: 100 },
  '上边': { x: 400, y: 100 },
  '顶部': { x: 400, y: 100 },
  '下面': { x: 400, y: 500 },
  '下边': { x: 400, y: 500 },
  '底部': { x: 400, y: 500 },
  '左上': { x: 150, y: 100 },
  '右上': { x: 650, y: 100 },
  '左下': { x: 150, y: 500 },
  '右下': { x: 650, y: 500 },
}

/** 大小映射：中文大小名 → 缩放因子 */
export const SIZE_MAP: Record<string, number> = {
  '大': 1.5,
  '很大': 2.0,
  '特大': 2.5,
  '小': 0.5,
  '很小': 0.3,
  '中': 1.0,
}

/** 默认绘制参数 */
export const DEFAULT_DRAW_PARAMS = {
  color: '#333333',
  size: 100,
  strokeWidth: 2,
  position: { x: 400, y: 300 },
} as const
