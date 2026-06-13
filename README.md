# AI 语音绘图工具

> 纯语音控制的绘图应用 — 用户不能使用鼠标或键盘，仅通过语音指令完成绘图创作。
> 比赛作品，所选议题：**纯语音控制绘图工具**。

## 🎬 Demo 视频

> 待录制：完成全部功能后上传至 B 站并在此处添加链接。

## ✨ 核心功能

| 功能 | 说明 | 状态 |
|------|------|------|
| 🎤 语音识别 | 基于 Web Speech API，支持中文（zh-CN），按住说话松开识别 | ✅ 已实现 |
| 🔑 关键词匹配 | 颜色+形状+位置+大小关键词提取，零网络延迟快速通道 | ✅ 已实现 |
| 🤖 AI 语义解析 | DeepSeek LLM 复杂指令拆解（如"画一座房子"→矩形+三角形） | ✅ 已实现 |
| 🎨 画布绘图 | Fabric.js 渲染引擎，支持圆/矩形/直线/三角形 | ✅ 已实现 |
| ↩️ 撤销/清空 | 语音指令"撤销"/"清空画布" | ✅ 已实现 |
| 🗣️ 语音反馈 | TTS 语音播报，确认每次操作 | ✅ 已实现 |
| 🏠 复杂对象 | 房子、树、太阳、花朵、雪人等语义对象自动拆解 | ✅ 已实现 |
| 📋 指令日志 | 实时显示识别文本和执行指令 | ✅ 已实现 |

## 🧱 技术栈与依赖

### 原创部分
- `src/types/commands.ts` — 统一的 DrawingCommand 指令协议
- `src/services/keywordMatcher.ts` — 中文语音关键词提取与匹配引擎
- `src/services/llmParser.ts` — DeepSeek API 复杂指令解析器
- `src/utils/drawCommands.ts` — 结构化指令 → Fabric.js 图形渲染器
- `src/hooks/useSpeechRecognition.ts` — Web Speech API 封装 Hook
- `src/hooks/useCommandParser.ts` — 双通道指令路由器（关键词 | LLM）
- `src/hooks/useCanvas.ts` — Fabric.js 画布生命周期管理
- `src/constants/prompts.ts` — DeepSeek System Prompt（中文语音→绘图指令）

### 第三方依赖
| 依赖 | 版本 | 用途 |
|------|------|------|
| react | ^18.3.1 | 前端框架 |
| react-dom | ^18.3.1 | React DOM 渲染 |
| fabric | ^6.9.0 | Canvas 2D 绘图引擎（对象模型、撤销等） |
| typescript | ~5.6.2 | 类型系统 |
| vite | ^6.0.0 | 构建工具 |
| @vitejs/plugin-react | ^4.3.4 | Vite React 插件 |

## 🚀 本地运行

```bash
# 1. 克隆仓库
git clone https://gitee.com/jgyyds666666/ai-voice-drawing-tool.git
cd ai-voice-drawing-tool

# 2. 安装依赖
npm install

# 3. （可选）配置 DeepSeek API Key — 用于复杂指令解析
cp .env.example .env
# 编辑 .env 文件，填入你的 DeepSeek API Key（在 https://platform.deepseek.com/api_keys 获取）
# 如果不配置 API Key，简单指令（如"画一个红色的圆"）仍可正常工作，
# 但复杂指令（如"画一座房子"）将无法解析。

# 4. 启动开发服务器
npm run dev

# 5. 用 Chrome/Edge 浏览器打开 http://localhost:5173
#    （需要 Chrome/Edge，因为 Web Speech API 仅这些浏览器支持良好）
```

## 📁 项目结构

```
ai-voice-drawing-tool/
├── index.html                         # 入口 HTML (lang=zh-CN)
├── package.json                       # 依赖与脚本
├── vite.config.ts                     # Vite 构建配置
├── tsconfig.json                      # TypeScript 严格模式配置
├── .env.example                       # API Key 模板（不可提交）
├── README.md                          # 本文件
├── src/
│   ├── main.tsx                       # React 入口
│   ├── App.tsx                        # 应用根组件
│   ├── App.css                        # 全局样式
│   ├── types/
│   │   └── commands.ts                # 绘图指令类型定义 + 常量映射
│   ├── services/
│   │   ├── keywordMatcher.ts          # 关键词匹配器（快速通道）
│   │   └── llmParser.ts              # DeepSeek LLM 解析器
│   ├── hooks/
│   │   ├── useCanvas.ts              # Fabric.js 画布管理
│   │   ├── useSpeechRecognition.ts   # 语音识别（Web Speech API）
│   │   └── useCommandParser.ts       # 指令路由器（关键词→LLM）
│   ├── components/                    # UI 组件（待实现）
│   ├── utils/
│   │   └── drawCommands.ts           # DrawingCommand → Fabric.js 渲染
│   └── constants/
│       └── prompts.ts                # DeepSeek System Prompt
└── docs/
    └── design-doc.md                  # 比赛设计文档（待撰写）
```

## 👤 成员

| 成员 | 负责模块 |
|------|---------|
| jgyyds666666 | 全部（单人） |

## 📜 议题与原创性声明

本项目针对 **纯语音控制绘图工具** 议题，由参赛者在比赛开发周期内自主完成。所有第三方依赖已在上方列明。

## 📄 许可证

MIT
