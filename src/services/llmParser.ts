// ============================================================
// DeepSeek LLM 解析器 — 复杂语音指令的 AI 解析通道
// 当关键词匹配失败时使用，将自然语言转为 DrawingCommand[]
// ============================================================

/// <reference types="vite/client" />

import type { DrawingCommand, ParseResult } from '../types/commands'
import { SYSTEM_PROMPT } from '../constants/prompts'

/** DeepSeek API 端点（OpenAI 兼容） */
const API_URL = 'https://api.deepseek.com/v1/chat/completions'

/** localStorage key for runtime API key */
const STORAGE_KEY = 'deepseek_api_key'

/** 获取 API Key（优先运行时 → 环境变量） */
function getApiKey(): string {
  // 优先使用页面配置的 API Key（localStorage）
  if (typeof localStorage !== 'undefined') {
    const runtime = localStorage.getItem(STORAGE_KEY)
    if (runtime) return runtime
  }
  return import.meta.env.VITE_DEEPSEEK_API_KEY ?? ''
}

/** 是否配置了 API Key */
export function hasApiKey(): boolean {
  return getApiKey().length > 0
}

/** 保存运行时 API Key 到 localStorage */
export function setRuntimeApiKey(key: string): void {
  if (typeof localStorage !== 'undefined') {
    if (key) {
      localStorage.setItem(STORAGE_KEY, key)
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  }
}

/** 获取运行时 API Key（用于 UI 回显） */
export function getRuntimeApiKey(): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  }
  return ''
}

/**
 * 调用 DeepSeek API 解析语音输入
 * @param text 语音识别文本
 * @returns ParseResult
 */
export async function parseWithLLM(text: string): Promise<ParseResult> {
  const apiKey = getApiKey()

  if (!apiKey) {
    return {
      success: false,
      commands: [],
      message: 'DeepSeek API Key 未配置，请在 .env 文件中设置 VITE_DEEPSEEK_API_KEY',
      source: 'llm',
    }
  }

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
        temperature: 0.1,  // 低温度 → 更确定性的输出
        max_tokens: 2048,
      }),
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'Unknown')
      console.error('[llmParser] API 请求失败:', response.status, errorBody)
      return {
        success: false,
        commands: [],
        message: `API 请求失败 (${response.status})：${errorBody.substring(0, 100)}`,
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
      message: `LLM 解析成功：${text.substring(0, 20)} → ${validCommands.length} 条指令`,
      source: 'llm',
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[llmParser] 解析异常:', msg)
    return {
      success: false,
      commands: [],
      message: `LLM 解析异常：${msg}`,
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
    if (!['circle', 'rectangle', 'line', 'triangle'].includes(target)) return null
    const params = (typeof cmd.params === 'object' && cmd.params !== null
      ? cmd.params
      : {}) as Record<string, unknown>

    const drawCmd: DrawingCommand = {
      action: 'draw',
      target: target as 'circle' | 'rectangle' | 'line' | 'triangle',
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
      },
    }
    return drawCmd
  }

  return null
}
