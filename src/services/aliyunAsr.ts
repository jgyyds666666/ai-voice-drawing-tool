// ============================================================
// 阿里云 DashScope 语音识别服务（qwen3-asr-flash）
// 使用 OpenAI 兼容端点（与 LLM 相同端点，不同模型）
// 国内直连，替代被墙的 Web Speech API (Google)
// 流程：MediaRecorder 录音 → Blob → base64 → DashScope OpenAI 兼容 API
// 参考文档：https://help.aliyun.com/zh/model-studio/non-realtime-speech-recognition-user-guide
// ============================================================

/** DashScope OpenAI 兼容端点（LLM 和 ASR 共用） */
const ASR_API_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'

/** ASR 模型 */
const ASR_MODEL = 'qwen3-asr-flash'

/** localStorage key for runtime Aliyun API key */
const STORAGE_KEY = 'aliyun_api_key'

/** 获取 Aliyun API Key（优先运行时 → 环境变量） */
function getAliyunApiKey(): string {
  if (typeof localStorage !== 'undefined') {
    const runtime = localStorage.getItem(STORAGE_KEY)
    if (runtime) return runtime
  }
  return import.meta.env.VITE_ALIYUN_API_KEY ?? ''
}

/** 是否配置了 Aliyun API Key */
export function hasAliyunApiKey(): boolean {
  return getAliyunApiKey().length > 0
}

/** 保存运行时 Aliyun API Key 到 localStorage */
export function setRuntimeAliyunApiKey(key: string): void {
  if (typeof localStorage !== 'undefined') {
    if (key) localStorage.setItem(STORAGE_KEY, key)
    else localStorage.removeItem(STORAGE_KEY)
  }
}

/** 获取运行时 Aliyun API Key（用于 UI 回显） */
export function getRuntimeAliyunApiKey(): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  }
  return ''
}

/** MediaRecorder 实例 + 音频数据块收集 */
export interface RecorderHandle {
  stop: () => Promise<Blob>
  abort: () => void
}

/**
 * 启动录音（MediaRecorder API）
 */
export function startRecording(): RecorderHandle {
  let mediaRecorder: MediaRecorder | null = null
  const chunks: BlobPart[] = []

  let resolveStop: (blob: Blob) => void
  let rejectStop: (err: Error) => void
  const stopPromise = new Promise<Blob>((resolve, reject) => {
    resolveStop = resolve
    rejectStop = reject
  })

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      const mimeType = getSupportedMimeType()

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 16000,
      })

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data)
        }
      }

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        if (chunks.length === 0) {
          rejectStop(new Error('No audio data recorded'))
          return
        }
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' })
        resolveStop(blob)
      }

      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop())
        rejectStop(new Error('MediaRecorder error'))
      }

      recorder.start()
      mediaRecorder = recorder
    })
    .catch((err) => {
      rejectStop(err instanceof Error ? err : new Error(String(err)))
    })

  return {
    stop: async () => {
      if (!mediaRecorder) return stopPromise
      if (mediaRecorder.state === 'recording') {
        mediaRecorder.requestData()
        await new Promise(r => setTimeout(r, 50))
        mediaRecorder.stop()
      }
      return stopPromise
    },
    abort: () => {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop()
      }
    },
  }
}

/** 获取浏览器支持的 MIME 类型 */
function getSupportedMimeType(): string | undefined {
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ]
  for (const t of types) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return undefined
}

/**
 * 将 Blob 转为 base64 字符串（不含 data: 前缀）
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      // 去掉 "data:...;base64," 前缀
      const base64 = result.split(',')[1]
      if (base64) resolve(base64)
      else reject(new Error('Failed to convert blob to base64'))
    }
    reader.onerror = () => reject(new Error('FileReader error'))
    reader.readAsDataURL(blob)
  })
}

/**
 * 调用 DashScope OpenAI 兼容 API 转录音频
 *
 * 使用 qwen3-asr-flash 模型，通过 input_audio 消息类型传入 base64 音频。
 * 音频格式支持：webm/opus, mp3, wav, flac 等，最大 10MB。
 *
 * @param audioBlob 录音的音频 blob
 * @returns 识别出的文本
 */
export async function transcribeAudio(audioBlob: Blob): Promise<string> {
  const apiKey = getAliyunApiKey()
  if (!apiKey) throw new Error('阿里云 API Key 未配置')

  // Blob → base64（纯 base64，不含 data: 前缀）
  const base64Audio = await blobToBase64(audioBlob)
  const mimeType = audioBlob.type || 'audio/webm'

  // 构造请求体（OpenAI 兼容格式 + input_audio 消息类型）
  // 参考：https://help.aliyun.com/zh/model-studio/non-realtime-speech-recognition-user-guide
  const body = JSON.stringify({
    model: ASR_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'input_audio',
            input_audio: {
              data: `data:${mimeType};base64,${base64Audio}`,
            },
          },
        ],
      },
    ],
    stream: false,
    asr_options: {
      language: 'zh',        // 中文识别
      enable_itn: false,     // 不启用逆文本正则化
    },
  })

  const response = await fetch(ASR_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body,
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error')
    console.error('[aliyunAsr] API 请求失败:', response.status, errorText)

    if (response.status === 400) {
      try {
        const errJson = JSON.parse(errorText)
        if (errJson.code === 'Throttling.AllocationQuota') {
          throw new Error('阿里云 API 免费额度已用完。请在阿里云控制台关闭"仅使用免费额度"模式或充值。')
        }
        throw new Error(`语音识别失败: ${errJson.message ?? errorText.substring(0, 80)}`)
      } catch (e) {
        if (e instanceof Error && e.message !== errorText.substring(0, 80)) throw e
        throw new Error(`语音识别 API 请求失败 (${response.status}): ${errorText.substring(0, 100)}`)
      }
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('阿里云 API Key 无效或已过期，请检查更新。')
    }

    throw new Error(`语音识别 API 请求失败 (${response.status}): ${errorText.substring(0, 100)}`)
  }

  const data = await response.json()

  // 解析 OpenAI 兼容响应：choices[0].message.content 直接是识别文本
  const content = data?.choices?.[0]?.message?.content
  if (!content || typeof content !== 'string') {
    console.error('[aliyunAsr] 无法解析响应:', JSON.stringify(data).substring(0, 500))
    throw new Error('语音识别响应格式异常')
  }

  const text = content.trim()
  if (!text) {
    throw new Error('语音识别结果为空（可能没有检测到语音）')
  }

  return text
}
