// -------------------------------------------------
// 取得 DOM
// -------------------------------------------------
const messagesDiv = document.getElementById('messages');
const inputEl     = document.getElementById('input');

// -------------------------------------------------
// 1️⃣ 顯示訊息（不變）
// -------------------------------------------------
function addMessage(role, text) {
  const msg = document.createElement('div');
  msg.className = `message ${role}`;
  msg.innerHTML = `
    <div class="avatar"></div>
    <div class="bubble">
      <p class="text">${text}</p>
      <span class="time">${new Date().toLocaleTimeString()}</span>
    </div>`;
  messagesDiv.appendChild(msg);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// -------------------------------------------------
// 2️⃣ 取得歷史（若使用 Session 版）
// -------------------------------------------------
async function loadHistory() {
  try {
    const r = await fetch('/history');
    const history = await r.json();               // [{role:'user'|'ai', text:'…'}]
    history.forEach(item => addMessage(item.role, item.text));
  } catch (e) {
    console.error('載入歷史失敗 →', e);
  }
}

// -------------------------------------------------
// 3️⃣ 送出訊息
// -------------------------------------------------
async function sendMessage() {
  const userText = inputEl.value.trim();
  if (!userText) return;               // 空白不送

  inputEl.value = '';
  addMessage('user', userText);

  try {
    const resp = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: userText })
    });

    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`伺服器錯誤 ${resp.status}: ${err}`);
    }

    const data = await resp.json();    // {reply:"…"}
    addMessage('ai', data.reply);
  } catch (e) {
    console.error('sendMessage error →', e);
    addMessage('ai', `⚠️ ${e.message}`);
  }
}

// -------------------------------------------------
// 4️⃣ 按 Enter 送出（Shift+Enter 換行）
// -------------------------------------------------
inputEl.addEventListener('keypress', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();        // 防止換行
    sendMessage();
  }
});

// -------------------------------------------------
// 5️⃣ 頁面載入時讀取歷史
// -------------------------------------------------
window.addEventListener('load', loadHistory);
