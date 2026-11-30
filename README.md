# Kovert Lab

A private reverse-engineering workbench with an AI assistant built for your phone. Made by **kovert7554**.

It's a static website with no server and no account. Your chats, settings and API key are stored only in your phone's browser. Files you analyze are read in the browser and never uploaded. The only thing that goes out is your chat, and it goes to the model endpoint you choose.

## What it does

**Chat**
- Works with any OpenAI-compatible endpoint: OpenRouter, Groq, Together, DeepSeek, Mistral, the Hugging Face router, or your own PC running Ollama or LM Studio.
- Can also run a small model **on the phone itself** through WebGPU (WebLLM). After the first download it works offline.
- **Fetch model list** loads every chat model your key can use into a searchable dropdown, with top picks first.
- **⚡ Auto mode** ranks the models and uses the best one. If a model errors, runs out of credits, hits a rate limit or disappears, Auto switches to the next one mid-request and benches the failed model for a while. Out-of-credit errors switch Auto to free models for 30 minutes. You can also lock Auto to free models only. Content-moderation and bad-key errors are reported to you instead of being retried on another model.
- Responses stream in, with markdown, code blocks you can copy, and collapsible reasoning for thinking models.
- The system prompt, temperature, max tokens and context budget are all editable.
- Chats are saved and searchable. You can export or import them as JSON.

**Analyze** (all of it runs in your browser)
- Parses PE files (.exe, .dll, .sys): headers, sections with entropy and permissions, data directories, imports, exports, mitigations (ASLR, DEP, CFG), and compile timestamp.
- Flags signs of packing or protection: UPX, VMProtect, Themida, Enigma, ASPack, high-entropy or RWX sections, TLS callbacks, .NET, anti-debug APIs, and process-memory APIs.
- Parses ELF (sections, segments, dynamic symbols) and Mach-O (segments, entry point).
- Extracts ASCII and UTF-16 strings, with a regex filter.
- Paged hex viewer.
- Capstone disassembler (x86, x64, ARM, ARM64, Thumb). You can address by file offset, RVA or VA, or jump straight to the entry point.
- Disassembles pasted hex bytes.
- Every panel has **Send to AI**, which attaches the output to your next chat message.

## Put it on GitHub Pages (from your phone)

1. Put these files at the top level of a GitHub repo (no folders). Public repos get Pages for free.
2. In the repo, open **Settings → Pages**.
3. Under **Build and deployment**, set Source to **Deploy from a branch**, Branch to **main**, folder **/ (root)**, then tap **Save**.
4. After about a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.
5. Add it to your home screen so it opens like an app:
   - **iPhone (Safari):** tap Share, then **Add to Home Screen**.
   - **Android (Chrome):** tap ⋮, then **Add to Home screen** or **Install app**.

## Hook up a model

### Option A: API provider (best quality, easiest)
1. Make an account with a provider and create an API key. OpenRouter is the easiest because it gives you one key for hundreds of models, including open-weight ones.
2. In Kovert Lab, open **Settings**, pick the provider, paste your key, then tap **Fetch model list**. Leave the model on **⚡ Auto** or choose one from the dropdown.
3. Tap **Test**.

Your key stays in this browser only. Export files never include it.

### Option B: On this phone
1. In **Settings**, choose **On this phone**, pick a model, and tap **Download & load**.
2. You need a browser with WebGPU: Chrome on Android, or Safari on iOS 26 or newer.
3. These are small models (0.5–4B parameters), so they're good for quick explanations but much weaker than API models. Keep attachments short.

### Option C: Your own PC (Ollama or LM Studio)
GitHub Pages runs over HTTPS, so your phone needs to reach your PC over HTTPS too.
1. On the PC, allow browser requests and start Ollama:
   - Windows (PowerShell): `setx OLLAMA_ORIGINS "*"`, then restart Ollama.
2. Expose it over HTTPS. Pick one:
   - Tailscale: `tailscale funnel 11434`
   - Cloudflare: `cloudflared tunnel --url http://localhost:11434`
3. In Kovert Lab, choose **My PC**, set Base URL to `https://<your-tunnel-host>/v1`, and set Model to the name you pulled (for example `qwen2.5-coder:14b`).

Anyone who has the tunnel URL can use your model, so put it behind Tailscale or Cloudflare Access if you leave it running.

## Files

| File | What it is |
|---|---|
| `index.html` | App shell |
| `style.css` | Phone-first dark theme |
| `app.js` | Chat, model engines, settings, storage, Analyze UI |
| `re.js` | PE/ELF/Mach-O parsing, strings, hexdump, disassembler loader |
| `marked.umd.js`, `purify.min.js` | Bundled markdown renderer and sanitizer |
| `sw.js`, `manifest.webmanifest`, icons | Lets you install it as an app and open it offline |

Capstone (`@alexaltea/capstone-js`) and WebLLM load from jsDelivr the first time you use them, then get cached.

## Troubleshooting
- **"Could not reach the endpoint"**: Check the base URL. Some providers block browser (CORS) requests. OpenRouter, Groq and the Hugging Face router allow them.
- **The site didn't update after a push**: Close and reopen the app. Your own files load network-first.
- **The on-device model won't load**: Your browser has no WebGPU, or the phone is out of memory. Try a smaller model.
