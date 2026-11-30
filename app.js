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
    settings: { engine: 'cloud', preset: 'openrouter', baseUrl: PRESETS[0].url, apiKey: '', model: PRESETS[0].model, deviceModel: DEVICE_MODELS[0][0], system: DEFAULT_PROMPT, temp: 0.2, maxTok: 4096, ctxChars: 60000 },
    chats: [], current: null
  });
  let S;
  try { S = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); S.settings = Object.assign(defaults().settings, S.settings); }
  catch { S = defaults(); }
  let saveT;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Storage full: export and delete old chats'); } }, 250); };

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
    return `<div class="msg ai" data-i="${i}"><div class="who">${esc(m.model || 'AI')}<button data-act="copy">Copy</button><button data-act="retry">Retry</button></div><div class="md">${md(m.content)}</div></div>`;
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
    const modelName = S.settings.engine === 'device' ? S.settings.deviceModel.replace(/-q\d.*$/, '') : S.settings.model;
    const ai = { role: 'assistant', content: '', model: modelName };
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
      else await runCloud(msgs, onDelta);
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
    const m = String(e.message || e);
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
  async function runCloud(messages, onDelta) {
    abortCtl = new AbortController();
    const r = await fetch(base() + '/chat/completions', {
      method: 'POST', headers: headers(), signal: abortCtl.signal,
      body: JSON.stringify({ model: S.settings.model, messages, stream: true, temperature: +S.settings.temp, max_tokens: +S.settings.maxTok })
    });
    if (!r.ok) { let t = await r.text().catch(() => ''); try { t = JSON.parse(t).error?.message || t; } catch { } throw new Error(`HTTP ${r.status}: ${t.slice(0, 400)}`); }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '', inThink = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
        const d = j.choices?.[0]?.delta || {};
        const reason = d.reasoning || d.reasoning_content;
        if (reason) { if (!inThink) { onDelta('<think>'); inThink = true; } onDelta(reason); }
        if (d.content) { if (inThink) { onDelta('</think>\n'); inThink = false; } onDelta(d.content); }
      }
    }
    if (inThink) onDelta('</think>');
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
    else if (ready()) { el.textContent = '● ' + S.settings.model; el.classList.add('ok'); }
    else { el.textContent = S.settings.model && !S.settings.apiKey ? 'Add your API key in Settings' : 'Tap Settings to pick a model'; el.classList.remove('ok'); }
  }
  function fillSettings() {
    const s = S.settings;
    $('#preset').innerHTML = PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    $('#preset').value = s.preset;
    $('#baseUrl').value = s.baseUrl; $('#apiKey').value = s.apiKey; $('#model').value = s.model;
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
    S.settings.preset = p.id; S.settings.baseUrl = p.url; S.settings.model = p.model || '';
    $('#baseUrl').value = p.url; $('#model').value = S.settings.model; $('#modelList').innerHTML = '';
    save(); updateStatus();
  };
  const bindVal = (sel, key, num) => $(sel).addEventListener('input', () => { S.settings[key] = num ? Number($(sel).value) : $(sel).value.trim(); save(); updateStatus(); });
  bindVal('#baseUrl', 'baseUrl'); bindVal('#apiKey', 'apiKey'); bindVal('#model', 'model');
  bindVal('#temp', 'temp', 1); bindVal('#maxTok', 'maxTok', 1); bindVal('#ctxChars', 'ctxChars', 1);
  $('#sysPrompt').addEventListener('input', () => { S.settings.system = $('#sysPrompt').value; save(); });
  $('#btnResetPrompt').onclick = () => { S.settings.system = DEFAULT_PROMPT; $('#sysPrompt').value = DEFAULT_PROMPT; save(); toast('Prompt reset'); };
  $('#deviceModel').onchange = () => { S.settings.deviceModel = $('#deviceModel').value; save(); updateStatus(); };

  $('#btnFetchModels').onclick = async () => {
    const msg = $('#cloudMsg'); msg.className = 'meta'; msg.textContent = 'Fetching…';
    try {
      const r = await fetch(base() + '/models', { headers: headers() });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const ids = (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
      $('#modelList').innerHTML = ids.map(id => `<option value="${esc(id)}">`).join('');
      msg.className = 'meta ok'; msg.textContent = `${ids.length} models found. Tap the Model field and start typing to pick one.`;
    } catch (e) { msg.className = 'meta bad'; msg.textContent = friendlyErr(e); }
  };
  $('#btnTest').onclick = async () => {
    const msg = $('#cloudMsg'); msg.className = 'meta'; msg.textContent = 'Testing…';
    let out = '';
    try { await runCloud([{ role: 'user', content: 'Reply with exactly: ready' }], d => out += d); msg.className = 'meta ok'; msg.textContent = 'Works. Model said: ' + out.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim().slice(0, 80); }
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
