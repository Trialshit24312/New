/* Kovert Lab — private RE assistant. made by kovert7554 */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const DEFAULT_PROMPT = 'You are Kovert Lab, a private reverse-engineering and security research assistant for kovert7554, a cybersecurity professional. Be direct and technical. Explain x86/x64/ARM assembly, calling conventions, PE/ELF/Mach-O structure, packers, obfuscation, anti-debug and anti-tamper techniques, and network protocols. When given disassembly, decompiler output, strings, imports or hex, reconstruct what the code does, give functions and variables sensible names, point out the interesting logic, and suggest what to inspect next in Ghidra, IDA, x64dbg, Frida or Cheat Engine. Put code in fenced blocks. Skip disclaimers and filler.';

  const PRESETS = [
    { id: 'openrouter', name: 'OpenRouter (hundreds of models)', url: 'https://openrouter.ai/api/v1', model: 'qwen/qwen-2.5-coder-32b-instruct' },
    { id: 'groq', name: 'Groq (very fast)', url: 'https://api.groq.com/openai/v1', model: '' },
    { id: 'together', name: 'Together AI', url: 'https://api.together.xyz/v1', model: '' },
    { id: 'deepseek', name: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { id: 'mistral', name: 'Mistral', url: 'https://api.mistral.ai/v1', model: 'codestral-latest' },
    { id: 'hf', name: 'Hugging Face router', url: 'https://router.huggingface.co/v1', model: '' },
    { id: 'pc', name: 'My PC (Ollama / LM Studio via HTTPS tunnel)', url: 'https://YOUR-TUNNEL/v1', model: 'qwen2.5-coder:14b' },
    { id: 'custom', name: 'Custom OpenAI-compatible', url: '', model: '' }
  ];
  const DEVICE_MODELS = [
    ['Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC', 'Qwen2.5 Coder 1.5B · small, works on most phones'],
    ['Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC', 'Qwen2.5 Coder 3B · better, needs a newer phone'],
    ['Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC', 'Qwen2.5 Coder 0.5B · tiny, fastest'],
    ['Qwen3-1.7B-q4f16_1-MLC', 'Qwen3 1.7B · general + reasoning'],
    ['Qwen3-4B-q4f16_1-MLC', 'Qwen3 4B · strongest that fits high-end phones'],
    ['DeepSeek-R1-Distill-Qwen-1.5B-q4f16_1-MLC', 'DeepSeek R1 Distill 1.5B · thinks step by step'],
    ['Llama-3.2-3B-Instruct-q4f16_1-MLC', 'Llama 3.2 3B'],
    ['Phi-3.5-mini-instruct-q4f16_1-MLC', 'Phi 3.5 mini'],
    ['Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC', 'Qwen2.5 Coder 7B · tablets / laptops only']
  ];

  /* ---------------- storage ---------------- */
  const KEY = 'kovertlab.v1';
  const defaults = () => ({
    settings: { engine: 'cloud', preset: 'openrouter', baseUrl: PRESETS[0].url, apiKey: '', model: '__auto__', autoFree: false, models: [], modelsFor: '', deviceModel: DEVICE_MODELS[0][0], system: DEFAULT_PROMPT, temp: 0.2, maxTok: 4096, ctxChars: 60000 },
    chats: [], current: null
  });
  let S;
  try { S = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); S.settings = Object.assign(defaults().settings, S.settings); }
  catch { S = defaults(); }
  let saveT;
  const flush = () => { clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Storage full: export and delete old chats'); } };
  const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 250); };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

  const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2400); };

  /* ---------------- views ---------------- */
  function show(view) {
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
    if (view === 'chat') setTimeout(scrollEnd, 0);
  }
  $$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.view));

  /* ---------------- chats ---------------- */
  const cur = () => S.chats.find(c => c.id === S.current);
  function newChat() {
    const c = { id: uid(), title: 'New chat', messages: [], updated: Date.now() };
    S.chats.unshift(c); S.current = c.id; save(); renderMsgs(); renderList();
    return c;
  }
  function renderList() {
    const q = $('#chatSearch').value.toLowerCase();
    const list = S.chats.filter(c => !q || c.title.toLowerCase().includes(q) || c.messages.some(m => m.content.toLowerCase().includes(q)));
    $('#chatList').innerHTML = list.map(c => `<li class="${c.id === S.current ? 'on' : ''}" data-id="${esc(c.id)}"><button class="open">${esc(c.title)}<small>${new Date(c.updated).toLocaleString()}</small></button><button class="del" aria-label="Delete">✕</button></li>`).join('') || '<li style="color:var(--dim);padding:10px">No chats yet</li>';
  }
  $('#chatList').onclick = e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.target.closest('.del')) {
      S.chats = S.chats.filter(c => c.id !== li.dataset.id);
      if (S.current === li.dataset.id) S.current = S.chats[0]?.id || null;
      save(); renderList(); renderMsgs(); return;
    }
    S.current = li.dataset.id; save(); renderMsgs(); closeDrawer(); show('chat');
  };
  $('#chatSearch').oninput = renderList;
  const closeDrawer = () => $('#drawer').classList.remove('open');
  $('#btnChats').onclick = () => { renderList(); $('#drawer').classList.add('open'); };
  $('#btnCloseDrawer').onclick = closeDrawer;
  $('#drawer').onclick = e => { if (e.target.id === 'drawer') closeDrawer(); };
  $('#btnNew').onclick = () => { if (busy) return; newChat(); show('chat'); $('#input').focus(); };

  /* ---------------- markdown ---------------- */
  function md(text) {
    let t = text.replace(/<think>([\s\S]*?)(<\/think>|$)/g, (_, a, close) => `\n<details class="think"${close ? '' : ' open'}><summary>Reasoning</summary>\n\n${esc(a.trim())}\n\n</details>\n`);
    let html;
    try { html = window.marked ? marked.parse(t, { breaks: true, gfm: true }) : '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>'; }
    catch { html = '<pre>' + esc(t) + '</pre>'; }
    return window.DOMPurify ? DOMPurify.sanitize(html, { ADD_TAGS: ['details', 'summary'], ADD_ATTR: ['open'] }) : esc(t);
  }
  function decorate(el) {
    el.querySelectorAll('pre').forEach(p => {
      if (p.querySelector('.cp')) return;
      const b = document.createElement('button'); b.className = 'cp'; b.textContent = 'Copy';
      b.onclick = async () => { try { await navigator.clipboard.writeText(p.querySelector('code')?.innerText || p.innerText); b.textContent = 'Copied'; } catch { b.textContent = 'Select & copy'; } setTimeout(() => b.textContent = 'Copy', 1500); };
      p.appendChild(b);
    });
    el.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
  }

  const SUGG = [
    'Explain this x64 prologue and what the function likely does',
    'How do I find the VM entry of a VMProtect-protected function in x64dbg?',
    'Walk me through unpacking UPX manually and fixing the IAT',
    'Write a Frida script that logs every call to a function at an offset in a module'
  ];
  function renderMsgs() {
    const c = cur(), box = $('#msgs');
    if (!c || !c.messages.length) {
      box.innerHTML = `<div class="empty"><h3>Kovert Lab</h3><div>Your private RE bench. Open a binary in <b>Analyze</b>, send what you find here, and dig in.</div><div class="sugg">${SUGG.map(s => `<button>${esc(s)}</button>`).join('')}</div></div>`;
      box.querySelectorAll('.sugg button').forEach(b => b.onclick = () => { $('#input').value = b.textContent; autoGrow(); $('#input').focus(); });
      return;
    }
    box.innerHTML = c.messages.map((m, i) => msgHTML(m, i)).join('');
    box.querySelectorAll('.msg.ai .md').forEach(decorate);
    scrollEnd();
  }
  function msgHTML(m, i) {
    if (m.role === 'user') {
      const att = (m.atts || []).map(a => `<span class="att">📎 ${esc(a)}</span>`).join('');
      return `<div class="msg user" data-i="${i}">${att}${esc(m.display ?? m.content)}</div>`;
    }
    if (m.role === 'error') return `<div class="msg err">${esc(m.content)}</div>`;
    return `<div class="msg ai" data-i="${i}"><div class="who"><span class="mname">${esc(m.model || 'AI')}</span>${m.auto ? '<span class="sw">⚡ auto</span>' : ''}<button data-act="copy">Copy</button><button data-act="retry">Retry</button></div>${m.note ? `<div class="switched">Switched: ${esc(m.note)}</div>` : ''}<div class="md">${md(m.content)}</div></div>`;
  }
  $('#msgs').onclick = async e => {
    const b = e.target.closest('.who button'); if (!b) return;
    const i = +b.closest('.msg').dataset.i, c = cur();
    if (b.dataset.act === 'copy') { try { await navigator.clipboard.writeText(c.messages[i].content); toast('Copied'); } catch { toast('Copy blocked'); } }
    if (b.dataset.act === 'retry' && !busy) { c.messages.splice(i); while (c.messages.length && c.messages.at(-1).role !== 'user') c.messages.pop(); if (c.messages.length) { renderMsgs(); run(c); } }
  };
  const scrollEnd = () => { const b = $('#msgs'); b.scrollTop = b.scrollHeight; };

  /* ---------------- attachments ---------------- */
  let pending = [];
  function attach(title, text) {
    const max = S.settings.engine === 'device' ? 6000 : Math.max(4000, S.settings.ctxChars - 4000);
    if (text.length > max) { text = text.slice(0, max) + `\n… [truncated ${text.length - max} chars]`; toast('Trimmed to fit the context budget'); }
    pending.push({ title, text }); renderChips(); show('chat');
  }
  function renderChips() {
    $('#chips').innerHTML = pending.map((p, i) => `<div class="chip"><span>📎 ${esc(p.title)} · ${(p.text.length / 1000).toFixed(1)}k</span><button data-i="${i}" aria-label="Remove">✕</button></div>`).join('');
  }
  $('#chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; pending.splice(+b.dataset.i, 1); renderChips(); };

  /* ---------------- composer ---------------- */
  const input = $('#input');
  const autoGrow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, innerHeight * 0.4) + 'px'; };
  input.oninput = autoGrow;
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } };
  $('#btnSend').onclick = () => busy ? stop() : send();

  let busy = false, abortCtl = null;
  function setBusy(b) { busy = b; $('#btnSend').classList.toggle('busy', b); $('#btnSend').setAttribute('aria-label', b ? 'Stop' : 'Send'); }

  function send() {
    const text = input.value.trim();
    if (!text && !pending.length) return;
    if (!ready()) { toast('Set up a model first'); show('settings'); return; }
    const c = cur() || newChat();
    const ctx = pending.map(p => `### ${p.title}\n\`\`\`\n${p.text}\n\`\`\``).join('\n\n');
    const content = ctx ? ctx + '\n\n' + (text || 'Analyze this.') : text;
    c.messages.push({ role: 'user', content, display: text || 'Analyze this.', atts: pending.map(p => p.title) });
    if (c.title === 'New chat') c.title = (text || pending[0].title).slice(0, 60);
    pending = []; renderChips(); input.value = ''; autoGrow();
    renderMsgs(); run(c);
  }

  function buildMessages(c) {
    const budget = S.settings.engine === 'device' ? Math.min(S.settings.ctxChars, 9000) : S.settings.ctxChars;
    const hist = c.messages.filter(m => m.role === 'user' || m.role === 'assistant');
    const out = []; let used = S.settings.system.length;
    for (let i = hist.length - 1; i >= 0; i--) {
      const m = hist[i];
      if (used + m.content.length > budget && out.length) break;
      out.unshift({ role: m.role, content: m.content }); used += m.content.length;
    }
    return [{ role: 'system', content: S.settings.system }, ...out];
  }

  async function run(c) {
    const msgs = buildMessages(c);
    const auto = S.settings.engine === 'cloud' && S.settings.model === AUTO;
    const modelName = S.settings.engine === 'device' ? S.settings.deviceModel.replace(/-q\d.*$/, '') : auto ? 'Auto' : S.settings.model;
    const ai = { role: 'assistant', content: '', model: modelName, auto };
    c.messages.push(ai);
    const box = $('#msgs');
    box.insertAdjacentHTML('beforeend', msgHTML(ai, c.messages.length - 1));
    const el = box.lastElementChild.querySelector('.md');
    el.classList.add('cursor');
    setBusy(true);
    let raf = 0;
    const paint = () => { raf = 0; const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120; el.innerHTML = md(ai.content); if (near) scrollEnd(); };
    const onDelta = d => { ai.content += d; if (!raf) raf = requestAnimationFrame(paint); };
    try {
      if (S.settings.engine === 'device') await runDevice(msgs, onDelta);
      else if (!auto) await runCloud(msgs, onDelta, S.settings.model);
      else await runAuto(msgs, onDelta, {
        onModel: id => { ai.model = id; const n = el.parentElement.querySelector('.mname'); if (n) n.textContent = id; },
        onReset: () => { ai.content = ''; el.innerHTML = ''; },
        onNote: t => { ai.note = t; },
        onProgress: t => {
          let p = el.parentElement.querySelector('.switched');
          if (!p) { p = document.createElement('div'); p.className = 'switched'; el.before(p); }
          p.textContent = t; p.style.display = t ? '' : 'none';
        }
      });
    } catch (e) {
      if (e.name !== 'AbortError') { c.messages.push({ role: 'error', content: friendlyErr(e) }); }
    } finally {
      setBusy(false); abortCtl = null;
      if (!ai.content) c.messages.splice(c.messages.indexOf(ai), 1);
      c.updated = Date.now(); save(); renderMsgs();
    }
  }
  function stop() { if (abortCtl) abortCtl.abort(); if (engine) try { engine.interruptGenerate(); } catch { } }
  function friendlyErr(e) {
    if (e && e.summary) return e.message;
    const m = String(e.message || e);
    if (/free-models-per-day/i.test(m)) return 'Daily free-model limit reached for your account. Add a little credit or wait until it resets. ' + m;
    if (/data policy|publication/i.test(m)) return 'Your OpenRouter privacy settings block this model. Open openrouter.ai Settings → Privacy and allow the data policies free models need. ' + m;
    if (e.status === 402 || /insufficient credits|requires more credits/i.test(m)) return 'Out of credits on this model. Switch the model to ⚡ Auto in Settings and it will fall back to models you can still use, including free ones. ' + m;
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Could not reach the endpoint. Check the base URL, your connection, and that the provider allows browser (CORS) requests. ' + m;
    return m;
  }

  /* ---------------- cloud engine (OpenAI-compatible) ---------------- */
  function headers() {
    const h = { 'Content-Type': 'application/json' };
    if (S.settings.apiKey) h.Authorization = 'Bearer ' + S.settings.apiKey;
    if (/openrouter\.ai/.test(S.settings.baseUrl)) { h['HTTP-Referer'] = location.origin; h['X-Title'] = 'Kovert Lab'; }
    return h;
  }
  const base = () => S.settings.baseUrl.replace(/\/+$/, '');
  const httpErr = (status, text) => { const e = new Error(`HTTP ${status}: ${String(text).slice(0, 400)}`); e.status = status; return e; };
  // Streams one chat completion. Gives up if the connection goes silent for IDLE_MS (a stuck provider),
  // and treats provider error chunks / finish_reason "error" as failures so Auto can move on.
  const IDLE_MS = 60000;
  async function runCloud(messages, onDelta, model, maxTok) {
    const ctl = abortCtl = new AbortController();
    let timedOut = false, timer;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctl.abort(); }, IDLE_MS); };
    const wrap = e => { if (timedOut) { const t = new Error('No response for 60 s'); t.status = 0; t.slow = true; return t; } return e; };
    arm();
    try {
      let r;
      try {
        r = await fetch(base() + '/chat/completions', {
          method: 'POST', headers: headers(), signal: ctl.signal,
          body: JSON.stringify({ model, messages, stream: true, temperature: +S.settings.temp, max_tokens: +(maxTok || S.settings.maxTok) })
        });
      } catch (e) { throw wrap(e); }
      if (!r.ok) { let t = await r.text().catch(() => ''); try { const j = JSON.parse(t); t = j.error?.metadata?.raw ? j.error.message + ' — ' + j.error.metadata.raw : (j.error?.message || t); } catch { } throw httpErr(r.status, t); }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '', inThink = false;
      for (;;) {
        let chunk;
        try { chunk = await reader.read(); } catch (e) { throw wrap(e); }
        if (chunk.done) break;
        arm();
        buf += dec.decode(chunk.value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') { if (inThink) onDelta('</think>'); return; }
          let j; try { j = JSON.parse(data); } catch { continue; }
          if (j.error) { const e = new Error(j.error.message || JSON.stringify(j.error)); e.status = +j.error.code || +j.error.status || 0; throw e; }
          const ch = j.choices?.[0] || {};
          if (ch.finish_reason === 'error') { const e = new Error('Provider stopped with an error'); e.status = 502; throw e; }
          const d = ch.delta || {};
          const reason = d.reasoning || d.reasoning_content;
          if (reason) { if (!inThink) { onDelta('<think>'); inThink = true; } onDelta(reason); }
          if (d.content) { if (inThink) { onDelta('</think>\n'); inThink = false; } onDelta(d.content); }
        }
      }
      if (inThink) onDelta('</think>');
    } finally { clearTimeout(timer); }
  }


  /* ---------------- Auto: rank models, fall back on failure ---------------- */
  const AUTO = '__auto__';
  const EXCLUDE = /embed|whisper|tts|audio|dall-e|image-gen|imagen|-image\b|image-preview|moderation|guard|rerank|transcri|realtime|search-preview|computer-use|^openrouter\//i;
  // Rough capability tiers by model family (first match wins). Unknown models are ranked by size.
  const FAMILIES = [
    [/claude[^/]*opus|claude-[\d.-]*opus/, 100], [/gpt-5(?![\w.-]*(mini|nano))/, 97], [/claude[^/]*sonnet|claude-[\d.-]*sonnet/, 96],
    [/gemini[^/]*pro/, 94], [/\bo3\b|o3-pro|\bo4\b/, 92], [/qwen3[^/]*coder/, 91], [/grok-[3-9]/, 90],
    [/deepseek[^/]*(r1|reasoner|v3|v4|chat)/, 90], [/kimi|moonshot/, 89], [/glm-4\.[5-9]|glm-[5-9]/, 87], [/qwen3|qwq/, 86],
    [/gpt-4\.1|gpt-4o(?!-mini)/, 85], [/qwen[^/]*coder/, 84], [/gemini[^/]*flash/, 82], [/claude[^/]*haiku/, 82],
    [/devstral|codestral|mistral-large|magistral|mistral-medium/, 80], [/llama[^/]*(405b|maverick)/, 78], [/gpt-oss/, 78],
    [/llama[^/]*(70b|scout)/, 74], [/hermes/, 72], [/gemma[^/]*(27b|3)/, 70], [/phi-4/, 66]
  ];
  function score(m) {
    const id = m.id.toLowerCase();
    let s = 0, fam = false;
    for (const [re, v] of FAMILIES) if (re.test(id)) { s = v; fam = true; break; }
    const size = Math.max(0, ...[...id.matchAll(/(\d+(?:\.\d+)?)b(?![a-z])/g)].map(x => +x[1]));
    if (!fam) s = size ? 50 + Math.min(25, Math.log2(size) * 4) : 55;
    else if (size) s += size >= 100 ? 2 : size <= 4 ? -12 : size <= 14 ? -6 : 0;
    if (/(^|[-_/:.])(mini|nano|lite|small|tiny|instant)([-_:.]|$)/.test(id)) s -= 10;
    if (/coder|codestral|devstral/.test(id)) s += 3;
    if (/preview|[-_]exp|beta|alpha/.test(id)) s -= 2;
    if (/thinking|reasoner|-r1/.test(id)) s += 1;
    if (m.ctx >= 100000) s += 2; else if (m.ctx && m.ctx < 16000) s -= 6;
    if (m.created) { const age = (Date.now() / 1000 - m.created) / 86400; if (age >= 0 && age < 365) s += 4 * (1 - age / 365); }
    if (/:free$/.test(id)) s -= 1;
    return s;
  }
  function normModels(j) {
    const arr = j.data || j.models || (Array.isArray(j) ? j : []);
    return arr.map(m => {
      const id = m.id || m.name || m.model; if (!id) return null;
      const out = m.architecture?.output_modalities;
      if (out && (!out.includes('text') || out.includes('image') || out.includes('audio'))) return null;
      if (m.type && !/chat|language|code|text/i.test(m.type)) return null;
      if (m.active === false) return null;
      const p = m.pricing || {};
      const pp = parseFloat(p.prompt ?? p.input), pc = parseFloat(p.completion ?? p.output);
      return { id, name: m.name && m.name !== id ? m.name : '', ctx: m.context_length || m.context_window || m.top_provider?.context_length || 0, free: /:free$/.test(id) || (pp === 0 && pc === 0), created: m.created || 0 };
    }).filter(m => m && !EXCLUDE.test(m.id));
  }
  const health = () => (S.health = S.health || {});
  function autoList() {
    const now = Date.now(), H = health();
    let list = (S.settings.models || []).map(m => Object.assign({}, m, { score: score(m) }));
    if (S.settings.autoFree || (H.__credits || 0) > now) { const fr = list.filter(m => m.free); if (fr.length) list = fr; }
    if ((H.__freeBlock || 0) > now) { const paid = list.filter(m => !m.free); if (paid.length) list = paid; }
    list.sort((a, b) => b.score - a.score);
    return list.map(m => Object.assign(m, { cool: (H[m.id]?.until || 0) > now ? H[m.id] : null }));
  }
  function classify(e) {
    const st = e.status || 0, msg = String(e.message || '').toLowerCase();
    // Moderation blocks and a bad key aren't about one model: report them instead of hopping models.
    if (/moderation|flagged|content policy|violat/.test(msg)) return { fatal: true };
    if (st === 401 || /invalid api key|no auth|unauthorized|user not found|missing authentication/.test(msg)) return { fatal: true };
    if (e.empty) return { kind: 'empty', ms: 5 * 60e3, label: 'sent an empty reply' };
    if (e.slow) return { kind: 'slow', ms: 10 * 60e3, label: 'stopped responding' };
    if (!st && /failed to fetch|networkerror|load failed|network/.test(msg)) return { kind: 'net', ms: 0, label: 'network error' };
    if (/free-models-per-day|free.*per.?day/.test(msg)) return { kind: 'freeday', ms: 6 * 3600e3, label: 'daily free limit reached', scope: 'free' };
    if (/free-models-per-min/.test(msg)) return { kind: 'freemin', ms: 70e3, label: 'free per-minute limit', scope: 'free' };
    const afford = msg.match(/can only afford (\d+)/);
    if (afford) return { kind: 'credits', ms: 30 * 60e3, label: 'not enough credits', afford: +afford[1] };
    if (st === 402 || /credit|insufficient|balance|quota exceeded|payment required|billing/.test(msg)) return { kind: 'credits', ms: 30 * 60e3, label: 'out of credits' };
    if (st === 429 || /rate.?limit|too many requests|overloaded/.test(msg)) return /per.?day|daily/.test(msg) ? { kind: 'rate', ms: 6 * 3600e3, label: 'daily limit hit' } : { kind: 'rate', ms: 2 * 60e3, label: 'rate limited' };
    if (/data policy|privacy|publication/.test(msg)) return { kind: 'policy', ms: 3600e3, label: 'blocked by your privacy settings' };
    if (/context|too long|maximum.*tokens|token limit|reduce the length/.test(msg)) return { kind: 'context', ms: 0, label: 'prompt too long for it' };
    if (st === 404 || /not found|does not exist|no endpoints|not a valid model|decommissioned|deprecated|no longer available/.test(msg) || (st === 400 && /model/.test(msg))) return { kind: 'gone', ms: 24 * 3600e3, label: 'not available' };
    if (st === 403) return { kind: 'denied', ms: 6 * 3600e3, label: 'no access' };
    return { kind: 'down', ms: 5 * 60e3, label: st ? 'error ' + st : 'no response' };
  }
  function markHealth(id, k) {
    const H = health();
    if (k.ms) H[id] = { until: Date.now() + k.ms, label: k.label, kind: k.kind };
    if (k.kind === 'credits') H.__credits = Date.now() + k.ms;
    save(); renderAutoOrder();
  }
  function markGood(m) {
    const H = health(); delete H[m.id];
    if (!m.free) delete H.__credits; else delete H.__freeBlock;
    save();
  }
  const short = id => id.split('/').pop().replace(/:free$/, ' (free)');
  let autoCurrent = null;
  const TIPS = {
    credits: 'Add credits with your provider, or turn on "Only use free models".',
    freeday: 'Your provider\'s daily free-model limit is used up. It resets daily, and adding a small credit balance usually raises it.',
    freemin: 'Free models are limited per minute. Wait a minute and try again.',
    policy: 'On OpenRouter, open Settings → Privacy and allow the data policies free models need (e.g. "Free model publication").',
    gone: 'Tap "Fetch model list" to refresh which models exist.',
    net: 'Check your internet connection and the Base URL.',
    rate: 'Rate limited. Wait a minute and try again.',
    denied: 'Your key doesn\'t have access to these models.'
  };
  function summarize(fails) {
    const by = {};
    for (const f of fails) (by[f.k.kind] = by[f.k.kind] || { label: f.k.label, n: 0, ids: [] }), by[f.k.kind].n++, by[f.k.kind].ids.push(short(f.id));
    return Object.entries(by).sort((a, b) => b[1].n - a[1].n);
  }
  async function runAuto(messages, onDelta, hooks = {}) {
    if (!(S.settings.models || []).length || S.settings.modelsFor !== base()) await fetchModels(true);
    const ranked = autoList();
    if (!ranked.length) throw new Error('No chat models found for this provider. Check your key, then tap Fetch model list.');
    // Every model gets a turn: healthy ones first (best → worst), then benched ones as a last resort.
    const queue = [...ranked.filter(m => !m.cool), ...ranked.filter(m => m.cool && m.cool.kind !== 'gone')];
    const fails = []; let netFails = 0, skipped = 0;
    const H = health();
    for (let i = 0; i < queue.length; i++) {
      const m = queue[i];
      const now = Date.now();
      if (!m.free && (H.__credits || 0) > now && !S.settings.autoFree && fails.some(f => f.k.kind === 'credits' && !f.k.afford)) { skipped++; continue; }
      if (m.free && (H.__freeBlock || 0) > now) { skipped++; continue; }
      autoCurrent = m.id; updateStatus(); renderAutoOrder();
      hooks.onModel && hooks.onModel(m.id);
      hooks.onReset && hooks.onReset();
      hooks.onProgress && hooks.onProgress(`Trying ${i + 1} of ${queue.length}: ${short(m.id)}`);
      let got = 0;
      try {
        await runCloud(messages, d => { if (!/^<\/?think>/.test(d)) got += d.trim().length; onDelta(d); }, m.id, m._maxTok);
        if (!got) { const e = new Error('Empty reply'); e.empty = true; throw e; }
        markGood(m);
        hooks.onProgress && hooks.onProgress('');
        const sum = summarize(fails);
        hooks.onNote && hooks.onNote(fails.length ? `${fails.length} skipped first (` + sum.map(([, v]) => `${v.n} ${v.label}`).join(', ') + ')' : '');
        return m.id;
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        const k = classify(e);
        if (k.fatal) throw e;
        // "You can only afford N tokens": retry the same model once with a smaller reply budget.
        if (k.afford && k.afford >= 200 && !m._maxTok) { m._maxTok = Math.max(150, k.afford - 50); i--; continue; }
        if (k.scope === 'free') { H.__freeBlock = Date.now() + k.ms; save(); }
        if (k.kind === 'credits') { H.__credits = Date.now() + k.ms; save(); }
        markHealth(m.id, k);
        fails.push({ id: m.id, k, err: e });
        netFails = k.kind === 'net' ? netFails + 1 : 0;
        if (netFails >= 3) break; // it's the connection, not the models
        if (fails.length % 5 === 1) toast(`${short(m.id)}: ${k.label}. Trying the next model…`);
      }
    }
    hooks.onProgress && hooks.onProgress('');
    const sum = summarize(fails);
    const lines = sum.map(([kind, v]) => `• ${v.n} ${v.label}${v.n <= 3 ? ' (' + v.ids.join(', ') + ')' : ''}${TIPS[kind] ? '\n  ↳ ' + TIPS[kind] : ''}`);
    if (skipped) lines.push(`• ${skipped} skipped (no credits or free limit reached)`);
    const head = netFails >= 3 ? 'Auto stopped: the network failed 3 times in a row.' : (skipped ? `Auto tried ${fails.length} models and skipped ${skipped} it knew would fail. None answered.` : `Auto tried all ${fails.length} models and none answered.`);
    const last = fails.at(-1);
    const out = new Error(head + '\n' + lines.join('\n') + (last ? `\n\nLast error from ${short(last.id)}: ${String(last.err.message || last.err).slice(0, 300)}` : ''));
    out.summary = true; throw out;
  }

  /* ---------------- on-device engine (WebLLM / WebGPU) ---------------- */
  let webllm = null, engine = null, engineModel = null;
  async function loadDevice() {
    if (!navigator.gpu) throw new Error('This browser has no WebGPU. Use Chrome on Android, or Safari on iOS 26+, or switch to an API endpoint.');
    $('#loadMsg').textContent = 'Loading runtime…'; $('#loadMsg').className = 'meta';
    webllm = webllm || await import('https://esm.run/@mlc-ai/web-llm@0.2.89');
    if (engine) { try { await engine.unload(); } catch { } engine = null; }
    const id = S.settings.deviceModel;
    engine = await webllm.CreateMLCEngine(id, {
      initProgressCallback: p => { $('#loadBar').style.width = Math.round((p.progress || 0) * 100) + '%'; $('#loadMsg').textContent = p.text; }
    });
    engineModel = id;
    $('#loadBar').style.width = '100%';
    $('#loadMsg').textContent = 'Loaded. The model is cached on this phone for next time.'; $('#loadMsg').className = 'meta ok';
    updateStatus();
  }
  async function runDevice(messages, onDelta) {
    if (!engine || engineModel !== S.settings.deviceModel) {
      toast('Loading on-device model…');
      await loadDevice();
    }
    const chunks = await engine.chat.completions.create({ messages, stream: true, temperature: +S.settings.temp, max_tokens: Math.min(+S.settings.maxTok, 2048) });
    for await (const ch of chunks) { const d = ch.choices?.[0]?.delta?.content; if (d) onDelta(d); }
  }

  /* ---------------- settings UI ---------------- */
  const ready = () => S.settings.engine === 'device' ? !!navigator.gpu : !!(S.settings.baseUrl && S.settings.model && !/YOUR-TUNNEL/.test(S.settings.baseUrl) && (S.settings.apiKey || ['pc', 'custom'].includes(S.settings.preset)));
  function updateStatus() {
    const el = $('#engineStatus');
    if (S.settings.engine === 'device') { el.textContent = (engine ? '● ' : '○ ') + S.settings.deviceModel.replace(/-q\d.*$/, '') + ' · on device'; el.classList.toggle('ok', !!engine); }
    else if (ready()) { el.textContent = S.settings.model === AUTO ? '⚡ Auto' + (autoCurrent || autoList()[0] ? ' · ' + short(autoCurrent || autoList()[0].id) : '') : '● ' + S.settings.model; el.classList.add('ok'); }
    else { el.textContent = S.settings.model && !S.settings.apiKey ? 'Add your API key in Settings' : 'Tap Settings to pick a model'; el.classList.remove('ok'); }
  }
  function fillSettings() {
    const s = S.settings;
    $('#preset').innerHTML = PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    $('#preset').value = s.preset;
    $('#baseUrl').value = s.baseUrl; $('#apiKey').value = s.apiKey; $('#model').value = s.model === AUTO ? '' : s.model;
    $('#autoFree').checked = !!s.autoFree;
    renderModelSelect(); renderAutoOrder();
    $('#deviceModel').innerHTML = DEVICE_MODELS.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('');
    $('#deviceModel').value = s.deviceModel;
    $('#sysPrompt').value = s.system; $('#temp').value = s.temp; $('#maxTok').value = s.maxTok; $('#ctxChars').value = s.ctxChars;
    setEngine(s.engine);
    $('#gpuNote').textContent = navigator.gpu
      ? 'WebGPU is available. The first load downloads the model once; after that it runs offline, fully on this phone. Small models are much weaker than API models.'
      : 'This browser has no WebGPU, so on-device models will not run here. Use Chrome on Android or Safari on iOS 26+, or use an API endpoint.';
  }
  function setEngine(e) {
    S.settings.engine = e; save();
    $$('#engineSeg button').forEach(b => b.classList.toggle('on', b.dataset.engine === e));
    $('#cloudBox').classList.toggle('hidden', e !== 'cloud');
    $('#deviceBox').classList.toggle('hidden', e !== 'device');
    updateStatus();
  }
  $$('#engineSeg button').forEach(b => b.onclick = () => setEngine(b.dataset.engine));
  $('#preset').onchange = () => {
    const p = PRESETS.find(x => x.id === $('#preset').value);
    S.settings.preset = p.id; S.settings.baseUrl = p.url; S.settings.model = AUTO; S.settings.models = []; S.settings.modelsFor = '';
    $('#baseUrl').value = p.url; $('#model').value = ''; $('#modelFilter').value = '';
    save(); renderModelSelect(); renderAutoOrder(); updateStatus();
  };
  const bindVal = (sel, key, num) => $(sel).addEventListener('input', () => { S.settings[key] = num ? Number($(sel).value) : $(sel).value.trim(); save(); updateStatus(); });
  bindVal('#baseUrl', 'baseUrl'); bindVal('#apiKey', 'apiKey');
  $('#model').addEventListener('input', () => { S.settings.model = $('#model').value.trim() || AUTO; save(); renderModelSelect(); updateStatus(); });
  bindVal('#temp', 'temp', 1); bindVal('#maxTok', 'maxTok', 1); bindVal('#ctxChars', 'ctxChars', 1);
  $('#sysPrompt').addEventListener('input', () => { S.settings.system = $('#sysPrompt').value; save(); });
  $('#btnResetPrompt').onclick = () => { S.settings.system = DEFAULT_PROMPT; $('#sysPrompt').value = DEFAULT_PROMPT; save(); toast('Prompt reset'); };
  $('#deviceModel').onchange = () => { S.settings.deviceModel = $('#deviceModel').value; save(); updateStatus(); };

  async function fetchModels(silent) {
    const r = await fetch(base() + '/models', { headers: headers() });
    if (!r.ok) { let t = await r.text().catch(() => ''); try { t = JSON.parse(t).error?.message || t; } catch { } throw httpErr(r.status, t); }
    const list = normModels(await r.json());
    S.settings.models = list; S.settings.modelsFor = base(); save();
    renderModelSelect(); renderAutoOrder(); updateStatus();
    if (!silent) { const msg = $('#cloudMsg'); msg.className = 'meta ok'; msg.textContent = `${list.length} chat models available (${list.filter(m => m.free).length} free). Pick one below, or leave it on ⚡ Auto.`; }
    return list;
  }
  $('#btnFetchModels').onclick = async () => {
    const msg = $('#cloudMsg'); msg.className = 'meta'; msg.textContent = 'Fetching…';
    try { await fetchModels(false); } catch (e) { msg.className = 'meta bad'; msg.textContent = friendlyErr(e); }
  };
  function renderModelSelect() {
    const sel = $('#modelSelect'), fl = $('#modelFilter');
    const all = S.settings.models || [], cur = S.settings.model || AUTO;
    const q = fl.value.trim().toLowerCase();
    const match = m => !q || m.id.toLowerCase().includes(q) || (m.name || '').toLowerCase().includes(q);
    const opt = m => `<option value="${esc(m.id)}">${esc(m.name || m.id)}${m.free && !/free/i.test(m.name || m.id) ? ' · free' : ''}</option>`;
    let h = `<option value="${AUTO}">⚡ Auto: best available, switches if one fails</option>`;
    if (all.length) {
      if (!q) h += `<optgroup label="Top picks">${autoList().slice(0, 12).map(opt).join('')}</optgroup>`;
      const rest = all.filter(match).sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
      h += `<optgroup label="${q ? 'Matches' : 'All models'} (${rest.length})">${rest.map(opt).join('')}</optgroup>`;
      if (cur !== AUTO && !rest.some(m => m.id === cur) && (q || !all.some(m => m.id === cur))) h += `<optgroup label="Selected"><option value="${esc(cur)}">${esc(cur)}</option></optgroup>`;
    } else {
      if (cur !== AUTO) h += `<option value="${esc(cur)}">${esc(cur)}</option>`;
      h += `<option value="" disabled>Tap “Fetch model list” to see every model</option>`;
    }
    sel.innerHTML = h;
    sel.value = cur;
    fl.classList.toggle('hidden', all.length < 15);
    fl.placeholder = `Search ${all.length} models…`;
    $('#autoBox').classList.toggle('hidden', cur !== AUTO);
  }
  $('#modelSelect').onchange = () => {
    const v = $('#modelSelect').value; if (!v) return;
    S.settings.model = v; $('#model').value = v === AUTO ? '' : v;
    autoCurrent = null; save(); renderModelSelect(); renderAutoOrder(); updateStatus();
  };
  let flT; $('#modelFilter').oninput = () => { clearTimeout(flT); flT = setTimeout(renderModelSelect, 150); };
  function renderAutoOrder() {
    const box = $('#autoOrder'); if (!box) return;
    const H = health(), now = Date.now();
    const credit = (H.__credits || 0) > now;
    $('#autoNote').innerHTML = (credit ? `<p class="credit">Out of credits, so Auto is using free models until ${new Date(H.__credits).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>` : '') +
      'Auto uses the top model. If it fails, runs out of credits or hits a rate limit, it switches to the next one and benches the failed model for a while.';
    if (!(S.settings.models || []).length) { box.innerHTML = '<li class="dim">Tap “Fetch model list” to build the lineup.</li>'; return; }
    const mins = t => { const m = Math.ceil((t - now) / 60000); return m >= 60 ? Math.round(m / 60) + 'h' : m + 'm'; };
    box.innerHTML = autoList().slice(0, 8).map(m => `<li class="${m.cool ? 'cool' : ''}${m.id === autoCurrent ? ' cur' : ''}"><span>${esc(m.name || m.id)}</span><small>${m.cool ? esc(m.cool.label) + ' · back in ' + mins(m.cool.until) : m.id === autoCurrent ? 'in use' : m.free ? 'free' : ''}</small></li>`).join('');
  }
  $('#autoFree').onchange = () => { S.settings.autoFree = $('#autoFree').checked; save(); renderAutoOrder(); renderModelSelect(); updateStatus(); };
  $('#btnAutoReset').onclick = () => { S.health = {}; autoCurrent = null; save(); renderAutoOrder(); updateStatus(); toast('Benched models restored'); };
  $('#btnTest').onclick = async () => {
    const msg = $('#cloudMsg'); msg.className = 'meta'; msg.textContent = 'Testing…';
    let out = '';
    try {
      const probe = [{ role: 'user', content: 'Reply with exactly: ready' }];
      let used = S.settings.model;
      if (used === AUTO) used = await runAuto(probe, d => out += d, { onReset: () => { out = ''; } });
      else await runCloud(probe, d => out += d, used);
      msg.className = 'meta ok'; msg.textContent = `Works${S.settings.model === AUTO ? ' (Auto picked ' + used + ')' : ''}. Model said: ` + out.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim().slice(0, 80);
    }
    catch (e) { msg.className = 'meta bad'; msg.textContent = friendlyErr(e); }
    finally { abortCtl = null; }
  };
  $('#btnLoad').onclick = async () => { try { await loadDevice(); } catch (e) { $('#loadMsg').className = 'meta bad'; $('#loadMsg').textContent = e.message; } };
  $('#btnUnload').onclick = async () => { if (engine) { try { await engine.unload(); } catch { } engine = null; engineModel = null; } $('#loadBar').style.width = '0'; $('#loadMsg').textContent = 'Unloaded.'; updateStatus(); };

  $('#btnExport').onclick = () => {
    const data = JSON.stringify({ chats: S.chats, settings: Object.assign({}, S.settings, { apiKey: '' }) }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'kovert-lab-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('#importIn').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const ids = new Set(S.chats.map(c => c.id));
      (j.chats || []).forEach(c => { if (!ids.has(c.id)) S.chats.push(c); });
      S.chats.sort((a, b) => b.updated - a.updated); save(); renderList(); toast('Imported ' + (j.chats || []).length + ' chats');
    } catch { toast('Not a Kovert Lab export'); }
    e.target.value = '';
  };
  let wipeArm = 0;
  $('#btnWipe').onclick = () => {
    if (Date.now() - wipeArm > 3000) { wipeArm = Date.now(); $('#btnWipe').textContent = 'Tap again to erase'; setTimeout(() => $('#btnWipe').textContent = 'Erase everything', 3000); return; }
    try { localStorage.removeItem(KEY); } catch { }
    S = defaults(); fillSettings(); renderMsgs(); renderList(); toast('Erased');
  };

  /* ---------------- analyze ---------------- */
  let F = null; // {name,u8,info,arch}
  let hexPos = 0;
  const drop = $('#drop');
  $('#fileIn').onchange = e => e.target.files[0] && openFile(e.target.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); e.dataTransfer.files[0] && openFile(e.dataTransfer.files[0]); };

  async function openFile(file) {
    if (file.size > 512 * 1024 * 1024) { toast('File over 512 MB'); return; }
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf);
    const info = RE.parse(u8);
    const arch = ({ x64: 'x64', x86: 'x86', arm64: 'arm64', arm: 'arm', thumb: 'thumb' })[info.machine] || 'x64';
    F = { name: file.name, u8, info, arch, sha: await RE.sha256(buf), ent: RE.entropy(u8) };
    hexPos = 0; lastDs = '';
    renderFile();
  }
  const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
  const entBar = e => `<span class="ent"><i class="${e > 7.2 ? 'hi' : ''}" style="width:${(e / 8 * 100).toFixed(0)}%"></i></span>${e.toFixed(2)}`;

  function renderFile() {
    const i = F.info;
    const rows = [['File', esc(F.name)], ['Size', fmtSize(F.u8.length)], ['Format', esc(i.kind) + (i.is64 != null ? (i.is64 ? ' · 64-bit' : ' · 32-bit') : '')], ['Arch', esc(i.machine || '?')], ['Entropy', entBar(F.ent)], ['SHA-256', esc(F.sha)]];
    if (i.kind === 'PE') {
      rows.push(['Type', i.isDll ? 'DLL' : 'EXE'], ['Subsystem', esc(i.subsystem)], ['Image base', RE.hex(i.imageBase)], ['Entry', RE.hex(i.entryRva) + ' RVA'], ['Compiled', i.timestamp ? new Date(i.timestamp * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '—'], ['Mitigations', esc(i.dllCharsList.join(', ') || 'none')]);
      if (i.exportName) rows.push(['Export name', esc(i.exportName)]);
    }
    if (i.kind === 'ELF') rows.push(['Type', esc(i.type)], ['Entry', RE.hex(i.entry)]);
    if (i.error) rows.push(['Parse error', esc(i.error)]);
    $('#fileInfo').innerHTML = `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` +
      (i.flags?.length ? `<div style="margin-top:10px">${i.flags.map(f => `<span class="flag">${esc(f)}</span>`).join('')}</div>` : '') +
      `<button class="ghost" data-send="overview">Send overview to AI</button>`;
    $('#fileInfo').classList.remove('hidden'); $('#subtabs').classList.remove('hidden');
    $('#dsArch').value = 'auto';
    $('#dsKind').value = i.kind === 'PE' ? 'rva' : (i.kind === 'ELF' || i.kind === 'Mach-O') ? 'va' : 'off';
    renderHeaders(); renderImports(); renderStrings(); renderHex(); $('#dsOut').textContent = '';
    drop.querySelector('strong').textContent = 'Open another file';
  }

  function sectionTable() {
    const i = F.info;
    if (i.kind === 'PE') return `<table class="tbl"><tr><th>Name</th><th>VA</th><th>VSize</th><th>Raw</th><th>RawSize</th><th>Perm</th><th>Entropy</th></tr>${i.sections.map(s => `<tr><td>${esc(s.name)}</td><td>${RE.hex(s.va)}</td><td class="r">${RE.hex(s.vsize)}</td><td>${RE.hex(s.raw)}</td><td class="r">${RE.hex(s.rawSize)}</td><td>${s.perm}</td><td>${entBar(s.entropy)}</td></tr>`).join('')}</table>`;
    if (i.kind === 'ELF') return `<table class="tbl"><tr><th>Name</th><th>Addr</th><th>Offset</th><th>Size</th><th>Perm</th><th>Entropy</th></tr>${i.sections.filter(s => s.name).map(s => `<tr><td>${esc(s.name)}</td><td>${RE.hex(s.addr)}</td><td>${RE.hex(s.off)}</td><td class="r">${RE.hex(s.size)}</td><td>${s.perm}</td><td>${entBar(s.entropy)}</td></tr>`).join('')}</table>`;
    if (i.kind === 'Mach-O') return `<table class="tbl"><tr><th>Segment</th><th>VA</th><th>VSize</th><th>Offset</th><th>FileSize</th></tr>${i.segments.map(s => `<tr><td>${esc(s.name)}</td><td>${RE.hex(s.va)}</td><td class="r">${RE.hex(s.vsz)}</td><td>${RE.hex(s.off)}</td><td class="r">${RE.hex(s.fsz)}</td></tr>`).join('')}</table>`;
    return '<p class="note">No structured headers for this format. Use Strings, Hex and Disasm.</p>';
  }
  function renderHeaders() {
    const i = F.info;
    let h = `<div class="card scroll">${sectionTable()}</div>`;
    if (i.kind === 'PE') h += `<div class="card scroll"><table class="tbl"><tr><th>Data directory</th><th>RVA</th><th>Size</th></tr>${i.dirs.filter(d => d.rva).map(d => `<tr><td>${d.name}</td><td>${RE.hex(d.rva)}</td><td class="r">${RE.hex(d.size)}</td></tr>`).join('')}</table></div>`;
    h += `<button class="ghost" data-send="headers">Send headers to AI</button>`;
    $('#sub-headers').innerHTML = h;
  }
  function renderImports() {
    const i = F.info;
    let h = '';
    if (i.kind === 'PE') {
      h += i.imports.map(d => `<details class="dll"><summary>${esc(d.name)} <small>${d.fns.length}</small></summary><div>${d.fns.map(esc).join('<br>')}</div></details>`).join('') || '<p class="note">No imports (packed or manually mapped?).</p>';
      if (i.exports.length) h += `<details class="dll" open><summary>Exports <small>${i.exports.length}</small></summary><div>${i.exports.slice(0, 3000).map(e => `${RE.hex(e.rva)}  ${esc(e.name)}`).join('<br>')}</div></details>`;
    } else if (i.kind === 'ELF') {
      const imp = i.symbols.filter(s => s.imported), exp = i.symbols.filter(s => !s.imported);
      h += `<details class="dll" open><summary>Imported symbols <small>${imp.length}</small></summary><div>${imp.map(s => esc(s.name)).join('<br>') || '—'}</div></details>`;
      h += `<details class="dll"><summary>Exported symbols <small>${exp.length}</small></summary><div>${exp.slice(0, 3000).map(s => RE.hex(s.value) + '  ' + esc(s.name)).join('<br>') || '—'}</div></details>`;
    } else h = '<p class="note">Imports are parsed for PE and ELF.</p>';
    $('#sub-imports').innerHTML = `<div class="card">${h}</div><button class="ghost" data-send="imports">Send imports to AI</button>`;
  }

  let strCache = null, strShown = '';
  function renderStrings() {
    const min = Math.max(3, +$('#strMin').value || 5);
    if (!strCache || strCache.min !== min || strCache.f !== F) strCache = { min, f: F, list: RE.strings(F.u8, min) };
    let list = strCache.list;
    const q = $('#strFilter').value.trim();
    if (q) { let re; try { re = new RegExp(q, 'i'); } catch { re = null; } list = list.filter(s => re ? re.test(s.s) : s.s.toLowerCase().includes(q.toLowerCase())); }
    const shown = list.slice(0, 3000);
    strShown = shown.map(s => `${RE.hx(s.off, 8)} ${s.enc} ${s.s}`).join('\n');
    $('#strOut').textContent = strShown;
    $('#strMeta').textContent = `${list.length} strings${list.length > 3000 ? ' (showing 3000)' : ''} · A = ASCII, W = UTF-16`;
  }
  let strT; $('#strFilter').oninput = () => { clearTimeout(strT); strT = setTimeout(() => F && renderStrings(), 200); };
  $('#strMin').onchange = () => F && renderStrings();

  function addrOf(off) {
    const i = F.info;
    if (i.kind === 'PE') return Number(i.imageBase) + i.offToRva(off);
    if (i.offToVa) return i.offToVa(off);
    return off;
  }
  function renderHex() {
    hexPos = Math.max(0, Math.min(hexPos, Math.max(0, F.u8.length - 1)));
    $('#hexOut').textContent = RE.hexdump(F.u8, hexPos, 256);
    $('#hexOff').value = RE.hex(hexPos);
  }
  $('#hexGo').onclick = () => { if (!F) return; const n = RE.parseNum($('#hexOff').value); if (isNaN(n)) return toast('Bad offset'); hexPos = n & ~15; renderHex(); };
  $('#hexPrev').onclick = () => { if (F) { hexPos = Math.max(0, hexPos - 256); renderHex(); } };
  $('#hexNext').onclick = () => { if (F && hexPos + 256 < F.u8.length) { hexPos += 256; renderHex(); } };

  function resolveOff(n, kind) {
    const i = F.info;
    if (kind === 'off') return n;
    if (i.kind === 'PE') return i.rvaToOff(kind === 'va' ? n - Number(i.imageBase) : n);
    if (i.vaToOff) return i.vaToOff(n);
    return n;
  }
  let lastDs = '', lastPaste = '';
  async function doDisasm(off) {
    const out = $('#dsOut');
    if (off < 0 || off >= F.u8.length) { out.textContent = 'Address is not backed by file data.'; return; }
    const count = Math.min(2000, Math.max(1, +$('#dsCount').value || 80));
    const arch = $('#dsArch').value === 'auto' ? F.arch : $('#dsArch').value;
    out.textContent = 'Disassembling…';
    lastDs = '';
    try { out.textContent = lastDs = await RE.disasm(F.u8.subarray(off, Math.min(F.u8.length, off + count * 16)), addrOf(off), arch, count); }
    catch (e) { out.textContent = String(e.message || e); }
  }
  $('#dsGo').onclick = () => { if (!F) return toast('Open a file first'); const n = RE.parseNum($('#dsAddr').value); if (isNaN(n)) return toast('Bad address'); doDisasm(resolveOff(n, $('#dsKind').value)); };
  $('#dsEntry').onclick = () => {
    if (!F) return toast('Open a file first');
    const i = F.info; let off = -1;
    if (i.kind === 'PE') { off = i.rvaToOff(i.entryRva); $('#dsKind').value = 'rva'; $('#dsAddr').value = RE.hex(i.entryRva); }
    else if (i.kind === 'ELF') { off = i.vaToOff(i.entry); $('#dsKind').value = 'va'; $('#dsAddr').value = RE.hex(i.entry); }
    else if (i.kind === 'Mach-O' && i.entryOff != null) { off = i.entryOff; $('#dsKind').value = 'off'; $('#dsAddr').value = RE.hex(off); }
    else return toast('No entry point for this format');
    doDisasm(off);
  };

  $('#pasteGo').onclick = async () => {
    const raw = $('#pasteBytes').value.replace(/0x/gi, '').replace(/\\x/gi, '').replace(/[^0-9a-f]/gi, '');
    if (!raw || raw.length % 2) return toast('Need an even number of hex digits');
    const bytes = raw.match(/../g).map(h => parseInt(h, 16));
    const base = RE.parseNum($('#pasteBase').value) || 0;
    $('#pasteOut').textContent = 'Disassembling…';
    lastPaste = '';
    try { $('#pasteOut').textContent = lastPaste = await RE.disasm(bytes, base, $('#pasteArch').value, 4000); }
    catch (e) { $('#pasteOut').textContent = String(e.message || e); }
  };

  $$('#subtabs button').forEach(b => b.onclick = () => {
    $$('#subtabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('.sub').forEach(s => s.classList.toggle('on', s.id === 'sub-' + b.dataset.sub));
  });

  function overviewText() {
    const i = F.info;
    let t = `File: ${F.name}\nSize: ${F.u8.length} bytes\nFormat: ${i.kind}${i.is64 != null ? (i.is64 ? ' 64-bit' : ' 32-bit') : ''}\nArch: ${i.machine || '?'}\nEntropy: ${F.ent.toFixed(3)}\nSHA-256: ${F.sha}\n`;
    if (i.kind === 'PE') {
      t += `Type: ${i.isDll ? 'DLL' : 'EXE'}  Subsystem: ${i.subsystem}\nImageBase: ${RE.hex(i.imageBase)}  EntryRVA: ${RE.hex(i.entryRva)}\nTimestamp: ${i.timestamp}\nMitigations: ${i.dllCharsList.join(', ')}\n`;
      t += 'Sections:\n' + i.sections.map(s => `  ${s.name.padEnd(9)} VA ${RE.hex(s.va)} VS ${RE.hex(s.vsize)} RAW ${RE.hex(s.rawSize)} ${s.perm} H=${s.entropy.toFixed(2)}`).join('\n') + '\n';
      t += 'Imports: ' + i.imports.map(d => `${d.name}(${d.fns.length})`).join(', ') + '\n';
    }
    if (i.kind === 'ELF') t += `Type: ${i.type}  Entry: ${RE.hex(i.entry)}\nSections: ${i.sections.map(s => s.name).filter(Boolean).join(' ')}\n`;
    if (i.flags?.length) t += 'Indicators:\n' + i.flags.map(f => '  - ' + f).join('\n');
    return t;
  }
  function importsText() {
    const i = F.info;
    if (i.kind === 'PE') return i.imports.map(d => d.name + ':\n  ' + d.fns.join('\n  ')).join('\n') + (i.exports.length ? '\nExports:\n  ' + i.exports.map(e => RE.hex(e.rva) + ' ' + e.name).join('\n  ') : '');
    if (i.kind === 'ELF') return 'Imported:\n  ' + i.symbols.filter(s => s.imported).map(s => s.name).join('\n  ') + '\nExported:\n  ' + i.symbols.filter(s => !s.imported).map(s => RE.hex(s.value) + ' ' + s.name).join('\n  ');
    return '';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-send]'); if (!b) return;
    const k = b.dataset.send;
    if (k === 'paste') { if (lastPaste) attach('pasted bytes · disasm', `Arch: ${$('#pasteArch').value}\n` + lastPaste); else toast('Disassemble something first'); return; }
    if (!F) return;
    const nm = F.name;
    if (k === 'overview') attach(nm + ' · overview', overviewText());
    if (k === 'headers') attach(nm + ' · headers', overviewText());
    if (k === 'imports') attach(nm + ' · imports', importsText());
    if (k === 'strings') attach(nm + ' · strings', strShown);
    if (k === 'hex') attach(nm + ' · hex @' + RE.hex(hexPos), $('#hexOut').textContent);
    if (k === 'disasm') { if (lastDs) attach(nm + ' · disasm @' + $('#dsAddr').value, `Arch: ${$('#dsArch').value === 'auto' ? F.arch : $('#dsArch').value}\n` + lastDs); else toast('Disassemble something first'); }
  });

  /* ---------------- boot ---------------- */
  fillSettings();
  if (!S.current || !cur()) S.current = S.chats[0]?.id || null;
  renderMsgs(); renderList();
  if (!ready()) setTimeout(() => toast('Start in Settings: pick a provider or an on-device model'), 600);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
