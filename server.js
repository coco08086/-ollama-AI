// =============================================================
// 1️⃣ 基本套件載入
// =============================================================
const express   = require('express');
const path      = require('path');
const fs        = require('fs');
const fetch     = require('node-fetch');   // 2.x 版
const session   = require('express-session');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

// =============================================================
// 2️⃣ Express + Session 設定
// =============================================================
const app = express();
const PORT = process.env.PORT || 3000;

app.use(session({
  secret: process.env.SESSION_SECRET || 'chat-ollama-secret',
  resave: false,
  saveUninitialized: true,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000 } // 30 天
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// =============================================================
// 3️⃣ 讀取 / 更新 prompt.md 相關函式
// =============================================================
let SYSTEM_PROMPT = '';   // 目前使用的 system prompt
function reloadSystemPrompt() {
  try {
    SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, 'prompt.md'), 'utf8').trim();
    console.log('✅ 已載入 prompt.md，長度', SYSTEM_PROMPT.length);
  } catch (e) {
    console.warn('⚠️ 無法讀取 prompt.md，使用空白');
    SYSTEM_PROMPT = '';
  }
}
reloadSystemPrompt();   // 啟動時先載入一次

// -------------------------------------------------
// GET /prompt  → 取得純文字
// -------------------------------------------------
app.get('/prompt', (req, res) => {
  res.type('text/plain').send(SYSTEM_PROMPT);
});

// -------------------------------------------------
// POST /prompt  → 更新檔案 + reload
// -------------------------------------------------
app.post('/prompt', (req, res) => {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    fs.writeFile(path.join(__dirname, 'prompt.md'), body, 'utf8', err => {
      if (err) {
        console.error('寫入 prompt.md 失敗 →', err);
        return res.status(500).json({ ok: false, msg: '寫檔失敗' });
      }
      reloadSystemPrompt();          // 立即讓新指示生效
      res.json({ ok: true });
    });
  });
});

// =============================================================
// 4️⃣ 讀寫聊天歷史（Session‑File）
// =============================================================
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

function getHistoryPath(sess) {
  const safeId = sess.id.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(DATA_DIR, `${safeId}.json`);
}
function loadHistory(sess) {
  const p = getHistoryPath(sess);
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (_) { return []; }
}
function saveHistory(sess, arr) {
  const p = getHistoryPath(sess);
  fs.writeFileSync(p, JSON.stringify(arr, null, 2), 'utf8');
}

// -------------------------------------------------
// GET /history → 讀取目前 session 的聊天歷史
// -------------------------------------------------
app.get('/history', (req, res) => {
  const history = loadHistory(req.session);
  res.json(history);
});

// -------------------------------------------------
// 5️⃣ Ollama 設定
// -------------------------------------------------
const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gpt-oss:120b-cloud';

// -------------------------------------------------
// 6️⃣ POST /chat → 加入 system prompt、呼叫 Ollama
// -------------------------------------------------
app.post('/chat', async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ reply: '訊息空白' });

  // 把使用者訊息寫入歷史（先寫入，方便日誌）
  const history = loadHistory(req.session);
  history.push({ role: 'user', text: message });

  // 組成 Ollama 所需的 messages 陣列
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT }, // ← 你的個性化指示
    { role: 'user',   content: message }
  ];

  try {
    const ollamaResp = await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages,
        temperature: 0.7,
        stream: false
      })
    });

    if (!ollamaResp.ok) {
      const errTxt = await ollamaResp.text();
      console.error('Ollama error →', errTxt);
      return res.status(500).json({ reply: 'Ollama 服務錯誤' });
    }

    const data = await ollamaResp.json();
    const reply = data.message?.content?.trim() ?? '(無回應)';

    // 把 AI 回覆寫入歷史
    history.push({ role: 'ai', text: reply });
    saveHistory(req.session, history);

    res.json({ reply });
  } catch (e) {
    console.error('Proxy error →', e);
    res.status(500).json({ reply: '伺服器錯誤，請稍後再試' });
  }
});

// -------------------------------------------------
// 7️⃣ 清除歷史（前端按「清除」時呼叫）
// -------------------------------------------------
app.post('/clear', (req, res) => {
  const p = getHistoryPath(req.session);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  res.json({ ok: true });
});

// =============================================================
// 8️⃣ 啟動 Server
// =============================================================
app.listen(PORT, () => {
  console.log(`🚀 伺服器已啟動 http://localhost:${PORT}`);
  console.log(`   Ollama → ${OLLAMA_HOST} | Model: ${OLLAMA_MODEL}`);
});
