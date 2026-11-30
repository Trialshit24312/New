/* Kovert Lab — in-browser binary analysis (PE / ELF / Mach-O, strings, hex, disasm)
   made by kovert7554. Everything runs locally; files never leave the device. */
(function (global) {
  'use strict';
  const hex = (n, w) => '0x' + (typeof n === 'bigint' ? n.toString(16) : (n >>> 0).toString(16)).padStart(w || 0, '0');
  const hx = (n, w) => (typeof n === 'bigint' ? n.toString(16) : Number(n).toString(16)).padStart(w || 0, '0');

  function entropy(u8, start = 0, end = u8.length) {
    const n = end - start;
    if (n <= 0) return 0;
    const f = new Uint32Array(256);
    for (let i = start; i < end; i++) f[u8[i]]++;
    let e = 0;
    for (let i = 0; i < 256; i++) if (f[i]) { const p = f[i] / n; e -= p * Math.log2(p); }
    return e;
  }

  async function sha256(buf) {
    try {
      const d = await crypto.subtle.digest('SHA-256', buf);
      return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch { return 'unavailable'; }
  }

  function magic(u8) {
    const s = (i, str) => [...str].every((c, k) => u8[i + k] === c.charCodeAt(0));
    if (u8.length >= 2 && s(0, 'MZ')) return 'pe';
    if (u8.length >= 4 && u8[0] === 0x7f && s(1, 'ELF')) return 'elf';
    const m = u8.length >= 4 ? (u8[0] | u8[1] << 8 | u8[2] << 16 | u8[3] << 24) >>> 0 : 0;
    if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(m)) return 'macho';
    if (m === 0xbebafeca || m === 0xcafebabe) return 'fat/java';
    if (s(0, 'PK\x03\x04')) return 'zip';
    if (s(0, '%PDF')) return 'pdf';
    if (s(0, 'dex\n')) return 'dex';
    if (u8[0] === 0x1f && u8[1] === 0x8b) return 'gzip';
    if (s(0, '\0asm')) return 'wasm';
    if (s(0, '\x1bLua')) return 'lua bytecode';
    if (s(0, 'FXAP') || s(0, 'RPF7')) return 'rage archive';
    return 'unknown';
  }

  /* ---------------- PE ---------------- */
  const MACHINES = { 0x14c: 'x86', 0x8664: 'x64', 0xaa64: 'arm64', 0x1c0: 'arm', 0x1c4: 'thumb', 0x200: 'ia64' };
  const SUBSYS = { 1: 'Native', 2: 'Windows GUI', 3: 'Windows CUI', 9: 'WinCE', 10: 'EFI app', 11: 'EFI boot driver', 12: 'EFI runtime driver', 14: 'Xbox', 16: 'Boot app' };
  const DIRS = ['Export', 'Import', 'Resource', 'Exception', 'Security', 'BaseReloc', 'Debug', 'Arch', 'GlobalPtr', 'TLS', 'LoadConfig', 'BoundImport', 'IAT', 'DelayImport', 'CLR', 'Reserved'];

  function parsePE(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const r16 = o => dv.getUint16(o, true), r32 = o => dv.getUint32(o, true), r64 = o => dv.getBigUint64(o, true);
    const pe = { kind: 'PE', flags: [] };
    const lfanew = r32(0x3c);
    if (lfanew + 24 > u8.length || r32(lfanew) !== 0x4550) throw new Error('Bad PE signature');
    const coff = lfanew + 4;
    pe.machineId = r16(coff);
    pe.machine = MACHINES[pe.machineId] || hex(pe.machineId);
    pe.nsec = r16(coff + 2);
    pe.timestamp = r32(coff + 4);
    pe.optSize = r16(coff + 16);
    pe.characteristics = r16(coff + 18);
    pe.isDll = !!(pe.characteristics & 0x2000);
    const opt = coff + 20;
    const m = r16(opt);
    pe.is64 = m === 0x20b;
    pe.entryRva = r32(opt + 16);
    pe.imageBase = pe.is64 ? r64(opt + 24) : BigInt(r32(opt + 28));
    pe.subsystem = SUBSYS[r16(opt + 68)] || r16(opt + 68);
    pe.dllChars = r16(opt + 70);
    const nd = pe.is64 ? r32(opt + 108) : r32(opt + 92);
    const ddOff = opt + (pe.is64 ? 112 : 96);
    pe.dirs = [];
    for (let i = 0; i < Math.min(nd, 16); i++) pe.dirs.push({ name: DIRS[i], rva: r32(ddOff + i * 8), size: r32(ddOff + i * 8 + 4) });
    const sh = opt + pe.optSize;
    pe.sections = [];
    for (let i = 0; i < Math.min(pe.nsec, 96); i++) {
      const o = sh + i * 40;
      if (o + 40 > u8.length) break;
      let name = '';
      for (let k = 0; k < 8 && u8[o + k]; k++) name += String.fromCharCode(u8[o + k]);
      const s = { name, vsize: r32(o + 8), va: r32(o + 12), rawSize: r32(o + 16), raw: r32(o + 20), ch: r32(o + 36) };
      s.perm = (s.ch & 0x40000000 ? 'R' : '-') + (s.ch & 0x80000000 ? 'W' : '-') + (s.ch & 0x20000000 ? 'X' : '-');
      const end = Math.min(u8.length, s.raw + s.rawSize);
      s.entropy = s.raw < u8.length ? entropy(u8, s.raw, end) : 0;
      pe.sections.push(s);
    }
    pe.rvaToOff = rva => {
      for (const s of pe.sections) {
        const span = Math.max(s.vsize, s.rawSize);
        if (rva >= s.va && rva < s.va + span) { const off = rva - s.va + s.raw; return off < u8.length ? off : -1; }
      }
      return rva < (pe.sections[0]?.raw ?? u8.length) ? rva : -1;
    };
    pe.offToRva = off => {
      for (const s of pe.sections) if (off >= s.raw && off < s.raw + s.rawSize) return off - s.raw + s.va;
      return off;
    };
    const cstr = (off, max = 512) => { let s = ''; for (let i = off; i < u8.length && i < off + max && u8[i]; i++) s += String.fromCharCode(u8[i]); return s; };

    // imports
    pe.imports = [];
    const imp = pe.dirs[1];
    if (imp && imp.rva) {
      let d = pe.rvaToOff(imp.rva), guard = 0, total = 0;
      while (d > 0 && d + 20 <= u8.length && guard++ < 512) {
        const oft = r32(d), nameRva = r32(d + 12), ft = r32(d + 16);
        if (!oft && !nameRva && !ft) break;
        const dll = { name: cstr(pe.rvaToOff(nameRva)) || '?', fns: [] };
        let t = pe.rvaToOff(oft || ft);
        const step = pe.is64 ? 8 : 4;
        while (t > 0 && t + step <= u8.length && dll.fns.length < 4000 && total < 20000) {
          const v = pe.is64 ? r64(t) : BigInt(r32(t));
          if (v === 0n) break;
          const ordFlag = pe.is64 ? (v >> 63n) & 1n : (v >> 31n) & 1n;
          if (ordFlag) dll.fns.push('#' + Number(v & 0xffffn));
          else { const h = pe.rvaToOff(Number(v & 0x7fffffffn)); dll.fns.push(h > 0 ? cstr(h + 2) : '?'); }
          t += step; total++;
        }
        pe.imports.push(dll);
        d += 20;
      }
    }
    // exports
    pe.exports = [];
    const ex = pe.dirs[0];
    if (ex && ex.rva) {
      const e = pe.rvaToOff(ex.rva);
      if (e > 0 && e + 40 <= u8.length) {
        pe.exportName = cstr(pe.rvaToOff(r32(e + 12)));
        const nNames = Math.min(r32(e + 24), 20000);
        const fnT = pe.rvaToOff(r32(e + 28)), nameT = pe.rvaToOff(r32(e + 32)), ordT = pe.rvaToOff(r32(e + 36));
        for (let i = 0; i < nNames && nameT > 0; i++) {
          if (nameT + i * 4 + 4 > u8.length) break;
          const nm = cstr(pe.rvaToOff(r32(nameT + i * 4)));
          let rva = 0;
          if (ordT > 0 && fnT > 0) { const ord = r16(ordT + i * 2); if (fnT + ord * 4 + 4 <= u8.length) rva = r32(fnT + ord * 4); }
          pe.exports.push({ name: nm, rva });
        }
      }
    }
    // heuristics
    const names = pe.sections.map(s => s.name.toLowerCase());
    if (names.some(n => n.startsWith('upx'))) pe.flags.push('UPX packed');
    if (names.some(n => /^\.vmp|^vmp/.test(n))) pe.flags.push('VMProtect sections');
    if (names.some(n => /themida|winlice|\.tmd/.test(n))) pe.flags.push('Themida/WinLicense sections');
    if (names.some(n => /enigma/.test(n))) pe.flags.push('Enigma sections');
    if (names.includes('.aspack') || names.includes('.adata')) pe.flags.push('ASPack');
    if (pe.sections.some(s => s.entropy > 7.2)) pe.flags.push('High-entropy section (packed/encrypted?)');
    if (pe.sections.some(s => s.perm === 'RWX')) pe.flags.push('RWX section');
    const nImp = pe.imports.reduce((a, d) => a + d.fns.length, 0);
    if (nImp > 0 && nImp < 12) pe.flags.push('Very few imports');
    if (pe.dirs[9] && pe.dirs[9].rva) pe.flags.push('TLS directory (possible TLS callbacks)');
    if (pe.dirs[14] && pe.dirs[14].rva) pe.flags.push('.NET assembly (use dnSpy/ILSpy)');
    if (pe.dirs[4] && pe.dirs[4].size) pe.flags.push('Authenticode signed');
    const allFns = new Set(pe.imports.flatMap(d => d.fns));
    const anti = ['CheckRemoteDebuggerPresent', 'NtQueryInformationProcess', 'NtSetInformationThread', 'OutputDebugStringA', 'NtQuerySystemInformation'].filter(f => allFns.has(f));
    if (anti.length) pe.flags.push('Anti-debug APIs: ' + anti.join(', '));
    else if (allFns.has('IsDebuggerPresent')) pe.flags.push('IsDebuggerPresent (also used by the MSVC CRT)');
    const inj = ['VirtualAllocEx', 'WriteProcessMemory', 'CreateRemoteThread', 'NtMapViewOfSection', 'SetWindowsHookExA', 'SetWindowsHookExW', 'QueueUserAPC'].filter(f => allFns.has(f));
    if (inj.length) pe.flags.push('Process-memory APIs: ' + inj.join(', '));
    pe.dllCharsList = [[0x40, 'ASLR'], [0x100, 'DEP/NX'], [0x4000, 'CFG'], [0x20, 'High-entropy VA'], [0x400, 'No SEH']].filter(([b]) => pe.dllChars & b).map(([, n]) => n);
    return pe;
  }

  /* ---------------- ELF ---------------- */
  const EMACH = { 3: 'x86', 62: 'x64', 40: 'arm', 183: 'arm64', 8: 'mips', 243: 'riscv' };
  function parseELF(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const is64 = u8[4] === 2, le = u8[5] === 1;
    const r16 = o => dv.getUint16(o, le), r32 = o => dv.getUint32(o, le);
    const rA = o => is64 ? Number(dv.getBigUint64(o, le)) : r32(o);
    const e = { kind: 'ELF', is64, flags: [] };
    e.type = { 1: 'REL', 2: 'EXEC', 3: 'DYN (PIE/shared)', 4: 'CORE' }[r16(16)] || r16(16);
    e.machineId = r16(18);
    e.machine = EMACH[e.machineId] || e.machineId;
    e.entry = rA(24);
    const phoff = rA(is64 ? 32 : 28), shoff = rA(is64 ? 40 : 32);
    const phentsize = r16(is64 ? 54 : 42), phnum = r16(is64 ? 56 : 44);
    const shentsize = r16(is64 ? 58 : 46), shnum = r16(is64 ? 60 : 48), shstrndx = r16(is64 ? 62 : 50);
    e.segments = [];
    for (let i = 0; i < Math.min(phnum, 128); i++) {
      const o = phoff + i * phentsize;
      if (o + phentsize > u8.length) break;
      const type = r32(o);
      const flags = is64 ? r32(o + 4) : r32(o + 24);
      const off = rA(is64 ? o + 8 : o + 4), va = rA(is64 ? o + 16 : o + 8), fsz = rA(is64 ? o + 32 : o + 16), msz = rA(is64 ? o + 40 : o + 20);
      e.segments.push({ type, off, va, fsz, msz, perm: (flags & 4 ? 'R' : '-') + (flags & 2 ? 'W' : '-') + (flags & 1 ? 'X' : '-') });
    }
    e.sections = [];
    const strOf = (base, idx) => { let s = ''; for (let i = base + idx; i < u8.length && u8[i] && s.length < 128; i++) s += String.fromCharCode(u8[i]); return s; };
    if (shoff && shnum && shoff + shnum * shentsize <= u8.length) {
      const so = shoff + shstrndx * shentsize;
      const strBase = so + shentsize <= u8.length ? rA(is64 ? so + 24 : so + 16) : 0;
      for (let i = 0; i < Math.min(shnum, 256); i++) {
        const o = shoff + i * shentsize;
        const name = strOf(strBase, r32(o));
        const fl = rA(o + 8);
        const addr = rA(is64 ? o + 16 : o + 12), off = rA(is64 ? o + 24 : o + 16), size = rA(is64 ? o + 32 : o + 20);
        const type = r32(o + 4);
        e.sections.push({ name, addr, off, size, type, perm: 'R' + (fl & 1 ? 'W' : '-') + (fl & 4 ? 'X' : '-'), entropy: type !== 8 && off < u8.length ? entropy(u8, off, Math.min(u8.length, off + size)) : 0 });
      }
    }
    e.vaToOff = va => {
      for (const s of e.segments) if (s.type === 1 && va >= s.va && va < s.va + s.fsz) return va - s.va + s.off;
      return -1;
    };
    e.offToVa = off => {
      for (const s of e.segments) if (s.type === 1 && off >= s.off && off < s.off + s.fsz) return off - s.off + s.va;
      return off;
    };
    // dynamic symbols (imports/exports)
    e.symbols = [];
    const dynsym = e.sections.find(s => s.name === '.dynsym'), dynstr = e.sections.find(s => s.name === '.dynstr');
    if (dynsym && dynstr) {
      const ent = is64 ? 24 : 16;
      for (let i = 1; i < Math.min(dynsym.size / ent, 20000); i++) {
        const o = dynsym.off + i * ent;
        if (o + ent > u8.length) break;
        const nm = strOf(dynstr.off, r32(o));
        const shndx = r16(is64 ? o + 6 : o + 14);
        const value = rA(is64 ? o + 8 : o + 4);
        if (nm) e.symbols.push({ name: nm, imported: shndx === 0, value });
      }
    }
    if (!e.sections.length) e.flags.push('No section headers (stripped/packed?)');
    if (e.sections.some(s => s.name.toLowerCase().includes('upx')) || findAscii(u8, 'UPX!')) e.flags.push('UPX packed');
    if (!e.sections.some(s => s.name === '.symtab')) e.flags.push('Stripped (no .symtab)');
    if (e.segments.some(s => s.type === 1 && s.perm === 'RWX')) e.flags.push('RWX segment');
    const imps = new Set(e.symbols.filter(s => s.imported).map(s => s.name));
    const anti = ['ptrace', 'prctl'].filter(f => imps.has(f));
    if (anti.length) e.flags.push('Anti-debug candidates: ' + anti.join(', '));
    return e;
  }

  /* ---------------- Mach-O (header only) ---------------- */
  function parseMachO(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const m = dv.getUint32(0, true);
    const le = m === 0xfeedface || m === 0xfeedfacf;
    const is64 = m === 0xfeedfacf || m === 0xcffaedfe;
    const cpu = dv.getUint32(4, le);
    const CPUS = { 7: 'x86', 0x01000007: 'x64', 12: 'arm', 0x0100000c: 'arm64' };
    const o = { kind: 'Mach-O', is64, machine: CPUS[cpu] || hex(cpu), filetype: dv.getUint32(12, le), ncmds: dv.getUint32(16, le), segments: [], flags: [] };
    let p = is64 ? 32 : 28;
    for (let i = 0; i < Math.min(o.ncmds, 512) && p + 8 <= u8.length; i++) {
      const cmd = dv.getUint32(p, le), size = dv.getUint32(p + 4, le);
      if (cmd === 0x19 || cmd === 0x1) {
        let name = ''; for (let k = 0; k < 16 && u8[p + 8 + k]; k++) name += String.fromCharCode(u8[p + 8 + k]);
        const va = is64 ? Number(dv.getBigUint64(p + 24, le)) : dv.getUint32(p + 24, le);
        const vsz = is64 ? Number(dv.getBigUint64(p + 32, le)) : dv.getUint32(p + 28, le);
        const off = is64 ? Number(dv.getBigUint64(p + 40, le)) : dv.getUint32(p + 32, le);
        const fsz = is64 ? Number(dv.getBigUint64(p + 48, le)) : dv.getUint32(p + 36, le);
        o.segments.push({ name, va, vsz, off, fsz });
      }
      if (cmd === 0x80000028) o.entryOff = Number(dv.getBigUint64(p + 8, le));
      if (!size) break;
      p += size;
    }
    o.vaToOff = va => { for (const s of o.segments) if (s.fsz && va >= s.va && va < s.va + s.fsz) return va - s.va + s.off; return -1; };
    o.offToVa = off => { for (const s of o.segments) if (s.fsz && off >= s.off && off < s.off + s.fsz) return off - s.off + s.va; return off; };
    return o;
  }

  function findAscii(u8, str) {
    const c0 = str.charCodeAt(0);
    outer: for (let i = 0; i < u8.length - str.length; i++) {
      if (u8[i] !== c0) continue;
      for (let k = 1; k < str.length; k++) if (u8[i + k] !== str.charCodeAt(k)) continue outer;
      return true;
    }
    return false;
  }

  /* ---------------- strings ---------------- */
  function strings(u8, min = 5, cap = 20000) {
    const out = [];
    const pr = b => (b >= 0x20 && b < 0x7f) || b === 9;
    let st = -1;
    for (let i = 0; i <= u8.length; i++) {
      if (i < u8.length && pr(u8[i])) { if (st < 0) st = i; }
      else if (st >= 0) {
        if (i - st >= min) { out.push({ off: st, enc: 'A', s: String.fromCharCode.apply(null, u8.subarray(st, Math.min(i, st + 400))) }); if (out.length >= cap) return out; }
        st = -1;
      }
    }
    // UTF-16LE
    for (let align = 0; align < 2; align++) {
      st = -1; let buf = '';
      for (let i = align; i + 1 <= u8.length; i += 2) {
        const ok = i + 1 < u8.length && u8[i + 1] === 0 && pr(u8[i]);
        if (ok) { if (st < 0) { st = i; buf = ''; } if (buf.length < 400) buf += String.fromCharCode(u8[i]); }
        else if (st >= 0) { if ((i - st) / 2 >= min) { out.push({ off: st, enc: 'W', s: buf }); if (out.length >= cap) return out; } st = -1; }
      }
    }
    out.sort((a, b) => a.off - b.off);
    return out;
  }

  /* ---------------- hexdump ---------------- */
  function hexdump(u8, start, len = 256, base) {
    const lines = [];
    const end = Math.min(u8.length, start + len);
    for (let o = start; o < end; o += 16) {
      const row = u8.subarray(o, Math.min(o + 16, end));
      let h = '', a = '';
      for (let i = 0; i < 16; i++) {
        if (i < row.length) { h += row[i].toString(16).padStart(2, '0') + ' '; a += row[i] >= 0x20 && row[i] < 0x7f ? String.fromCharCode(row[i]) : '.'; }
        else h += '   ';
        if (i === 7) h += ' ';
      }
      const addr = base != null ? hx(base(o), 8) : hx(o, 8);
      lines.push(addr + '  ' + h + ' ' + a);
    }
    return lines.join('\n');
  }

  /* ---------------- disassembly (Capstone via WASM) ---------------- */
  let csPromise = null;
  function loadCapstone() {
    if (csPromise) return csPromise;
    csPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@alexaltea/capstone-js@5.0.9/dist/capstone.js';
      s.onload = () => { global.MCapstone().then(res, rej); };
      s.onerror = () => { csPromise = null; rej(new Error('Could not load the disassembler (offline?)')); };
      document.head.appendChild(s);
    });
    return csPromise;
  }
  async function disasm(bytes, addr, arch, max = 200) {
    const cs = await loadCapstone();
    const A = { x64: [cs.ARCH_X86, cs.MODE_64], x86: [cs.ARCH_X86, cs.MODE_32], arm64: [cs.ARCH_ARM64, cs.MODE_ARM], arm: [cs.ARCH_ARM, cs.MODE_ARM], thumb: [cs.ARCH_ARM, cs.MODE_THUMB] }[arch] || [cs.ARCH_X86, cs.MODE_64];
    const d = new cs.Capstone(A[0], A[1]);
    try {
      const ins = d.disasm(Array.from(bytes), addr, max);
      const w = arch === 'x64' || arch === 'arm64' ? 12 : 8;
      return ins.map(i => {
        const b = i.bytes.map(x => x.toString(16).padStart(2, '0')).join(' ');
        return hx(BigInt(i.address), w) + '  ' + b.padEnd(arch.startsWith('x') ? 30 : 12) + '  ' + (i.mnemonic + ' ' + i.op_str).trim();
      }).join('\n') || '(no instructions decoded)';
    } finally { d.close(); }
  }

  function parse(u8) {
    const t = magic(u8);
    try {
      if (t === 'pe') return parsePE(u8);
      if (t === 'elf') return parseELF(u8);
      if (t === 'macho') return parseMachO(u8);
    } catch (e) { return { kind: t.toUpperCase(), error: e.message, flags: [] }; }
    return { kind: t, flags: [] };
  }

  function parseNum(s) {
    s = String(s || '').trim().replace(/_/g, '');
    if (!s) return NaN;
    if (/^0x[0-9a-f]+$/i.test(s)) return Number(BigInt(s));
    if (/^[0-9a-f]+h$/i.test(s)) return Number(BigInt('0x' + s.slice(0, -1)));
    if (/^\d+$/.test(s)) return Number(s);
    if (/^[0-9a-f]+$/i.test(s)) return Number(BigInt('0x' + s));
    return NaN;
  }

  global.RE = { entropy, sha256, magic, parse, strings, hexdump, disasm, loadCapstone, hex, hx, parseNum };
})(window);
