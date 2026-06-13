// ============================================================
// 指令日志 — 展示识别文本、解析指令、执行结果
// ============================================================

import { useRef, useEffect } from 'react'
import type { CommandLogEntry } from '../types/commands'
import './CommandLog.css'

interface CommandLogProps {
  /** 日志列表 */
  entries: CommandLogEntry[]
  /** 清空日志 */
  onClear: () => void
}

/** 格式化时间戳 */
function formatTime(ts: number): string {
  const d = new Date(ts)
  return d.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/** 指令来源标签 */
function SourceBadge({ source }: { source: CommandLogEntry['source'] }) {
  return (
    <span className={`source-badge ${source}`}>
      {source === 'keyword' ? '⚡ 关键词' : '🤖 LLM'}
    </span>
  )
}

/** 格式化单条指令描述 */
function formatCommand(cmd: CommandLogEntry['commands'][number]): string {
  if (cmd.action === 'canvas') {
    const labels: Record<string, string> = {
      clear: '清空画布',
      undo: '撤销',
      setBackground: `背景色 ${cmd.params?.color ?? '?'}`,
    }
    return labels[cmd.target] ?? cmd.target
  }
  if (cmd.action === 'draw') {
    const shapeNames: Record<string, string> = {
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
    return `${shapeNames[cmd.target] ?? cmd.target} (${cmd.params.color ?? '?'})`
  }
  return JSON.stringify(cmd)
}

export function CommandLog({ entries, onClear }: CommandLogProps) {
  const listRef = useRef<HTMLDivElement>(null)

  // 自动滚动到最新
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [entries])

  return (
    <div className="command-log">
      <div className="log-header">
        <h3>📋 指令日志</h3>
        {entries.length > 0 && (
          <button className="log-clear-btn" onClick={onClear}>
            清空
          </button>
        )}
      </div>

      <div className="log-list" ref={listRef}>
        {entries.length === 0 ? (
          <div className="log-empty">暂无指令记录，试着按住语音按钮说话吧～</div>
        ) : (
          entries.map(entry => (
            <div
              key={entry.id}
              className={`log-entry ${entry.executed ? 'success' : 'failed'}`}
            >
              <div className="log-entry-header">
                <span className="log-time">{formatTime(entry.timestamp)}</span>
                <SourceBadge source={entry.source} />
                {entry.error && (
                  <span className="log-error-tag">失败</span>
                )}
              </div>

              <div className="log-transcript">
                🎤 <em>"{entry.transcript}"</em>
              </div>

              {entry.commands.length > 0 && (
                <div className="log-commands">
                  {entry.commands.map((cmd, i) => (
                    <span key={i} className="log-cmd-item">
                      {formatCommand(cmd)}
                    </span>
                  ))}
                </div>
              )}

              {entry.error && (
                <div className="log-error">{entry.error}</div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
