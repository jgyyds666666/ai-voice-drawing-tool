// ============================================================
// LLM 解析器 — 多提供商支持（阿里云 Qwen / DeepSeek）
// 自然语言 → DrawingCommand[]，双通道调度（关键词 → LLM fallback）
// ============================================================

/// <reference types="vite/client" />

import type { DrawingCommand, ParseResult } from '../types/commands'
import { SYSTEM_PROMPT } from '../constants/prompts'

// ---- 提供商配置 ----

type LlmProvider = 'aliyun' | 'deepseek'

interface ProviderConfig {
  name: string
  label: string
  apiUrl: string
  model: string
  /** localStorage key 前缀 */
  storageKey: string
  /** 环境变量 key */
  envKey: string
}

const PROVIDERS: Record<LlmProvider, ProviderConfig> = {
  aliyun: {
    name: 'aliyun',
    label: '阿里云 qwen3.7-plus',
    apiUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    model: 'qwen3.7-plus',
    storageKey: 'aliyun_api_key',
    envKey: 'VITE_ALIYUN_API_KEY',
  },
  deepseek: {
    name: 'deepseek',
    label: 'DeepSeek',
    apiUrl: 'https://api.deepseek.com/v1/chat/completions',
    model: 'deepseek-chat',
    storageKey: 'deepseek_api_key',
    envKey: 'VITE_DEEPSEEK_API_KEY',
  },
}

// ---- 活动提供商检测 ----

/** 获取当前活动的 LLM 提供商（优先阿里云） */
export function getActiveProvider(): LlmProvider | null {
  if (getProviderApiKey('aliyun')) return 'aliyun'
  if (getProviderApiKey('deepseek')) return 'deepseek'
  return null
}

/** 获取当前活动提供商的配置 */
export function getActiveProviderConfig(): ProviderConfig | null {
  const provider = getActiveProvider()
  return provider ? PROVIDERS[provider] : null
}

/** 是否配置了任意 LLM API Key */
export function hasApiKey(): boolean {
  return getActiveProvider() !== null
}

// ---- API Key 管理 ----

/** 获取指定提供商的 API Key（优先运行时 → 环境变量） */
function getProviderApiKey(provider: LlmProvider): string {
  const config = PROVIDERS[provider]
  if (typeof localStorage !== 'undefined') {
    const runtime = localStorage.getItem(config.storageKey)
    if (runtime) return runtime
  }
  // 从 import.meta.env 读取
  const envVal = (import.meta.env as Record<string, string | undefined>)[config.envKey]
  return envVal ?? ''
}

/** 保存运行时 API Key 到 localStorage */
export function setRuntimeApiKey(provider: LlmProvider, key: string): void {
  if (typeof localStorage !== 'undefined') {
    const storageKey = PROVIDERS[provider].storageKey
    if (key) localStorage.setItem(storageKey, key)
    else localStorage.removeItem(storageKey)
  }
}

/** 获取运行时 API Key（用于 UI 回显） */
export function getRuntimeApiKey(provider: LlmProvider): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(PROVIDERS[provider].storageKey) ?? ''
  }
  return ''
}

/** 获取所有提供商的运行时 API Key（用于 StatusBar 批量检查） */
export function getAllRuntimeKeys(): Record<LlmProvider, string> {
  return {
    aliyun: getRuntimeApiKey('aliyun'),
    deepseek: getRuntimeApiKey('deepseek'),
  }
}

// ---- LLM 解析 ----

/**
 * 调用 LLM 解析语音输入（自动选择活动提供商）
 * @param text 语音识别文本
 * @returns ParseResult
 */
export async function parseWithLLM(text: string): Promise<ParseResult> {
  const provider = getActiveProvider()

  if (!provider) {
    return {
      success: false,
      commands: [],
      message: '未配置任何 AI API Key。请在 .env 中设置 VITE_ALIYUN_API_KEY 或 VITE_DEEPSEEK_API_KEY，或在页面设置面板中配置。',
      source: 'llm',
    }
  }

  const config = PROVIDERS[provider]
  const apiKey = getProviderApiKey(provider)

  try {
    const response = await fetch(config.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
        temperature: 0.1,  // 低温度 → 更确定性的输出
        max_tokens: 1024,
      }),
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'Unknown')
      console.error(`[llmParser] ${config.label} API 请求失败:`, response.status, errorBody)
      return {
        success: false,
        commands: [],
        message: `${config.label} API 请求失败 (${response.status})：${errorBody.substring(0, 100)}`,
        source: 'llm',
      }
    }

    const data = await response.json()
    const content: string = data.choices?.[0]?.message?.content ?? ''

    if (!content) {
      console.error('[llmParser] API 返回空内容', data)
      return {
        success: false,
        commands: [],
        message: 'API 返回内容为空',
        source: 'llm',
      }
    }

    // 解析 JSON — 提取可能的 JSON 数组
    const commands = extractCommands(content)
    if (!commands || commands.length === 0) {
      console.error('[llmParser] 无法从响应中解析指令:', content)
      return {
        success: false,
        commands: [],
        message: `无法解析 LLM 响应为指令：${content.substring(0, 60)}`,
        source: 'llm',
      }
    }

    // 验证并清理每个指令
    const validCommands: DrawingCommand[] = []
    for (const rawCmd of commands) {
      const cleaned = cleanCommand(rawCmd as unknown as Record<string, unknown>)
      if (cleaned) validCommands.push(cleaned)
    }

    if (validCommands.length === 0) {
      return {
        success: false,
        commands: [],
        message: 'LLM 响应中没有有效指令',
        source: 'llm',
      }
    }

    return {
      success: true,
      commands: validCommands,
      message: `${config.label} 解析成功：${text.substring(0, 20)} → ${validCommands.length} 条指令`,
      source: 'llm',
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[llmParser] ${config.label} 解析异常:`, msg)
    return {
      success: false,
      commands: [],
      message: `${config.label} 解析异常：${msg}`,
      source: 'llm',
    }
  }
}

/**
 * 从 LLM 响应文本中提取 JSON 数组
 * 处理常见的包装格式（如 markdown 代码块）
 */
function extractCommands(raw: string): DrawingCommand[] | null {
  const trimmed = raw.trim()

  // 1. 尝试直接解析
  const direct = tryParse(trimmed)
  if (direct) return direct

  // 2. 尝试提取 ````json ... ```` 或 ```` ... ```` 代码块
  const codeBlock = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlock?.[1]) {
    const parsed = tryParse(codeBlock[1])
    if (parsed) return parsed
  }

  // 3. 尝试提取第一个 [...] 数组
  const arrayMatch = trimmed.match(/\[[\s\S]*\]/)
  if (arrayMatch) {
    const parsed = tryParse(arrayMatch[0])
    if (parsed) return parsed
  }

  return null
}

/** 安全 JSON 解析 */
function tryParse(text: string): DrawingCommand[] | null {
  try {
    const trimmed = text.trim()
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as DrawingCommand[]
    }
    // 有时 LLM 返回单个对象而非数组
    if (typeof parsed === 'object' && parsed !== null && 'action' in parsed) {
      return [parsed as DrawingCommand]
    }
    return null
  } catch {
    return null
  }
}

/**
 * 清理和验证单个指令：填充缺失字段、修正类型
 */
function cleanCommand(cmd: Record<string, unknown>): DrawingCommand | null {
  if (!cmd.action || typeof cmd.action !== 'string') return null

  if (cmd.action === 'canvas') {
    const target = cmd.target as string
    if (!['clear', 'undo', 'setBackground'].includes(target)) return null
    const canvasCmd: DrawingCommand = {
      action: 'canvas',
      target: target as 'clear' | 'undo' | 'setBackground',
    }
    if (cmd.params && typeof cmd.params === 'object') {
      const p = cmd.params as Record<string, unknown>
      if (typeof p.color === 'string') {
        canvasCmd.params = { color: p.color }
      }
    }
    return canvasCmd
  }

  if (cmd.action === 'draw') {
    const target = cmd.target as string
    const VALID_SHAPES = ['circle','rectangle','line','triangle','ellipse','star','polygon','text','path']
    if (!VALID_SHAPES.includes(target)) return null
    const params = (typeof cmd.params === 'object' && cmd.params !== null
      ? cmd.params
      : {}) as Record<string, unknown>

    const drawCmd: DrawingCommand = {
      action: 'draw',
      target: target as 'circle' | 'rectangle' | 'line' | 'triangle' | 'ellipse' | 'star' | 'polygon' | 'text' | 'path',
      params: {
        color: typeof params.color === 'string' ? params.color : undefined,
        x: typeof params.x === 'number' ? params.x : undefined,
        y: typeof params.y === 'number' ? params.y : undefined,
        radius: typeof params.radius === 'number' ? params.radius : undefined,
        width: typeof params.width === 'number' ? params.width : undefined,
        height: typeof params.height === 'number' ? params.height : undefined,
        x2: typeof params.x2 === 'number' ? params.x2 : undefined,
        y2: typeof params.y2 === 'number' ? params.y2 : undefined,
        size: typeof params.size === 'number' ? params.size : undefined,
        strokeWidth: typeof params.strokeWidth === 'number' ? params.strokeWidth : 2,
        label: typeof params.label === 'string' ? params.label : undefined,
        rx: typeof params.rx === 'number' ? params.rx : undefined,
        ry: typeof params.ry === 'number' ? params.ry : undefined,
        numPoints: typeof params.numPoints === 'number' ? params.numPoints : undefined,
        outerRadius: typeof params.outerRadius === 'number' ? params.outerRadius : undefined,
        innerRadius: typeof params.innerRadius === 'number' ? params.innerRadius : undefined,
        sides: typeof params.sides === 'number' ? params.sides : undefined,
        text: typeof params.text === 'string' ? params.text : undefined,
        fontSize: typeof params.fontSize === 'number' ? params.fontSize : undefined,
        fontFamily: typeof params.fontFamily === 'string' ? params.fontFamily : undefined,
        pathData: typeof params.pathData === 'string' ? params.pathData : undefined,
        opacity: typeof params.opacity === 'number' ? params.opacity : undefined,
      },
    }
    return drawCmd
  }

  return null
}
