// Background Service Worker - 处理 OpenAI API 调用

const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'qwen-plus',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  delay: 1000
};

// 获取设置
async function getSettings() {
  const result = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(result.settings || {}) };
}

// 保存设置
async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
}

// 答案缓存（内存中，同一次插件生命周期内有效）
const answerCache = new Map();

function getCacheKey(title, options) {
  return title + '|' + options.join('|');
}

// 调用 OpenAI API 解答题目
async function solveQuestion(title, options) {
  // 检查缓存
  const cacheKey = getCacheKey(title, options);
  if (answerCache.has(cacheKey)) {
    return answerCache.get(cacheKey);
  }

  const settings = await getSettings();

  if (!settings.apiKey) {
    throw new Error('未配置 API Key，请在设置中填入');
  }

  const prompt = `你是一个精确的答题助手。根据题目和选项，给出正确答案。
只输出正确选项的字母（A/B/C/D），不要输出其他任何内容。

题目：${title}

选项：
A. ${options[0] || ''}
B. ${options[1] || ''}
C. ${options[2] || ''}
D. ${options[3] || ''}`;

  const baseUrl = settings.baseUrl.replace(/\/+$/, '');
  // 百炼等兼容 OpenAI 格式的服务，baseUrl 已包含 /v1 路径
  const url = baseUrl.includes('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;

  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify({
          model: settings.model,
          messages: [
            { role: 'system', content: '你是一个精确的答题助手。只返回答案字母（A/B/C/D），不要输出其他内容。' },
            { role: 'user', content: prompt }
          ],
          max_tokens: 10,
          temperature: 0.1
        })
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        const errMsg = errBody.error?.message || `API 请求失败: ${response.status}`;
        // 500 服务端错误，等待更久再重试
        if (response.status === 429 || response.status >= 500) {
          throw new Error(`<${response.status}> ${errMsg}`);
        }
        throw new Error(errMsg);
      }

      const data = await response.json();
      const content = data.choices[0].message.content.trim();
      const answer = content.match(/[A-D]/);

      if (!answer) {
        throw new Error(`LLM 返回格式异常: "${content}"`);
      }

      // 存入缓存
      answerCache.set(cacheKey, answer[0]);
      return answer[0];
    } catch (err) {
      if (attempt === maxRetries) {
        throw new Error(`解答失败（重试 ${maxRetries} 次）: ${err.message}`);
      }
      // 递增延迟重试: 2s → 4s → 8s
      const retryDelay = 2000 * Math.pow(2, attempt - 1);
      await new Promise(r => setTimeout(r, retryDelay));
    }
  }
}

// Service Worker 保活
chrome.alarms?.create('keepalive', { periodInMinutes: 0.4 });
chrome.alarms?.onAlarm.addListener(() => {});

// 消息监听
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'solve') {
    const cacheKey = getCacheKey(message.title, message.options);
    const cached = answerCache.get(cacheKey);
    if (cached) {
      sendResponse({ answer: cached, cached: true });
      return;
    }
    solveQuestion(message.title, message.options)
      .then(answer => sendResponse({ answer, cached: false }))
      .catch(err => sendResponse({ error: err.message }));
    return true; // 异步响应
  }

  if (message.action === 'getSettings') {
    getSettings().then(sendResponse);
    return true;
  }

  if (message.action === 'saveSettings') {
    saveSettings(message.data).then(() => sendResponse({ success: true }));
    return true;
  }
});
