# QingLan Assistant

一个 Chrome 浏览器插件，用于 QINGLINE 在线考试平台自动搜题答题。支持接入任意 OpenAI 兼容格式的 LLM 服务商（阿里百炼、DeepSeek、OpenAI 等），自动解析题目、搜索答案、选择选项并导航下一题。

## 功能特性

- **全自动答题** — 一键开始，自动逐题解析、搜答案、选择、跳转
- **多服务商支持** — 兼容 OpenAI API 格式，支持阿里百炼（通义千问）、DeepSeek、Moonshot 等
- **智能缓存** — 相同题目不重复调用 API，节省费用
- **跳过已答题目** — 自动检测已作答的题目，直接跳过
- **实时日志** — 浮动面板显示每一步操作日志，进度一目了然
- **可拖拽面板** — 浮动窗口支持拖拽移动、最小化
- **可配置** — 支持自定义 API Key、模型、Base URL、答题延迟

## 安装

1. 克隆仓库

```bash
git clone https://github.com/ArtLjn/qinglan-assistant.git
```

2. 打开 Chrome，访问 `chrome://extensions/`
3. 开启右上角 **开发者模式**
4. 点击 **加载已解压的扩展程序**，选择项目文件夹
5. 插件安装完成

## 使用

### 1. 配置 API

点击浏览器工具栏的插件图标，在弹出面板中填写：

| 配置项 | 说明 | 示例 |
|--------|------|------|
| API Key | LLM 服务的密钥 | `sk-xxx` |
| 模型 | 模型名称 | `qwen-plus` |
| Base URL | API 服务地址 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| 每题延迟 | 答题间隔时间 | `1.0s` |

点击 **保存设置**。

### 2. 开始答题

1. 打开 QINGLINE 考试页面
2. 页面右下角出现浮动控制面板
3. 点击 **开始答题**
4. 插件自动运行，日志实时显示进度
5. 随时点击 **停止** 中断

### 推荐服务商配置

<details>
<summary>阿里百炼（通义千问）</summary>

- API Key: 在 [阿里云百炼控制台](https://bailian.console.aliyun.com/) 获取
- 模型: `qwen-plus`
- Base URL: `https://dashscope.aliyuncs.com/compatible-mode/v1`

</details>

<details>
<summary>DeepSeek</summary>

- API Key: 在 [DeepSeek 开放平台](https://platform.deepseek.com/) 获取
- 模型: `deepseek-chat`
- Base URL: `https://api.deepseek.com/v1`

</details>

<details>
<summary>OpenAI</summary>

- API Key: 在 [OpenAI](https://platform.openai.com/) 获取
- 模型: `gpt-4o-mini`
- Base URL: `https://api.openai.com/v1`

</details>

## 项目结构

```
qinglan-assistant/
├── manifest.json              # Chrome Extension 配置（Manifest V3）
├── background/
│   └── background.js          # Service Worker，LLM API 调用 + 答案缓存
├── content/
│   ├── content.js             # 页面注入脚本，题目解析 + 答题 + 导航
│   └── content.css            # 浮动控制面板样式
├── popup/
│   ├── popup.html             # 设置界面
│   ├── popup.js               # 设置逻辑
│   └── popup.css              # 设置样式
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

## 工作原理

```
┌─────────────┐     sendMessage      ┌────────────────────┐     fetch      ┌───────────┐
│ Content     │ ──────────────────> │ Background         │ ─────────────> │ LLM API   │
│ Script      │                     │ Service Worker     │                │ (百炼等)   │
│             │ <────────────────── │                    │ <───────────── │           │
│ - 解析题目   │     sendResponse    │ - 调用 API         │    JSON        │           │
│ - 选择答案   │                     │ - 答案缓存         │                │           │
│ - 导航跳转   │                     │ - 重试机制         │                │           │
└─────────────┘                     └────────────────────┘                └───────────┘
```

1. **Content Script** 注入页面，解析 `.stem` 获取题目文本、`.sec_item` 获取选项
2. 通过 `chrome.runtime.sendMessage` 发送给 Background
3. **Background** 调用 LLM API，解析返回的答案字母（A/B/C/D）
4. Content Script 点击对应的 `input[type="radio"]` 完成选择
5. 点击"下一题"按钮导航，等待新题目加载后重复

## 技术栈

- Chrome Extension Manifest V3
- Vanilla JavaScript（无框架依赖）
- OpenAI Compatible API
- Chrome Storage API

## License

MIT
