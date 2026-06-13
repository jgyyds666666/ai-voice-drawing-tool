// ============================================================
// 指令路由器 Hook — 双通道调度（关键词 → DeepSeek）
// 关键词匹配成功 → 零延迟；匹配失败 → fallback 到 LLM
// ============================================================

import { useState, useCallback } from 'react'
import type { DrawingCommand, CommandLogEntry, ParseResult } from '../types/commands'
import { matchKeywords } from '../services/keywordMatcher'
import { parseWithLLM, hasApiKey } from '../services/llmParser'
import { streamParseWithLLM, type StreamCallbacks } from '../services/llmStreamParser'

let logIdCounter = 0

export interface CommandParserState {
  /** 是否正在解析中 */
  isProcessing: boolean
  /** 最近的解析结果 */
  lastResult: ParseResult | null
  /** 解析出的指令列表 */
  commands: DrawingCommand[]
  /** 执行日志 */
  log: CommandLogEntry[]
}

export interface CommandParserActions {
  /** 解析语音文本 → 指令列表（批量模式） */
  parse: (transcript: string) => Promise<ParseResult>
  /** 流式解析（关键词优先 → LLM 流式 fallback），逐指令回调 */
  parseStream: (transcript: string, callbacks: StreamCallbacks) => Promise<void>
  /** 添加一条执行日志 */
  addLog: (entry: Omit<CommandLogEntry, 'id' | 'timestamp'>) => void
  /** 清空日志 */
  clearLog: () => void
}

export function useCommandParser(): [CommandParserState, CommandParserActions] {
  const [isProcessing, setIsProcessing] = useState(false)
  const [lastResult, setLastResult] = useState<ParseResult | null>(null)
  const [commands, setCommands] = useState<DrawingCommand[]>([])
  const [log, setLog] = useState<CommandLogEntry[]>([])

  const parse = useCallback(async (transcript: string): Promise<ParseResult> => {
    const trimmed = transcript.trim()
    if (!trimmed) {
      const empty: ParseResult = {
        success: false,
        commands: [],
        message: '空输入',
        source: 'keyword',
      }
      setLastResult(empty)
      return empty
    }

    setIsProcessing(true)

    try {
      // 第一通道：关键词匹配（零延迟）
      const keywordResult = matchKeywords(trimmed)
      if (keywordResult.success) {
        setLastResult(keywordResult)
        setCommands(keywordResult.commands)
        setIsProcessing(false)
        return keywordResult
      }

      // 第二通道：LLM（批量模式）
      if (hasApiKey()) {
        const llmResult = await parseWithLLM(trimmed)
        setLastResult(llmResult)
        setCommands(llmResult.commands)
        setIsProcessing(false)
        return llmResult
      }

      // 无 API Key → 返回关键词匹配的失败结果
      const noKey: ParseResult = {
        success: false,
        commands: [],
        message: '未识别到绘图指令，且未配置 API Key，无法解析复杂指令',
        source: 'keyword',
      }
      setLastResult(noKey)
      setIsProcessing(false)
      return noKey
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const error: ParseResult = {
        success: false,
        commands: [],
        message: `解析异常: ${msg}`,
        source: 'keyword',
      }
      setLastResult(error)
      setCommands([])
      setIsProcessing(false)
      return error
    }
  }, [])

  /** 流式解析：关键词优先，miss 则走 LLM 流式逐指令回调 */
  const parseStream = useCallback(async (
    transcript: string,
    callbacks: StreamCallbacks,
  ): Promise<void> => {
    const trimmed = transcript.trim()
    if (!trimmed) {
      callbacks.onError('空输入')
      return
    }

    setIsProcessing(true)

    // 第一通道：关键词匹配（零延迟，直接批量回调）
    const keywordResult = matchKeywords(trimmed)
    if (keywordResult.success) {
      setLastResult(keywordResult)
      setCommands(keywordResult.commands)
      setIsProcessing(false)
      for (const cmd of keywordResult.commands) {
        callbacks.onCommand(cmd)
      }
      callbacks.onDone(keywordResult.commands)
      return
    }

    // 第二通道：LLM 流式解析（逐指令回调 + 逐笔绘图）
    if (hasApiKey()) {
      const collectedCommands: DrawingCommand[] = []

      await streamParseWithLLM(trimmed, {
        onCommand: (cmd) => {
          collectedCommands.push(cmd)
          callbacks.onCommand(cmd)  // 🔥 立即触发增量绘图
        },
        onDone: (allCommands) => {
          const result: ParseResult = {
            success: true,
            commands: allCommands,
            message: `LLM 流式解析成功：${trimmed.substring(0, 20)} → ${allCommands.length} 条指令`,
            source: 'llm',
          }
          setLastResult(result)
          setCommands(allCommands)
          setIsProcessing(false)
          callbacks.onDone(allCommands)
        },
        onError: (error) => {
          const result: ParseResult = {
            success: false,
            commands: [],
            message: error,
            source: 'llm',
          }
          setLastResult(result)
          setCommands([])
          setIsProcessing(false)
          callbacks.onError(error)
        },
      })
      return
    }

    // 无 API Key
    setIsProcessing(false)
    callbacks.onError('未识别到绘图指令，且未配置 API Key')
  }, [])

  const addLog = useCallback(
    (entry: Omit<CommandLogEntry, 'id' | 'timestamp'>) => {
      const full: CommandLogEntry = {
        ...entry,
        id: `log-${++logIdCounter}`,
        timestamp: Date.now(),
      }
      setLog(prev => [...prev.slice(-99), full]) // 保留最近 100 条
    },
    []
  )

  const clearLog = useCallback(() => {
    setLog([])
  }, [])

  const state: CommandParserState = { isProcessing, lastResult, commands, log }
  const actions: CommandParserActions = { parse, parseStream, addLog, clearLog }

  return [state, actions]
}
