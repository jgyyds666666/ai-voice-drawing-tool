// ============================================================
// 指令路由器 Hook — 双通道调度（关键词 → DeepSeek）
// 关键词匹配成功 → 零延迟；匹配失败 → fallback 到 LLM
// ============================================================

import { useState, useCallback } from 'react'
import type { DrawingCommand, CommandLogEntry, ParseResult } from '../types/commands'
import { matchKeywords } from '../services/keywordMatcher'
import { parseWithLLM, hasApiKey } from '../services/llmParser'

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
  /** 解析语音文本 → 指令列表 */
  parse: (transcript: string) => Promise<ParseResult>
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

      // 第二通道：DeepSeek LLM（复杂指令）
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
        message: '未识别到绘图指令，且未配置 DeepSeek API Key，无法解析复杂指令',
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
  const actions: CommandParserActions = { parse, addLog, clearLog }

  return [state, actions]
}
