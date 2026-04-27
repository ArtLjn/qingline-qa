// Content Script - QINGLINE 自动搜题答题

(function () {
  'use strict';

  // 防止重复注入
  if (window.__qinglanAssistant) return;
  window.__qinglanAssistant = true;

  let isRunning = false;
  let currentIndex = 0;
  let totalCount = 0;
  // 记录每题状态: { status: 'success'|'fail'|'skip', answer: 'A' }
  const questionResults = new Map();

  // ==================== DOM 操作工具 ====================

  // 解析当前题目
  function parseQuestion() {
    const title = document.querySelector('.stem')?.innerText.trim() || '';
    const options = [...document.querySelectorAll('.sec_item')].map(el => el.innerText.trim());
    return { title, options };
  }

  // 检测当前题是否已经作答
  function isAlreadyAnswered() {
    const radios = document.querySelectorAll('input[type="radio"]');
    for (const radio of radios) {
      if (radio.checked) return true;
    }
    return false;
  }

  // 选择选项 — 直接点击 radio（和你原始的 choose 函数一致）
  async function selectAnswer(letter) {
    const map = { A: 0, B: 1, C: 2, D: 3 };
    const index = map[letter.toUpperCase()];
    if (index === undefined) return false;

    const radios = document.querySelectorAll('input[type="radio"]');
    if (radios[index]) {
      radios[index].click();
      await new Promise(r => setTimeout(r, 500));
      return true;
    }

    return false;
  }

  // 点击下一题
  function goNext() {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.includes('下一题'));
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }

  // 检查是否还有下一题
  function hasNextButton() {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.includes('下一题'));
    return !!btn;
  }

  // 等待新题目稳定加载（轮询 .stem 直到文本变化 + 选项渲染完成）
  function waitForNewQuestion(oldTitle, maxWait = 4000) {
    return new Promise(resolve => {
      const startTime = Date.now();

      function check() {
        const stemEl = document.querySelector('.stem');
        const newTitle = stemEl?.innerText?.trim() || '';
        const hasOptions = document.querySelectorAll('.sec_item').length > 0;

        // 题目文本变化 且 选项已渲染
        if (newTitle && newTitle !== oldTitle && hasOptions) {
          resolve(true);
          return;
        }

        if (Date.now() - startTime > maxWait) {
          resolve(false);
          return;
        }

        setTimeout(check, 200);
      }

      // 先等 500ms 让页面开始切换，避免在 MathJax 渲染时误判
      setTimeout(check, 500);
    });
  }

  // ==================== 通信工具 ====================

  function sendToBackground(action, data = {}) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ action, ...data }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  // ==================== 全自动答题 ====================

  // 可中断的延迟
  function abortableDelay(ms) {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, ms);
      // 存到全局，stopAutoSolve 时可以提前 resolve
      window.__qaDelayResolve = () => { clearTimeout(timer); resolve(); };
    });
  }

  async function startAutoSolve() {
    if (isRunning) return;
    isRunning = true;

    questionResults.clear();
    currentIndex = 0;

    // 获取延迟设置（只取一次）
    const settings = await sendToBackground('getSettings');
    const delay = settings.delay || 1000;

    log('🚀 开始自动答题');
    updateFloatBtn();

    try {
      while (isRunning) {
        currentIndex++;
        updateFloatBtn();

        // 解析题目（带重试）
        let title = '';
        let options = [];

        for (let retry = 0; retry < 5; retry++) {
          if (!isRunning) break;
          const parsed = parseQuestion();
          if (parsed.title) {
            title = parsed.title;
            options = parsed.options;
            break;
          }
          await abortableDelay(500);
        }

        if (!isRunning) break;

        if (!title) {
          log(`[第${currentIndex}题] ⚠ 未识别到题目`);
          questionResults.set(currentIndex, { status: 'skip', answer: null });
          // 没有下一题按钮就结束
          if (!hasNextButton()) break;
          goNext();
          await waitForNewQuestion('');
          continue;
        }

        log(`[第${currentIndex}题] 📖 ${title.substring(0, 50)}...`);
        log(`[第${currentIndex}题] 📋 选项(${options.length}个): ${options.map((o, j) => String.fromCharCode(65 + j) + '.' + o.substring(0, 15)).join(' | ')}`);

        // 检查是否已答
        if (isAlreadyAnswered()) {
          log(`[第${currentIndex}题] ⏭ 已答过，跳过`);
          questionResults.set(currentIndex, { status: 'success', answer: '已答' });
          if (!isRunning) break;
          await abortableDelay(300);
          if (!isRunning) break;
          if (!hasNextButton()) break;
          goNext();
          await waitForNewQuestion(title);
          continue;
        }

        // 调用 LLM
        log(`[第${currentIndex}题] 🔍 正在搜索答案...`);
        const result = await sendToBackground('solve', { title, options });

        if (!isRunning) break;

        if (result.error) {
          log(`[第${currentIndex}题] ❌ 搜索失败: ${result.error}`);
          questionResults.set(currentIndex, { status: 'fail', answer: null });
          if (!hasNextButton()) break;
          goNext();
          await waitForNewQuestion(title);
          continue;
        }

        // 选择答案
        const selected = await selectAnswer(result.answer);
        const cacheTag = result.cached ? ' [缓存]' : '';
        log(`[第${currentIndex}题] ${selected ? '✅' : '❌'} AI 回答: ${result.answer}${cacheTag}${selected ? '，已选择' : '，选择失败'}`);
        questionResults.set(currentIndex, {
          status: selected ? 'success' : 'fail',
          answer: result.answer
        });

        if (!isRunning) break;

        // 等待后跳转下一题
        await abortableDelay(delay);
        if (!isRunning) break;

        if (!hasNextButton()) break;
        log(`[第${currentIndex}题] ⏭ 下一题...`);
        const oldTitle = title;
        goNext();
        await waitForNewQuestion(oldTitle);
      }

      if (isRunning) {
        log(`🎉 全部完成！共 ${totalCount} 题`);
        showSummary();
      }

      totalCount = currentIndex;
      log(`🎉 全部完成！共 ${totalCount} 题`);
      showSummary();
    } catch (err) {
      log('❌ 运行错误: ' + err.message);
    } finally {
      isRunning = false;
      totalCount = currentIndex;
      updateFloatBtn();
    }
  }

  function stopAutoSolve() {
    isRunning = false;
    // 立刻中断当前延迟
    if (window.__qaDelayResolve) {
      window.__qaDelayResolve();
      window.__qaDelayResolve = null;
    }
    updateFloatBtn();
    log('⏹ 已停止');
  }

  // 显示答题汇总
  function showSummary() {
    let success = 0, fail = 0, skip = 0;
    const failList = [];
    const skipList = [];

    questionResults.forEach((result, idx) => {
      if (result.status === 'success') success++;
      else if (result.status === 'fail') { fail++; failList.push(`${idx}(${result.answer})`); }
      else if (result.status === 'skip') { skip++; skipList.push(idx); }
    });

    // 没记录到的题也算未答
    for (let i = 1; i <= totalCount; i++) {
      if (!questionResults.has(i)) { skipList.push(i); skip++; }
    }

    log(`📊 汇总: 成功 ${success} | 失败 ${fail} | 跳过 ${skip}`);
    if (failList.length > 0) {
      log(`⚠ 选择失败: 第 ${failList.join(', ')} 题`);
    }
    if (skipList.length > 0) {
      log(`⚠ 未识别题目: 第 ${skipList.join(', ')} 题`);
    }
  }

  // ==================== 浮动 UI ====================

  function createFloatUI() {
    const container = document.createElement('div');
    container.id = 'qa-float';
    container.innerHTML = `
      <div id="qa-float-header">
        <span id="qa-float-title">QingLan Assistant</span>
        <button id="qa-float-toggle">_</button>
      </div>
      <div id="qa-float-body">
        <div id="qa-float-status">就绪</div>
        <button id="qa-float-start">开始答题</button>
        <div id="qa-float-log"></div>
      </div>
    `;
    document.body.appendChild(container);

    document.getElementById('qa-float-toggle').addEventListener('click', toggleMinimize);
    document.getElementById('qa-float-start').addEventListener('click', () => {
      if (isRunning) {
        stopAutoSolve();
      } else {
        startAutoSolve();
      }
    });

    makeDraggable(container, document.getElementById('qa-float-header'));
  }

  function toggleMinimize() {
    const body = document.getElementById('qa-float-body');
    const toggle = document.getElementById('qa-float-toggle');
    const isMinimized = body.style.display === 'none';
    body.style.display = isMinimized ? 'block' : 'none';
    toggle.textContent = isMinimized ? '_' : '□';
  }

  function updateFloatBtn() {
    const btn = document.getElementById('qa-float-start');
    const status = document.getElementById('qa-float-status');
    if (!btn) return;

    if (isRunning) {
      btn.textContent = '停止';
      btn.classList.add('running');
      status.textContent = `正在答题... ${currentIndex}/${totalCount}`;
    } else {
      btn.textContent = '开始答题';
      btn.classList.remove('running');
      if (currentIndex > 0 && currentIndex >= totalCount) {
        status.textContent = `已完成 ${totalCount}/${totalCount}`;
      } else {
        status.textContent = '就绪';
      }
    }
  }

  function log(msg) {
    const logEl = document.getElementById('qa-float-log');
    if (!logEl) return;

    const line = document.createElement('div');
    line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;

    while (logEl.children.length > 100) {
      logEl.removeChild(logEl.firstChild);
    }

    console.log('[QingLan Assistant]', msg);
  }

  function makeDraggable(el, handle) {
    let offsetX = 0, offsetY = 0, isDragging = false;

    handle.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      isDragging = true;
      offsetX = e.clientX - el.offsetLeft;
      offsetY = e.clientY - el.offsetTop;
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      el.style.left = (e.clientX - offsetX) + 'px';
      el.style.top = (e.clientY - offsetY) + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }

  // ==================== 初始化 ====================

  function init() {
    if (!document.getElementById('qa-float')) {
      createFloatUI();
      log('插件已加载');
    }
  }

  setTimeout(init, 300);
  setTimeout(init, 1000);
  setTimeout(init, 3000);
})();
