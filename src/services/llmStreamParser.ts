// ============================================================
// 流式 LLM 解析器 — 边接收 token 边解析 JSON 指令边绘图
// 使用 SSE (Server-Sent Events) 流式响应
// 支持阿里云 DashScope + DeepSeek 两个提供商
// ============================================================

import type { DrawingCommand } from '../types/commands'
import { SYSTEM_PROMPT } from '../constants/prompts'
import { getActiveProvider, getActiveProviderConfig } from './llmParser'

/** 流式解析回调 */
export interface StreamCallbacks {
  /** 每当解析出一条完整指令时立即回调（用于增量绘图） */
  onCommand: (command: DrawingCommand) => void
  /** 所有指令解析完成 */
  onDone: (allCommands: DrawingCommand[]) => void
  /** 解析出错 */
  onError: (error: string) => void
}

/**
 * 从部分 JSON 文本中提取完整的 JSON 对象
 * 正确处理字符串内的花括号和转义字符
 *
 * @returns { objects: 完整 JSON 对象字符串[], remaining: 剩余不完整文本 }
 */
function extractCompleteObjects(buffer: string): { objects: string[]; remaining: string } {
  const objects: string[] = []
  let depth = 0
  let start = -1
  let inString = false
  let escape = false

  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i]!

    if (escape) {
      escape = false
      continue
    }

    if (ch === '\\' && inString) {
      escape = true
      continue
    }

    if (ch === '"') {
      inString = !inString
      continue
    }

    if (inString) continue

    if (ch === '{') {
      if (depth === 0) start = i
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0 && start >= 0) {
        objects.push(buffer.slice(start, i + 1))
        start = -1
      }
    }
  }

  const remaining = start >= 0 ? buffer.slice(start) : ''
  return { objects, remaining }
}

/**
 * 清理和验证单个指令（与 llmParser.ts 中 cleanCommand 逻辑一致）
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

/**
 * 流式调用 LLM 解析语音输入，边接收边解析边回调
 *
 * 核心流程：
 * 1. 用 fetch + ReadableStream 读取 SSE 响应
 * 2. 每收到一个 token 就累积到文本缓冲区
 * 3. 尝试从缓冲区提取完整的 JSON 对象
 * 4. 每提取出一个完整对象就立即回调 onCommand
 * 5. 流结束后回调 onDone
 */
export async function streamParseWithLLM(
  text: string,
  callbacks: StreamCallbacks,
): Promise<void> {
  const provider = getActiveProvider()
  const config = getActiveProviderConfig()

  if (!provider || !config) {
    callbacks.onError('未配置任何 AI API Key')
    return
  }

  // 获取 API Key
  const { getRuntimeApiKey } = await import('./llmParser')
  const apiKey = getRuntimeApiKey(provider)

  if (!apiKey) {
    callbacks.onError('API Key 为空')
    return
  }

  const allCommands: DrawingCommand[] = []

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
        temperature: 0.1,
        max_tokens: 1024,
        stream: true,
        stream_options: { include_usage: false },
      }),
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'Unknown')
      callbacks.onError(`${config.label} API 请求失败 (${response.status})：${errorBody.substring(0, 100)}`)
      return
    }

    const reader = response.body?.getReader()
    if (!reader) {
      callbacks.onError('无法读取响应流')
      return
    }

    const decoder = new TextDecoder()
    let sseBuffer = ''   // SSE 行缓冲区
    let textBuffer = ''  // 累积的 JSON 文本

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      sseBuffer += decoder.decode(value, { stream: true })

      // 按行分割 SSE 事件
      const lines = sseBuffer.split('\n')
      // 最后一行可能不完整，保留到下次
      sseBuffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue

        const data = trimmed.slice(5).trim()
        if (data === '[DONE]') {
          continue
        }

        // 解析 SSE data JSON
        try {
          const parsed = JSON.parse(data)
          const content: string | undefined = parsed.choices?.[0]?.delta?.content
          if (!content) continue

          textBuffer += content

          // 尝试从累积文本中提取完整的 JSON 对象
          const { objects, remaining } = extractCompleteObjects(textBuffer)
          textBuffer = remaining

          for (const objStr of objects) {
            try {
              const parsedObj = JSON.parse(objStr)
              const cmd = cleanCommand(parsedObj as Record<string, unknown>)
              if (cmd) {
                allCommands.push(cmd)
                callbacks.onCommand(cmd)  // 🔥 立即回调，触发增量绘图
              }
            } catch {
              // JSON 解析失败（如 `{"]}` 这类边界情况），跳过
              console.warn('[llmStreamParser] 跳过无法解析的对象片段:', objStr.substring(0, 60))
            }
          }
        } catch {
          // SSE data 行 JSON 解析失败，跳过（可能是格式问题）
        }
      }
    }

    // 处理 SSE 缓冲区中剩余的文本
    if (sseBuffer.trim()) {
      // 尝试从最后的不完整行提取
      const dataMatch = sseBuffer.match(/^data:\s*(.+)$/m)
      if (dataMatch?.[1] && dataMatch[1] !== '[DONE]') {
        try {
          const parsed = JSON.parse(dataMatch[1])
          const content: string | undefined = parsed.choices?.[0]?.delta?.content
          if (content) {
            textBuffer += content
            const { objects } = extractCompleteObjects(textBuffer)
            for (const objStr of objects) {
              try {
                const parsedObj = JSON.parse(objStr)
                const cmd = cleanCommand(parsedObj as Record<string, unknown>)
                if (cmd) {
                  allCommands.push(cmd)
                  callbacks.onCommand(cmd)
                }
              } catch { /* skip */ }
            }
          }
        } catch { /* skip */ }
      }
    }

    if (allCommands.length === 0) {
      callbacks.onError('LLM 响应中没有有效绘图指令')
    } else {
      callbacks.onDone(allCommands)
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    callbacks.onError(`流式解析异常：${msg}`)
  }
}
