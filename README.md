# 🎨 AI 语音绘图工具

> 纯语音控制的绘图应用 — 用户不能使用鼠标或键盘，仅通过语音指令完成绘图创作。
> 比赛作品，所选议题：**纯语音控制绘图工具**。

## 🎬 Demo 视频

> 待录制：完成全部功能后上传至 B 站并在此处添加链接。

---

## ✨ 核心功能

| 功能 | 说明 | 状态 |
|------|------|------|
| 🎤 语音识别 | 阿里云 DashScope `qwen3-asr-flash`，国内直连可用 | ✅ 已实现 |
| 🤖 AI 语义解析 | 阿里云 `qwen3.7-plus` 为主，DeepSeek 备选，多提供商自动切换 | ✅ 已实现 |
| ⚡ 关键词匹配 | 颜色+形状+位置+大小关键词提取，零网络延迟快速通道 | ✅ 已实现 |
| 🎨 画布绘图 | Fabric.js 渲染引擎，支持圆/矩形/直线/三角形 | ✅ 已实现 |
| ↩️ 撤销/清空 | 语音指令"撤销"/"清空画布" | ✅ 已实现 |
| 🗣️ 语音反馈 | TTS 语音播报，确认每次操作 | ✅ 已实现 |
| 🏠 复杂对象 | 房子、树、太阳、花朵、雪人等语义对象自动拆解 | ✅ 已实现 |
| 📋 指令日志 | 实时显示识别文本和执行指令 | ✅ 已实现 |
| ⚙️ 多 API 配置 | 页面内切换/配置阿里云及 DeepSeek API Key | ✅ 已实现 |

---

## 🧱 技术栈与依赖

### 原创部分

| 文件 | 职责 |
|------|------|
| `src/types/commands.ts` | 统一的 DrawingCommand 指令协议 |
| `src/services/keywordMatcher.ts` | 中文语音关键词提取与匹配引擎 |
| `src/services/llmParser.ts` | 多提供商 LLM 解析器（阿里云 Qwen + DeepSeek） |
| `src/services/aliyunAsr.ts` | 阿里云 DashScope 语音识别服务（MediaRecorder + base64 → OpenAI 兼容端点） |
| `src/utils/drawCommands.ts` | 结构化指令 → Fabric.js 图形渲染器 |
| `src/hooks/useSpeechRecognition.ts` | 双模语音识别 Hook（阿里云 ASR + Web Speech API 降级） |
| `src/hooks/useCommandParser.ts` | 双通道指令路由器（关键词 → LLM） |
| `src/hooks/useCanvas.ts` | Fabric.js 画布生命周期管理 |
| `src/constants/prompts.ts` | LLM System Prompt（中文语音 → 绘图指令） |
| `src/components/*.tsx` | VoiceButton / DrawingCanvas / CommandLog / StatusBar |

### 第三方依赖

| 依赖 | 版本 | 用途 |
|------|------|------|
| react | ^18.3.1 | 前端框架 |
| react-dom | ^18.3.1 | React DOM 渲染 |
| fabric | ^6.9.0 | Canvas 2D 绘图引擎（对象模型、撤销等） |
| typescript | ~5.6.2 | 类型系统 |
| vite | ^6.0.0 | 构建工具 |
| @vitejs/plugin-react | ^4.3.4 | Vite React 插件 |

---

## 🚀 本地运行

```bash
# 1. 克隆仓库
git clone https://gitee.com/jgyyds666666/ai-voice-drawing-tool.git
cd ai-voice-drawing-tool

# 2. 安装依赖
npm install

# 3. 配置阿里云 API Key（推荐，国内直连）
cp .env.example .env
# 编辑 .env 文件，填入你的阿里云 DashScope API Key
# 获取地址：https://dashscope.console.aliyun.com/apiKey
# 此 Key 同时用于语音识别 (qwen3-asr-flash) 和 LLM 解析 (qwen3.7-plus)

# 4. （可选）配置 DeepSeek API Key 作为 LLM 备选
# 编辑 .env 文件，填入 VITE_DEEPSEEK_API_KEY
# 获取地址：https://platform.deepseek.com/api_keys

# 5. 启动开发服务器
npm run dev

# 6. 用 Chrome/Edge 浏览器打开 http://localhost:5173
#    （推荐 Chrome/Edge，Web Speech API 降级方案仅这些浏览器支持）
```

> 💡 **提示**：API Key 也可在页面内配置（点击状态栏 ⚙️ 图标），页面配置优先级高于 `.env` 文件。未配置 API Key 时，简单关键词匹配仍可工作，但 AI 语义解析不可用。

---

## 📁 项目结构

```
ai-voice-drawing-tool/
├── index.html                         # 入口 HTML
├── package.json                       # 依赖与脚本
├── vite.config.ts                     # Vite 构建配置
├── tsconfig.json                      # TypeScript 严格模式配置
├── .env.example                       # API Key 模板（不可提交真实 Key）
├── .env                               # 本地 API Key（gitignore）
├── README.md                          # 本文件
├── CLAUDE.md                          # Claude Code 项目指南
├── src/
│   ├── main.tsx                       # React 入口
│   ├── App.tsx                        # 应用根组件（状态中心）
│   ├── App.css                        # 全局样式（CSS 变量 + 深色主题）
│   ├── types/
│   │   └── commands.ts                # 绘图指令类型定义 + 常量映射
│   ├── services/
│   │   ├── aliyunAsr.ts               # 阿里云 ASR 服务（qwen3-asr-flash）
│   │   ├── llmParser.ts               # 多提供商 LLM 解析器
│   │   └── keywordMatcher.ts          # 关键词匹配器（快速通道）
│   ├── hooks/
│   │   ├── useCanvas.ts               # Fabric.js 画布管理
│   │   ├── useSpeechRecognition.ts    # 双模语音识别 Hook
│   │   └── useCommandParser.ts        # 指令路由器
│   ├── components/
│   │   ├── VoiceButton.tsx             # 按住说话按钮（圆形+脉冲动画）
│   │   ├── VoiceButton.css
│   │   ├── DrawingCanvas.tsx           # 画布容器（Fabric.js 挂载）
│   │   ├── DrawingCanvas.css
│   │   ├── CommandLog.tsx              # 指令日志面板
│   │   ├── CommandLog.css
│   │   ├── StatusBar.tsx               # 状态栏 + API Key 设置面板
│   │   └── StatusBar.css
│   ├── utils/
│   │   └── drawCommands.ts             # DrawingCommand → Fabric.js 渲染
│   └── constants/
│       └── prompts.ts                  # LLM System Prompt
└── docs/
    └── design-doc.md                   # 比赛设计文档（待撰写）
```

---

## 🏗️ 架构设计

### 语音输入 → 绘图输出全链路

```
按住按钮 → MediaRecorder 录音 → Blob → base64
         → DashScope OpenAI 兼容端点 (qwen3-asr-flash)
         → 识别文本 transcript
         → 关键词匹配器尝试解析
           ├─ 简单指令（"画一个红色的圆"）→ 直接执行 ✅
           └─ 复杂指令（"在中间画一座房子"）→ LLM 解析
              → DashScope/DeepSeek API → DrawingCommand[]
         → drawCommands.ts → Fabric.js 画布渲染
         → TTS 语音反馈播报确认
         → 更新 CommandLog
```

### API 提供商架构

```
优先级：阿里云 DashScope > DeepSeek（备选）
- 阿里云 API Key 同时用于 LLM (qwen3.7-plus) 和 ASR (qwen3-asr-flash)
- DeepSeek API Key 仅用于 LLM (deepseek-chat)，作为备选方案
- 自动检测已配置的 Key，优先使用阿里云
- 页面设置面板支持运行时切换/清除 Key
```

---

## 👤 成员

| 成员 | 负责模块 |
|------|---------|
| jgyyds666666 | 全部（单人） |

---

## 📜 议题与原创性声明

本项目针对 **纯语音控制绘图工具** 议题，由参赛者在比赛开发周期内自主完成。所有第三方依赖已在上方列明。

---

## 📄 许可证

MIT
