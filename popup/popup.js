// Popup 设置界面逻辑

document.addEventListener('DOMContentLoaded', async () => {
  const apiKeyEl = document.getElementById('apiKey');
  const modelEl = document.getElementById('model');
  const baseUrlEl = document.getElementById('baseUrl');
  const delayEl = document.getElementById('delay');
  const delayValueEl = document.getElementById('delayValue');
  const saveBtn = document.getElementById('save');
  const statusEl = document.getElementById('status');

  // 加载当前设置
  const response = await chrome.runtime.sendMessage({ action: 'getSettings' });
  if (response) {
    apiKeyEl.value = response.apiKey || '';
    modelEl.value = response.model || '';
    baseUrlEl.value = response.baseUrl || 'https://api.openai.com';
    delayEl.value = response.delay || 1000;
    delayValueEl.textContent = ((response.delay || 1000) / 1000).toFixed(1);
  }

  // 延迟滑动条实时显示
  delayEl.addEventListener('input', () => {
    delayValueEl.textContent = (delayEl.value / 1000).toFixed(1);
  });

  // 保存设置
  saveBtn.addEventListener('click', async () => {
    const settings = {
      apiKey: apiKeyEl.value.trim(),
      model: modelEl.value,
      baseUrl: baseUrlEl.value.trim() || 'https://api.openai.com',
      delay: parseInt(delayEl.value)
    };

    await chrome.runtime.sendMessage({ action: 'saveSettings', data: settings });

    statusEl.textContent = '已保存';
    statusEl.className = 'success';
    setTimeout(() => {
      statusEl.textContent = '';
      statusEl.className = '';
    }, 2000);
  });
});
