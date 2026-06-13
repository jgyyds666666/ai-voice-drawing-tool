// ============================================================
// 阿里云 DashScope 语音识别服务（paraformer-v2）
// 用于国内网络环境，替代被墙的 Web Speech API (Google)
// 流程：MediaRecorder 录音 → AudioContext 转 WAV → DashScope API
// ============================================================

/** DashScope ASR API 端点 */
const ASR_API_URL = 'https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription'

/** ASR 模型（paraformer-v2 实测可用，国内直连） */
const ASR_MODEL = 'paraformer-v2'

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
 * @returns RecorderHandle，调用 stop() 获取音频 Blob
 */
export function startRecording(): RecorderHandle {
  let mediaRecorder: MediaRecorder | null = null
  const chunks: BlobPart[] = []

  // 通过回调方式的 promise
  let resolveStop: (blob: Blob) => void
  let rejectStop: (err: Error) => void
  const stopPromise = new Promise<Blob>((resolve, reject) => {
    resolveStop = resolve
    rejectStop = reject
  })

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      // 优先使用 WAV 兼容格式，否则回退到浏览器默认
      const mimeType = getSupportedMimeType()

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 16000, // 16kbps 语音足够了
      })

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data)
        }
      }

      recorder.onstop = () => {
        // 停止所有音轨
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
      if (!mediaRecorder) {
        // recorder hasn't started yet or failed
        return stopPromise
      }
      if (mediaRecorder.state === 'recording') {
        // Request data now (before stop to capture remaining data)
        mediaRecorder.requestData()
        // Small delay to let dataavailable fire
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

/** 获取浏览器支持的 MIME 类型（优先 WAV 兼容格式） */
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
  return undefined // fallback to browser default
}

/**
 * 将音频 Blob 转换为 WAV 格式（PCM 16-bit, mono, 16kHz）
 * DashScope ASR 对 WAV 格式支持最好
 */
async function blobToWav(blob: Blob): Promise<Blob> {
  const audioContext = new AudioContext({ sampleRate: 16000 })

  try {
    const arrayBuffer = await blob.arrayBuffer()
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)

    // 重采样到 16kHz mono
    const targetSampleRate = 16000
    const offlineCtx = new OfflineAudioContext(
      1, // mono
      Math.ceil(audioBuffer.duration * targetSampleRate),
      targetSampleRate,
    )
    const source = offlineCtx.createBufferSource()
    source.buffer = audioBuffer
    source.connect(offlineCtx.destination)
    source.start()
    const rendered = await offlineCtx.startRendering()

    // 转换为 PCM 16-bit WAV
    const pcmData = rendered.getChannelData(0)
    const wavBuffer = encodeWav(pcmData, targetSampleRate)

    return new Blob([wavBuffer], { type: 'audio/wav' })
  } finally {
    audioContext.close()
  }
}

/**
 * 将 PCM float32 数据编码为 WAV 文件（16-bit PCM）
 */
function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 1
  const bitsPerSample = 16
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8
  const blockAlign = (numChannels * bitsPerSample) / 8
  const dataSize = samples.length * blockAlign
  const headerSize = 44
  const buffer = new ArrayBuffer(headerSize + dataSize)
  const view = new DataView(buffer)

  // RIFF header
  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeString(view, 8, 'WAVE')

  // fmt chunk
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bitsPerSample, true)

  // data chunk
  writeString(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  // PCM samples (float32 → int16)
  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] ?? 0
    const s = Math.max(-1, Math.min(1, sample))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true)
    offset += 2
  }

  return buffer
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}

/** ASR 响应类型 */
interface AsrResponse {
  output?: {
    task_status?: string
    results?: Array<{ transcript?: string }>
  }
  message?: string
}

/**
 * 调用 DashScope ASR API 转录音频
 * @param audioBlob 录音的音频 blob
 * @returns 识别出的文本
 */
export async function transcribeAudio(audioBlob: Blob): Promise<string> {
  const apiKey = getAliyunApiKey()
  if (!apiKey) {
    throw new Error('阿里云 API Key 未配置')
  }

  // 先转为 WAV 格式（DashScope 对 WAV 支持最好）
  let wavBlob: Blob
  try {
    wavBlob = await blobToWav(audioBlob)
  } catch (err) {
    console.warn('[aliyunAsr] WAV 转换失败，尝试直接发送原始格式:', err)
    wavBlob = audioBlob
  }

  // 构造 form-data（DashScope ASR 要求）
  const formData = new FormData()
  formData.append('model', ASR_MODEL)
  formData.append('file', wavBlob, 'recording.wav')
  formData.append('format', 'wav')
  formData.append('sample_rate', '16000')

  const response = await fetch(ASR_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      // ⚠️ 不要手动设置 Content-Type，浏览器会自动生成带 boundary 的 multipart/form-data
    },
    body: formData,
  })

  if (!response.ok) {
    const errorBody = await response.text().catch(() => 'Unknown error')
    console.error('[aliyunAsr] API 请求失败:', response.status, errorBody)
    throw new Error(`语音识别 API 请求失败 (${response.status}): ${errorBody.substring(0, 100)}`)
  }

  const data: AsrResponse = await response.json()

  if (data.output?.task_status === 'SUCCEEDED' && data.output.results?.length) {
    const transcript = data.output.results
      .map((r) => r.transcript ?? '')
      .join('')
      .trim()
    if (!transcript) {
      throw new Error('语音识别结果为空（可能没有检测到语音）')
    }
    return transcript
  }

  // 失败
  const msg = data.message ?? data.output?.task_status ?? 'Unknown error'
  console.error('[aliyunAsr] 识别失败:', data)
  throw new Error(`语音识别失败: ${msg}`)
}
