// ==UserScript==
// @name         B站网页增强 · 评论/推荐折叠开关 / 时间轴评论树 / IP属地 / 阿瓦隆检测
// @namespace    https://github.com/ShiauPa46/BiliWebEnhance
// @version      1.1.2
// @description  支持视频、番剧、影视页：一键折叠/展开评论区与相关推荐；可折叠时间轴评论树（准确时间、分批展开、表情回复、链接自动识别与视频标题解析、字体与字间距调节）；评论区与用户主页 IP 属地显示；阿瓦隆吞评检测；简介 sm 号跳转修复。
// @author       ShiauPa46
// @license      MIT
// @homepageURL  https://github.com/ShiauPa46/BiliWebEnhance
// @supportURL   https://github.com/ShiauPa46/BiliWebEnhance/issues
// @updateURL    https://raw.githubusercontent.com/ShiauPa46/BiliWebEnhance/main/BiliWebEnhance.user.js
// @downloadURL  https://raw.githubusercontent.com/ShiauPa46/BiliWebEnhance/main/BiliWebEnhance.user.js
// @match        https://www.bilibili.com/*
// @match        https://space.bilibili.com/*
// @match        https://t.bilibili.com/*
// @match        https://live.bilibili.com/*
// @exclude      https://member.bilibili.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_addStyle
// @grant        unsafeWindow
// @connect      api.bilibili.com
// @connect      app.bilibili.com
// @connect      passport.bilibili.com
// @connect      b23.tv
// @connect      www.bilibili.com
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const VER = '1.1.2';
  const PW = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
  const LOG_PREFIX = '[BiliWebEnhance]';

  function log(...args) {
    try { console.log(LOG_PREFIX, ...args); } catch (_) {}
  }

  /* ==========================================================================
   * 0. 配置与持久化存储
   * ========================================================================== */
  const DEFAULTS = {
    rememberToggles: false,   // 默认关闭：每次打开视频/番剧/影视页，评论区与相关推荐均默认显示
    lastCommentsOpen: true,   // 仅在 rememberToggles=true 时生效
    lastRecommendOpen: true,  // 仅在 rememberToggles=true 时生效
    commentView: 'tree',          // 'tree' | 'native'
    commentFont: 'bili',          // 'bili'(B站默认,默认) | 'browser'(浏览器设置) | 'system'(跟随系统默认)
    commentLetterSpacing: '0.8px',// 评论区字间距：'0px' | '0.4px' | '0.8px'(默认) | '1.2px'
    enableHideControls: true,     // 视频/番剧/影视页评论区与推荐折叠开关功能
    enableCommentIp: true,    // 评论区 IP 属地显示
    enableAvalon: true,       // 阿瓦隆吞评检测
    enableSpaceIp: true,      // 用户主页 IP 属地显示
    autoExpandMax: 3,         // 树状评论自动展开的小楼回复数上限（0 表示不自动展开）
    replyBatchSize: 10,       // 点击展开回复时每次加载条数（避免一次展开过多）
    showFab: true,            // 右下角快捷悬浮胶囊
  };

  function getCfg(key) {
    try {
      const v = GM_getValue('bwe_' + key, undefined);
      return v === undefined ? DEFAULTS[key] : v;
    } catch (_) {
      return DEFAULTS[key];
    }
  }

  function setCfg(key, val) {
    try { GM_setValue('bwe_' + key, val); } catch (_) {}
  }

  /* ==========================================================================
   * 1. 基础工具函数
   * ========================================================================== */
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const ENT_MAP = { quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  const safeCodePoint = (n, all) => {
    if (!(n > 0 && n <= 0x10ffff) || (n >= 0xd800 && n <= 0xdfff)) return all;
    try { return String.fromCodePoint(n); } catch (_) { return all; }
  };
  const unent = (s) => String(s == null ? '' : s)
    .replace(/&#(\d{1,7});/g, (m, d) => safeCodePoint(+d, m))
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => safeCodePoint(parseInt(h, 16), m))
    .replace(/&(quot|apos|lt|gt|nbsp);/gi, (m, n) => ENT_MAP[n.toLowerCase()] || m)
    .replace(/&amp;/gi, '&');

  function el(tag, cls, html) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '亿';
    if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
    return String(n);
  }

  function fmtTime(ts) {
    const n = Number(ts) || 0;
    if (n <= 0) return '';
    const t = new Date(n * 1000);
    const Y = t.getFullYear();
    const M = String(t.getMonth() + 1).padStart(2, '0');
    const D = String(t.getDate()).padStart(2, '0');
    const h = String(t.getHours()).padStart(2, '0');
    const m = String(t.getMinutes()).padStart(2, '0');
    const s = String(t.getSeconds()).padStart(2, '0');
    return `${Y}-${M}-${D} ${h}:${m}:${s}`;
  }

  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function extractIpLocation(reply, keepPrefix) {
    const loc = reply && reply.reply_control && reply.reply_control.location;
    if (!loc) return '';
    const str = String(loc).trim();
    if (keepPrefix) return str;
    return str.replace(/^IP属地[:：]\s*/, '').trim();
  }

  function fixAcgTvUrl(url) {
    if (!url) return url;
    const s = String(url).trim();
    const mNico = s.match(/^(?:https?:)?\/\/(?:www\.)?acg\.tv\/((?:sm|nm|so)\d+)(.*)$/i);
    if (mNico) return `https://www.nicovideo.jp/watch/${mNico[1].toLowerCase()}${mNico[2] || ''}`;
    const mAv = s.match(/^(?:https?:)?\/\/(?:www\.)?acg\.tv\/(av\d+)(.*)$/i);
    if (mAv) return `https://www.bilibili.com/video/${mAv[1].toLowerCase()}${mAv[2] || ''}`;
    return s;
  }

  function trimUrlTrailing(rawUrl) {
    let url = String(rawUrl || '');
    let trail = '';
    while (url.length > 0) {
      const ch = url[url.length - 1];
      if (/[.,;:!?'"`~>\]}，。；：！？）】》」』、]/.test(ch)) {
        trail = ch + trail;
        url = url.slice(0, -1);
      } else if (ch === ')') {
        const opens = (url.match(/\(/g) || []).length;
        const closes = (url.match(/\)/g) || []).length;
        if (closes > opens) {
          trail = ch + trail;
          url = url.slice(0, -1);
        } else {
          break;
        }
      } else {
        break;
      }
    }
    return { url, trail };
  }

  const VIDEO_LINK_ICON = '<svg class="tl-vicon" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.2" y="2.6" width="13.6" height="10.8" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M6.6 5.6L10.8 8L6.6 10.4Z" fill="currentColor"/></svg>';

  function isDarkTheme() {
    try {
      const root = document.documentElement;
      const body = document.body;
      if (root.dataset.theme === 'dark' || root.classList.contains('dark') ||
          (body && body.classList.contains('dark'))) return true;
      const lumOf = (node) => {
        if (!node) return null;
        const c = getComputedStyle(node).backgroundColor || '';
        const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(c);
        if (!m) return null;
        const a = m[4] === undefined ? 1 : Number(m[4]);
        if (a < 0.5) return null;
        return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
      };
      const lum = lumOf(body) != null ? lumOf(body) : lumOf(root);
      if (lum != null) return lum < 0.5;
    } catch (_) {}
    return false;
  }

  function copyText(text) {
    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(text, 'text');
        return Promise.resolve(true);
      }
    } catch (_) {}
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  let toastEl = null;
  let toastTimer = 0;
  function toast(msg, type) {
    try {
      if (!toastEl || !toastEl.isConnected) {
        toastEl = el('div');
        toastEl.id = 'bwe-toast';
        (document.body || document.documentElement).appendChild(toastEl);
      }
      toastEl.textContent = msg;
      toastEl.dataset.type = type || 'info';
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (toastEl) toastEl.classList.remove('show');
      }, 2400);
    } catch (_) {}
  }

  function onDomReady(fn) {
    if (document.readyState !== 'loading') {
      fn();
    } else {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    }
  }

  /* 判断页面框架（Vue 2/3 SSR 或 Next.js）是否已完成水合，避免水合前修改 #app/#__next 内 DOM
   * 触发 Vue 放弃水合并整棵重建（会导致 #biliMainHeader 顶部栏及已插入按钮闪一下后消失）。 */
  let hydratedAt = 0;
  let pageLoadedAt = 0;
  if (document.readyState === 'complete') {
    pageLoadedAt = Date.now();
  } else {
    window.addEventListener('load', () => { pageLoadedAt = Date.now(); }, { once: true });
  }

  function isAppHydrated() {
    const now = Date.now();
    // 兜底：window.load 完成超过 3.5 秒后无论如何放行
    if (pageLoadedAt && now - pageLoadedAt > 3500) return true;

    const app = document.getElementById('app');
    if (app) {
      // Vue 2 SSR 水合完成前会保留 data-server-rendered="true"，水合完成后会移除它
      if (app.hasAttribute('data-server-rendered')) return false;
      const hasVue = !!(app.__vue__ || app.__vue_app__ || (PW.document && PW.document.getElementById('app') && (PW.document.getElementById('app').__vue__ || PW.document.getElementById('app').__vue_app__)));
      if (!hasVue && document.readyState !== 'complete') return false;
      if (!hydratedAt) hydratedAt = now;
      return (now - hydratedAt) >= 350;
    }

    const next = document.getElementById('__next');
    if (next) {
      if (document.readyState !== 'complete' && !document.querySelector('bili-comments')) return false;
      if (!hydratedAt) hydratedAt = now;
      return (now - hydratedAt) >= 300;
    }

    return document.readyState !== 'loading';
  }

  /* ==========================================================================
   * 2. 纯 JS MD5 + 纯 JS 二维码编码器 (零外部依赖)
   * ========================================================================== */
  const md5 = (function () {
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const enc = new TextEncoder();
    return function (input) {
      const msg = typeof input === 'string' ? enc.encode(input) : input;
      const len = msg.length;
      const bitLen = len * 8;
      const paddedLen = (((len + 8) >> 6) + 1) << 6;
      const buf = new Uint8Array(paddedLen);
      buf.set(msg);
      buf[len] = 0x80;
      const view = new DataView(buf.buffer);
      view.setUint32(paddedLen - 8, bitLen >>> 0, true);
      view.setUint32(paddedLen - 4, Math.floor(bitLen / 4294967296) >>> 0, true);

      let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
      const M = new Uint32Array(16);
      for (let off = 0; off < paddedLen; off += 64) {
        for (let i = 0; i < 16; i++) M[i] = view.getUint32(off + i * 4, true);
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
          let F, g;
          if (i < 16) { F = (B & C) | (~B & D); g = i; }
          else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
          else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
          else { F = C ^ (B | ~D); g = (7 * i) & 15; }
          const tmp = D;
          D = C;
          C = B;
          const x = (A + F + K[i] + M[g]) >>> 0;
          B = (B + ((x << S[i]) | (x >>> (32 - S[i])))) >>> 0;
          A = tmp;
        }
        a0 = (a0 + A) >>> 0;
        b0 = (b0 + B) >>> 0;
        c0 = (c0 + C) >>> 0;
        d0 = (d0 + D) >>> 0;
      }
      const out = new Uint8Array(16);
      const ov = new DataView(out.buffer);
      ov.setUint32(0, a0, true);
      ov.setUint32(4, b0, true);
      ov.setUint32(8, c0, true);
      ov.setUint32(12, d0, true);
      return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
    };
  })();

  /* 纯 JS QR 码编码器 (Byte 模式, ECC Level M, Version 1..10, 最多 213 字节) */
  const encodeQR = (function () {
    const SPECS = [
      null,
      [1, 26, 10, 1, 16, 0, 0, []],
      [2, 44, 16, 1, 28, 0, 0, [6, 18]],
      [3, 70, 26, 1, 44, 0, 0, [6, 22]],
      [4, 100, 18, 2, 32, 0, 0, [6, 26]],
      [5, 134, 24, 2, 43, 0, 0, [6, 30]],
      [6, 172, 16, 4, 27, 0, 0, [6, 34]],
      [7, 196, 18, 4, 31, 0, 0, [6, 22, 38]],
      [8, 242, 22, 2, 38, 2, 39, [6, 24, 42]],
      [9, 292, 22, 3, 36, 2, 37, [6, 26, 46]],
      [10, 346, 26, 4, 43, 1, 44, [6, 28, 50]],
    ];
    const GF_EXP = new Uint8Array(512);
    const GF_LOG = new Uint8Array(256);
    {
      let x = 1;
      for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
    }
    const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];

    function rsGenerator(deg) {
      let poly = [1];
      for (let i = 0; i < deg; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = GF_EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsCompute(data, ecLen) {
      const gen = rsGenerator(ecLen);
      const rem = new Uint8Array(ecLen);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        rem.copyWithin(0, 1);
        rem[ecLen - 1] = 0;
        if (factor !== 0) {
          for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
      return rem;
    }

    function formatBits(mask) {
      const data = mask & 7; // ECC Level M = 0b00
      let rem = data << 10;
      for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
      }
      return ((data << 10) | rem) ^ 0x5412;
    }

    function versionBits(ver) {
      let rem = ver << 12;
      for (let i = 17; i >= 12; i--) {
        if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
      }
      return (ver << 12) | rem;
    }

    function maskCond(mask, r, c) {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return false;
      }
    }

    function penalty(mat, size) {
      let score = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (mat[r][c] === mat[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (mat[r][c] === mat[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = mat[r][c];
          if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) score += 3;
        }
      }
      let dark = 0;
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (mat[r][c]) dark++;
      score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
      return score;
    }

    return function (text) {
      const bytes = new TextEncoder().encode(text);
      let spec = null;
      for (let v = 1; v <= 10; v++) {
        const s = SPECS[v];
        const totalDataCW = s[3] * s[4] + s[5] * s[6];
        const neededBits = 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
        if (neededBits <= totalDataCW * 8) { spec = s; break; }
      }
      if (!spec) throw new Error('QR data too long');
      const [ver, , ecLen, g1B, g1D, g2B, g2D, aligns] = spec;
      const totalDataCW = g1B * g1D + g2B * g2D;

      const bits = [];
      const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      pushBits(0b0100, 4);
      pushBits(bytes.length, ver < 10 ? 8 : 16);
      for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
      const maxBits = totalDataCW * 8;
      for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
      while (bits.length % 8 !== 0) bits.push(0);

      const dataCW = new Uint8Array(totalDataCW);
      for (let i = 0; i < bits.length / 8; i++) {
        let b = 0;
        for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
        dataCW[i] = b;
      }
      let padIdx = 0;
      for (let i = bits.length / 8; i < totalDataCW; i++) {
        dataCW[i] = (padIdx++ & 1) ? 0x11 : 0xec;
      }

      const dataBlocks = [], ecBlocks = [];
      let pos = 0;
      for (let i = 0; i < g1B; i++) {
        const blk = dataCW.subarray(pos, pos + g1D); pos += g1D;
        dataBlocks.push(blk); ecBlocks.push(rsCompute(blk, ecLen));
      }
      for (let i = 0; i < g2B; i++) {
        const blk = dataCW.subarray(pos, pos + g2D); pos += g2D;
        dataBlocks.push(blk); ecBlocks.push(rsCompute(blk, ecLen));
      }

      const codewords = [];
      const maxDataLen = Math.max(g1D, g2D);
      for (let i = 0; i < maxDataLen; i++) {
        for (let b = 0; b < dataBlocks.length; b++) if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
      }
      for (let i = 0; i < ecLen; i++) {
        for (let b = 0; b < ecBlocks.length; b++) codewords.push(ecBlocks[b][i]);
      }

      const size = ver * 4 + 17;
      const base = Array.from({ length: size }, () => new Uint8Array(size));
      const func = Array.from({ length: size }, () => new Uint8Array(size));
      const setF = (r, c, v) => {
        if (r >= 0 && r < size && c >= 0 && c < size) { base[r][c] = v ? 1 : 0; func[r][c] = 1; }
      };

      const drawFinder = (tr, tc) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = tr + dr, c = tc + dc;
            if (r < 0 || r >= size || c < 0 || c >= size) continue;
            const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
              (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
            setF(r, c, dark);
          }
        }
      };
      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      for (let i = 0; i < aligns.length; i++) {
        for (let j = 0; j < aligns.length; j++) {
          const ar = aligns[i], ac = aligns[j];
          if ((i === 0 && j === 0) || (i === 0 && j === aligns.length - 1) || (i === aligns.length - 1 && j === 0)) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) setF(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }

      for (let i = 8; i < size - 8; i++) {
        if (!func[6][i]) setF(6, i, i % 2 === 0);
        if (!func[i][6]) setF(i, 6, i % 2 === 0);
      }

      setF(size - 8, 8, 1);
      for (let i = 0; i <= 8; i++) {
        if (!func[8][i]) setF(8, i, 0);
        if (!func[i][8]) setF(i, 8, 0);
      }
      for (let i = 0; i < 8; i++) {
        if (!func[8][size - 1 - i]) setF(8, size - 1 - i, 0);
        if (!func[size - 1 - i][8]) setF(size - 1 - i, 8, 0);
      }

      if (ver >= 7) {
        const vb = versionBits(ver);
        for (let i = 0; i < 18; i++) {
          const bit = (vb >>> i) & 1;
          const a = Math.floor(i / 3), b = size - 11 + (i % 3);
          setF(a, b, bit);
          setF(b, a, bit);
        }
      }

      const dataBits = [];
      for (let i = 0; i < codewords.length; i++) {
        for (let j = 7; j >= 0; j--) dataBits.push((codewords[i] >>> j) & 1);
      }
      let bi = 0, upward = true;
      for (let col = size - 1; col >= 1; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < size; step++) {
          const r = upward ? (size - 1 - step) : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (!func[r][c]) base[r][c] = bi < dataBits.length ? dataBits[bi++] : 0;
          }
        }
        upward = !upward;
      }

      let bestMat = null, bestScore = Infinity;
      for (let m = 0; m < 8; m++) {
        const mat = base.map((row) => row.slice());
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) if (!func[r][c] && maskCond(m, r, c)) mat[r][c] ^= 1;
        }
        const fb = formatBits(m);
        for (let i = 0; i <= 5; i++) mat[8][i] = (fb >>> (14 - i)) & 1;
        mat[8][7] = (fb >>> 8) & 1;
        mat[8][8] = (fb >>> 7) & 1;
        mat[7][8] = (fb >>> 6) & 1;
        for (let i = 9; i < 15; i++) mat[14 - i][8] = (fb >>> (14 - i)) & 1;
        for (let i = 0; i < 8; i++) mat[8][size - 1 - i] = (fb >>> i) & 1;
        for (let i = 0; i < 7; i++) mat[size - 1 - i][8] = (fb >>> (14 - i)) & 1;

        const sc = penalty(mat, size);
        if (sc < bestScore) { bestScore = sc; bestMat = mat; }
      }
      return { size, data: bestMat };
    };
  })();

  /* ==========================================================================
   * 3. B站 API 请求层 + WBI 签名
   * ========================================================================== */
  const WBI_MIXIN_TAB = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
  ];
  let wbiCache = { key: '', ts: 0 };

  function gmRequest(opt) {
    return new Promise((resolve, reject) => {
      try {
        GM_xmlhttpRequest({
          timeout: 15000,
          ...opt,
          onload(res) { resolve(res); },
          onerror() { reject(new Error('网络错误')); },
          ontimeout() { reject(new Error('请求超时')); },
          onabort() { reject(new Error('请求取消')); },
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  async function biliApi(method, path, params, extraOpt) {
    const qs = new URLSearchParams(params || {}).toString();
    const isGet = method === 'GET';
    const url = (path.startsWith('http') ? path : 'https://api.bilibili.com' + path) +
      (isGet && qs ? (path.includes('?') ? '&' : '?') + qs : '');
    const opt = {
      method,
      url,
      withCredentials: !(extraOpt && extraOpt.anonymous),
      anonymous: !!(extraOpt && extraOpt.anonymous),
      headers: Object.assign({
        Referer: 'https://www.bilibili.com/',
      }, isGet ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }, extraOpt && extraOpt.headers),
    };
    if (!isGet) opt.data = qs;
    const res = await gmRequest(opt);
    let j;
    try { j = JSON.parse(res.responseText); } catch (_) { throw new Error('接口响应解析失败'); }
    if (extraOpt && extraOpt.rawJson) return j;
    if (j.code !== 0) {
      const err = new Error((j.message || '请求失败') + '(' + j.code + ')');
      err.biliCode = j.code;
      throw err;
    }
    return j.data;
  }

  async function getWbiMixinKey() {
    if (wbiCache.key && Date.now() - wbiCache.ts < 3600 * 1000) return wbiCache.key;
    let imgUrl = '', subUrl = '';
    try {
      const raw = localStorage.getItem('wbi_img_urls');
      if (raw && raw.includes('-')) {
        const parts = raw.split('-');
        imgUrl = parts[0];
        subUrl = parts[1];
      }
    } catch (_) {}
    if (!imgUrl || !subUrl) {
      const j = await biliApi('GET', '/x/web-interface/nav', null, { rawJson: true });
      imgUrl = (j && j.data && j.data.wbi_img && j.data.wbi_img.img_url) || '';
      subUrl = (j && j.data && j.data.wbi_img && j.data.wbi_img.sub_url) || '';
    }
    const base = (u) => {
      const m = String(u).match(/\/([^/]+?)(?:\.[^./]+)?$/);
      return m ? m[1] : '';
    };
    const orig = base(imgUrl) + base(subUrl);
    if (orig.length < 64) throw new Error('WBI密钥获取失败');
    let mixed = '';
    for (let i = 0; i < 32; i++) mixed += orig[WBI_MIXIN_TAB[i]];
    wbiCache = { key: mixed, ts: Date.now() };
    return mixed;
  }

  async function signWbiParams(params) {
    const mixinKey = await getWbiMixinKey();
    const wts = Math.floor(Date.now() / 1000);
    const merged = Object.assign({}, params, { wts });
    const keys = Object.keys(merged).sort();
    const qs = keys.map((k) => {
      const v = String(merged[k]).replace(/[!'()*]/g, '');
      return `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    }).join('&');
    const w_rid = md5(qs + mixinKey);
    return Object.assign({}, merged, { w_rid });
  }

  /* ==========================================================================
   * 4. 提前注入：原生评论 IP 注入 + 阿瓦隆拦截 (document-start，零 DOM 侵入)
   * ========================================================================== */

  /* 4.1 原生评论区准确时间 + IP 属地注入 (现代化改造自 448434 / BiliReveal Lit hook) */
  (function installNativeCommentIpHook() {
    function updateActionButtonsIp(elInstance) {
      try {
        const sr = elInstance && elInstance.shadowRoot;
        if (!sr) return;
        const pubDateEl = sr.querySelector('#pubdate');
        if (!pubDateEl) return;

        // 准确时间展示（YYYY-MM-DD HH:mm:ss）
        const ctime = elInstance.data && elInstance.data.ctime;
        if (ctime) {
          const exact = fmtTime(ctime);
          if (exact && pubDateEl.textContent !== exact) pubDateEl.textContent = exact;
        }

        let locEl = sr.querySelector('#bwe-ip-loc');
        if (!getCfg('enableCommentIp')) {
          if (locEl) locEl.remove();
          return;
        }
        const locStr = extractIpLocation(elInstance.data, true);
        if (!locStr) {
          if (locEl) locEl.remove();
          return;
        }
        if (locEl) {
          if (locEl.textContent !== locStr) locEl.textContent = locStr;
          return;
        }
        locEl = document.createElement('div');
        locEl.id = 'bwe-ip-loc';
        locEl.textContent = locStr;
        locEl.style.cssText = 'margin-left:14px;color:var(--text3,#9499a0);font-size:13px;white-space:nowrap;';
        pubDateEl.insertAdjacentElement('afterend', locEl);
      } catch (_) {}
    }

    function patchActionButtons(ctor) {
      if (!ctor || !ctor.prototype || ctor.prototype.__bweIpPatched) return ctor;
      ctor.prototype.__bweIpPatched = true;
      const origUpdate = ctor.prototype.update;
      if (typeof origUpdate === 'function') {
        ctor.prototype.update = function (...args) {
          const ret = origUpdate.apply(this, args);
          updateActionButtonsIp(this);
          return ret;
        };
      }
      return ctor;
    }

    function scheduleSyncNative() {
      Promise.resolve().then(() => {
        try {
          if (typeof CommentTree !== 'undefined' && typeof CommentTree.syncNativeVisibility === 'function') {
            CommentTree.syncNativeVisibility();
          }
        } catch (_) {}
      });
    }

    function patchNativeCommentShell(ctor) {
      if (!ctor || !ctor.prototype || ctor.prototype.__bweShellPatched) return ctor;
      ctor.prototype.__bweShellPatched = true;
      for (const fnName of ['update', 'connectedCallback']) {
        const orig = ctor.prototype[fnName];
        if (typeof orig === 'function') {
          ctor.prototype[fnName] = function (...args) {
            const ret = orig.apply(this, args);
            scheduleSyncNative();
            return ret;
          };
        }
      }
      return ctor;
    }

    try {
      const ce = PW.customElements;
      if (!ce) return;
      const tryPatchExisting = (tag, patcher) => {
        const existing = ce.get(tag);
        if (existing) patcher(existing);
      };
      tryPatchExisting('bili-comment-action-buttons-renderer', patchActionButtons);
      tryPatchExisting('bili-comments-header-renderer', patchNativeCommentShell);
      tryPatchExisting('bili-comments', patchNativeCommentShell);

      if (typeof ce.define === 'function' && !ce.define.__bweHooked) {
        const origDefine = ce.define.bind(ce);
        const wrappedDefine = function (name, ctor, options) {
          if (typeof ctor === 'function') {
            if (name === 'bili-comment-action-buttons-renderer') patchActionButtons(ctor);
            else if (name === 'bili-comments-header-renderer' || name === 'bili-comments') patchNativeCommentShell(ctor);
          }
          return origDefine(name, ctor, options);
        };
        wrappedDefine.__bweHooked = true;
        ce.define = wrappedDefine;
      }
    } catch (e) {
      log('Native comment hook failed', e);
    }
  })();

  /* 4.2 阿瓦隆吞评检测器 (现代化改造自 439770: 同时支持 fetch + XHR + 评论树内联回复) */
  const Avalon = (function () {
    const recentChecked = new Set();

    function extractParam(body, name) {
      if (!body) return '';
      if (typeof body === 'string') {
        const m = body.match(new RegExp('(?:^|&)' + name + '=([^&]+)'));
        return m ? decodeURIComponent(m[1]) : '';
      }
      if (body instanceof URLSearchParams) return body.get(name) || '';
      if (typeof FormData !== 'undefined' && body instanceof FormData) return String(body.get(name) || '');
      return '';
    }

    async function checkAnonymousVisible(type, oid, rpid, root) {
      const rpidStr = String(rpid);
      const jumpJson = await biliApi('GET', '/x/v2/reply/jump', { type, oid, rpid }, { anonymous: true, rawJson: true });
      if (jumpJson.code === -352 || jumpJson.code === -412 || jumpJson.code === -799) {
        return { status: 'ratelimited', code: jumpJson.code };
      }
      if (jumpJson.code === 12022) {
        return { status: 'hidden', reason: '接口返回 12022（评论不存在或已被屏蔽）' };
      }
      if (jumpJson.code === 0 && jumpJson.data && Array.isArray(jumpJson.data.replies)) {
        for (const rep of jumpJson.data.replies) {
          if (String(rep.rpid) === rpidStr) return { status: 'visible' };
          if (Array.isArray(rep.replies)) {
            for (const sub of rep.replies) {
              if (String(sub.rpid) === rpidStr) return { status: 'visible' };
            }
          }
        }
      }
      if (root && String(root) !== '0' && String(root) !== rpidStr) {
        const subJson = await biliApi('GET', '/x/v2/reply/reply', {
          type, oid, root, pn: 1, ps: 20, sort: 2,
        }, { anonymous: true, rawJson: true });
        if (subJson.code === 0 && subJson.data) {
          const checkArr = (arr) => Array.isArray(arr) && arr.some((x) => String(x.rpid) === rpidStr);
          if (checkArr(subJson.data.replies)) return { status: 'visible' };
          const total = (subJson.data.page && subJson.data.page.count) || 0;
          const lastPn = Math.ceil(total / 20);
          if (lastPn > 1) {
            const tailJson = await biliApi('GET', '/x/v2/reply/reply', {
              type, oid, root, pn: lastPn, ps: 20, sort: 2,
            }, { anonymous: true, rawJson: true });
            if (tailJson.code === 0 && tailJson.data && checkArr(tailJson.data.replies)) {
              return { status: 'visible' };
            }
          }
        }
      }
      return { status: 'hidden', reason: '游客视角不可见（疑似被阿瓦隆吞评或进入人工审核）' };
    }

    async function deleteReply(type, oid, rpid) {
      const csrf = getCookie('bili_jct');
      if (!csrf) throw new Error('未检测到登录态 (bili_jct)');
      await biliApi('POST', '/x/v2/reply/del', { type, oid, rpid, csrf });
    }

    function showAvalonCard(info, reason) {
      const old = document.getElementById('bwe-avalon-card');
      if (old) old.remove();

      const card = el('div', 'bwe-avalon-card' + (isDarkTheme() ? ' bwe-dark' : ''));
      card.id = 'bwe-avalon-card';
      const msgText = info.message || '';
      const preview = msgText.length > 140 ? msgText.slice(0, 140) + '…' : msgText;
      card.innerHTML = `
        <div class="bwe-av-head">
          <span class="bwe-av-badge">阿瓦隆检测警报</span>
          <button class="bwe-av-x" type="button" title="关闭">×</button>
        </div>
        <div class="bwe-av-reason">${esc(reason)}</div>
        <div class="bwe-av-msg">${esc(preview)}</div>
        <div class="bwe-av-tip">提示：较长评论/带敏感词可能正在审核队列中，可稍等片刻点击「复检」再决定是否删除。</div>
        <div class="bwe-av-actions">
          <button class="bwe-av-btn danger" data-act="copydel" type="button">复制并删除</button>
          <button class="bwe-av-btn" data-act="copy" type="button">仅复制</button>
          <button class="bwe-av-btn" data-act="recheck" type="button">复检</button>
          <button class="bwe-av-btn ghost" data-act="close" type="button">忽略</button>
        </div>
      `;
      (document.body || document.documentElement).appendChild(card);

      card.querySelector('.bwe-av-x').onclick = () => card.remove();
      card.querySelector('[data-act="close"]').onclick = () => card.remove();
      card.querySelector('[data-act="copy"]').onclick = async () => {
        await copyText(msgText);
        toast('评论内容已复制到剪贴板', 'ok');
      };
      card.querySelector('[data-act="recheck"]').onclick = async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = '复检中…';
        try {
          const res = await checkAnonymousVisible(info.type, info.oid, info.rpid, info.root);
          if (res.status === 'visible') {
            card.remove();
            toast('复检通过：评论现已正常可见！', 'ok');
          } else if (res.status === 'ratelimited') {
            toast('接口风控限制(' + res.code + ')，请稍后再试', 'warn');
          } else {
            card.querySelector('.bwe-av-reason').textContent = '复检仍不可见：' + res.reason;
          }
        } catch (err) {
          toast('复检失败：' + err.message, 'warn');
        } finally {
          btn.disabled = false;
          btn.textContent = '复检';
        }
      };
      card.querySelector('[data-act="copydel"]').onclick = async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = '删除中…';
        try {
          await copyText(msgText);
          await deleteReply(info.type, info.oid, info.rpid);
          card.remove();
          toast('已复制评论内容并删除原评论', 'ok');
          if (typeof CommentTree.refreshIfMounted === 'function') {
            CommentTree.refreshIfMounted();
          }
        } catch (err) {
          toast('删除失败：' + err.message, 'error');
          btn.disabled = false;
          btn.textContent = '复制并删除';
        }
      };
    }

    async function inspectReplyAdd(json, fallbackOid, fallbackType) {
      if (!getCfg('enableAvalon')) return;
      if (!json || json.code !== 0 || !json.data || !json.data.reply) return;
      const reply = json.data.reply;
      const rpid = String(reply.rpid || reply.rpid_str || '');
      if (!rpid || recentChecked.has(rpid)) return;
      recentChecked.add(rpid);
      if (recentChecked.size > 100) recentChecked.clear();

      const info = {
        rpid,
        type: reply.type || fallbackType || 1,
        oid: reply.oid || fallbackOid,
        root: reply.root || 0,
        state: reply.state,
        message: (reply.content && reply.content.message) || '',
      };
      if (!info.oid) return;

      if (Number(info.root || 0) === 0 && typeof CommentTree.prependLocalReply === 'function') {
        CommentTree.prependLocalReply(reply);
      }

      setTimeout(async () => {
        try {
          if (info.state != null && Number(info.state) !== 0) {
            showAvalonCard(info, `评论返回异常状态 state=${info.state}（已被拦截或进入审核）`);
            return;
          }
          const res = await checkAnonymousVisible(info.type, info.oid, info.rpid, info.root);
          if (res.status === 'visible') {
            toast('阿瓦隆检测通过：评论正常可见', 'ok');
          } else if (res.status === 'ratelimited') {
            toast('阿瓦隆检测受接口风控限制(' + res.code + ')，跳过判定', 'warn');
          } else {
            showAvalonCard(info, res.reason);
          }
        } catch (e) {
          log('Avalon check error', e);
        }
      }, 1800);
    }

    function installHooks() {
      // 1) Hook fetch（绑定 PW 上下文，避免非法调用）
      try {
        if (typeof PW.fetch === 'function' && !PW.fetch.__bweAvalonHooked) {
          const origFetch = PW.fetch;
          const wrappedFetch = function (input, init) {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            const p = origFetch.apply(PW, arguments);
            if (url.includes('/x/v2/reply/add')) {
              const body = init && init.body;
              const oid = extractParam(body, 'oid');
              const type = extractParam(body, 'type');
              p.then((res) => {
                try {
                  res.clone().json().then((j) => inspectReplyAdd(j, oid, type)).catch(() => {});
                } catch (_) {}
              }).catch(() => {});
            }
            return p;
          };
          wrappedFetch.__bweAvalonHooked = true;
          PW.fetch = wrappedFetch;
        }
      } catch (e) { log('Avalon fetch hook failed', e); }

      // 2) Hook XMLHttpRequest
      try {
        const XHRProto = PW.XMLHttpRequest && PW.XMLHttpRequest.prototype;
        if (XHRProto && !XHRProto.__bweAvalonHooked) {
          XHRProto.__bweAvalonHooked = true;
          const origOpen = XHRProto.open;
          const origSend = XHRProto.send;
          XHRProto.open = function (method, url) {
            this.__bweUrl = typeof url === 'string' ? url : String(url || '');
            return origOpen.apply(this, arguments);
          };
          XHRProto.send = function (body) {
            if (this.__bweUrl && this.__bweUrl.includes('/x/v2/reply/add')) {
              const oid = extractParam(body, 'oid');
              const type = extractParam(body, 'type');
              this.addEventListener('load', () => {
                try {
                  const j = JSON.parse(this.responseText);
                  inspectReplyAdd(j, oid, type);
                } catch (_) {}
              }, { once: true });
            }
            return origSend.apply(this, arguments);
          };
        }
      } catch (e) { log('Avalon XHR hook failed', e); }
    }

    installHooks();
    return { inspectReplyAdd };
  })();

  /* ==========================================================================
   * 5. 样式注入（完全保留 B 站原版布局，仅做原位隐藏/显示）
   * ========================================================================== */
  function isMediaPlayPageUrl() {
    return location.hostname === 'www.bilibili.com' &&
      /^\/(video|list|medialist|bangumi\/play|cheese\/play)\//.test(location.pathname);
  }
  function isSpacePageUrl() {
    return location.hostname === 'space.bilibili.com';
  }
  function isTreeEligibleUrl() {
    return isMediaPlayPageUrl();
  }

  function injectStyleTag(id, cssText) {
    const apply = (parent) => {
      try {
        let s = document.getElementById(id);
        if (s) {
          if (s.textContent !== cssText) s.textContent = cssText;
          return true;
        }
        s = document.createElement('style');
        s.id = id;
        s.textContent = cssText;
        parent.appendChild(s);
        return true;
      } catch (_) {
        return false;
      }
    };
    if (document.head) {
      if (apply(document.head)) return;
    } else if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      // document-start 阶段等待 <head> 创建后再注入，避免在 Next.js/Nuxt <html> 顶部插入额外子节点
      const headObs = new MutationObserver(() => {
        if (document.head) {
          headObs.disconnect();
          apply(document.head);
        }
      });
      headObs.observe(document.documentElement, { childList: true });
      return;
    }
    try { GM_addStyle(cssText); } catch (_) {}
  }

  const GLOBAL_CSS = `
/* ==================== 原位隐藏/显示（保留 B 站视频/番剧/影视原版布局） ==================== */
/* 默认关闭评论区时，仅隐藏评论组件与评论树，保留原位展开横条 */
html.bwe-page-active:not(.bwe-comments-open) #commentapp > bili-comments,
html.bwe-page-active:not(.bwe-comments-open) #comment-body > bili-comments,
html.bwe-page-active:not(.bwe-comments-open) #comment-module > bili-comments,
html.bwe-page-active:not(.bwe-comments-open) #comment_module > bili-comments,
html.bwe-page-active:not(.bwe-comments-open) #bwe-tl-headroot,
html.bwe-page-active:not(.bwe-comments-open) #bwe-tl-root {
  display: none !important;
}

/* 默认关闭视频推荐时，仅精确隐藏推荐列表本身（绝不隐藏外层 .rcmd-tab，避免误藏其内部 .video-pod 分P/选集/合集） */
html.bwe-page-active:not(.bwe-recommend-open) .recommend-list-v1,
html.bwe-page-active:not(.bwe-recommend-open) .rcmd-tab > .right-bottom-banner,
html.bwe-page-active:not(.bwe-recommend-open) .plp-r [class*="recommend_wrap"],
html.bwe-page-active:not(.bwe-recommend-open) .plp-r [class*="RecommendSkeleton_blockWrap"] {
  display: none !important;
}

/* 评论区原位折叠/展开横条 */
#bwe-comment-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  margin: 12px 0 14px;
  border-radius: 8px;
  background: var(--bg2, #f6f7f8);
  border: 1px solid var(--line_regular, #e3e5e7);
  color: var(--text1, #18191c);
  font: 13px/1.5 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  box-sizing: border-box;
}
#bwe-comment-bar.bwe-dark {
  background: #222528;
  border-color: #33373c;
  color: #e3e5e7;
}
.bwe-bar-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}
.bwe-bar-sub {
  font-size: 12px;
  font-weight: 400;
  color: var(--text3, #9499a0);
}
.bwe-bar-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bwe-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  border-radius: 6px;
  border: 1px solid var(--line_regular, #dcdfe6);
  background: var(--bg1, #ffffff);
  color: var(--text2, #61666d);
  font-size: 12.5px;
  line-height: 1.5;
  cursor: pointer;
  user-select: none;
  transition: all .15s;
}
#bwe-comment-bar.bwe-dark .bwe-pill-btn,
#bwe-rec-bar.bwe-dark .bwe-pill-btn {
  background: #18191c;
  border-color: #3a3e44;
  color: #b4b9c0;
}
.bwe-pill-btn:hover {
  border-color: #00aeec;
  color: #00aeec;
}
.bwe-pill-btn.primary {
  background: #00aeec;
  border-color: #00aeec;
  color: #ffffff !important;
}
.bwe-pill-btn.primary:hover {
  background: #00b8f5;
}

/* 右侧推荐原位折叠提示条（位于集数/选集下方、相关推荐上方，随右侧栏一起正常滚动） */
#bwe-rec-bar {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  margin: 10px 0 12px;
  border-radius: 8px;
  background: var(--bg2, #f6f7f8);
  border: 1px solid var(--line_regular, #e3e5e7);
  color: var(--text2, #61666d);
  font: 12.5px/1.4 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  box-sizing: border-box;
  pointer-events: auto;
}
#bwe-rec-bar.bwe-dark {
  background: #222528;
  border-color: #33373c;
  color: #a2a7ae;
}

/* 右下角可拖动快捷悬浮胶囊（z-index 低于网页全屏播放器与顶部下拉菜单，全屏/网页全屏自动隐藏） */
#bwe-fab {
  position: fixed;
  right: 18px;
  bottom: 24px;
  z-index: 990;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .96);
  border: 1px solid #e3e5e7;
  box-shadow: 0 3px 14px rgba(0, 0, 0, .14);
  font: 12px/1 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #61666d;
  user-select: none;
  touch-action: none;
}
html.bwe-fullscreen #bwe-fab,
body.webscreen-fix #bwe-fab,
body:has(.bpx-player-container[data-screen="web"]) #bwe-fab,
body:has(.bpx-player-container[data-screen="full"]) #bwe-fab,
body:has(#bilibili-player.mode-webfullscreen) #bwe-fab,
body:has(#bilibili-player.mode-fullscreen) #bwe-fab {
  display: none !important;
  pointer-events: none !important;
}
#bwe-fab.bwe-dark {
  background: rgba(34, 37, 40, .96);
  border-color: #363a40;
  color: #b4b9c0;
}
.bwe-fab-drag {
  cursor: grab;
  padding: 4px 4px 4px 6px;
  color: #9499a0;
  font-size: 13px;
  letter-spacing: -1px;
}
#bwe-fab.dragging .bwe-fab-drag { cursor: grabbing; }
.bwe-fab-btn {
  border: 0;
  background: transparent;
  color: inherit;
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: background .15s, color .15s;
}
.bwe-fab-btn:hover {
  background: rgba(0, 174, 236, .12);
  color: #00aeec;
}
.bwe-fab-btn.on-blue {
  background: #00aeec;
  color: #ffffff;
}
.bwe-fab-btn.on-pink {
  background: #fb7299;
  color: #ffffff;
}

/* ==================== 评论树 · 时间轴样式 ==================== */
#bwe-tl-root, #bwe-tl-headroot {
  --tl-fg: #18191c; --tl-fg2: #61666d; --tl-fg3: #9499a0;
  --tl-line: #e3e5e7; --tl-line-strong: #c9ccd0;
  --tl-pink: #fb7299; --tl-blue: #00aeec; --tl-red: #f85d5d;
  --tl-pill: #f1f2f3; --tl-hover: #f6f7f8; --tl-bg: #ffffff;
  font-size: 14px; color: var(--tl-fg); line-height: 23px;
  font-family: "PingFang SC", "HarmonyOS_Regular", "Helvetica Neue", "Microsoft YaHei", sans-serif;
  box-sizing: border-box;
}
/* 评论区字体模式：browser=浏览器默认设置 | system=系统UI默认 | bili=B站默认 */
html[data-bwe-font="browser"] #bwe-tl-root,
html[data-bwe-font="browser"] #bwe-tl-headroot,
html[data-bwe-font="browser"] #bwe-tl-root textarea,
html[data-bwe-font="browser"] bili-comments {
  font-family: initial !important;
}
html[data-bwe-font="system"] #bwe-tl-root,
html[data-bwe-font="system"] #bwe-tl-headroot,
html[data-bwe-font="system"] #bwe-tl-root textarea,
html[data-bwe-font="system"] bili-comments {
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif !important;
}
html[data-bwe-font="bili"] #bwe-tl-root,
html[data-bwe-font="bili"] #bwe-tl-headroot,
html[data-bwe-font="bili"] #bwe-tl-root textarea {
  font-family: "PingFang SC", "HarmonyOS_Regular", "Helvetica Neue", "Microsoft YaHei", sans-serif !important;
}
#bwe-tl-root { padding-bottom: 48px; }
#bwe-tl-root.tl-dark, #bwe-tl-headroot.tl-dark {
  --tl-fg: #e3e5e7; --tl-fg2: #a2a7ae; --tl-fg3: #757a80;
  --tl-line: #33373c; --tl-line-strong: #454a50;
  --tl-pill: #2a2d31; --tl-hover: #222528; --tl-bg: #18191c;
}
#bwe-tl-root *, #bwe-tl-headroot * { box-sizing: border-box; }
#bwe-tl-root a { color: inherit; text-decoration: none; }
#bwe-tl-root a.tl-at, #bwe-tl-root a.tl-seek { color: var(--tl-blue); cursor: pointer; }
#bwe-tl-root a.tl-at:hover, #bwe-tl-root a.tl-seek:hover { text-decoration: underline; }
#bwe-tl-root a.tl-vlink, a.bwe-desc-link.tl-vlink {
  display: inline; color: var(--tl-blue, #008ac5); cursor: pointer;
}
#bwe-tl-root a.tl-url { word-break: break-all; }
.tl-vicon {
  display: inline-block; width: 15px; height: 15px; vertical-align: -2.5px;
  margin-right: 3px; color: var(--tl-blue, #008ac5);
}
a.bwe-desc-link {
  color: #008ac5; text-decoration: none; cursor: pointer; word-break: break-all;
}
a.bwe-desc-link:hover { color: #00aeec; text-decoration: underline; }

.tl-head {
  display: flex; align-items: center; gap: 16px;
  padding: 4px 20px 10px; border-bottom: 1px solid var(--tl-line); margin-bottom: 12px;
}
.tl-title { font-size: 18px; font-weight: 600; }
.tl-tabs { display: flex; gap: 16px; font-size: 14px; color: var(--tl-fg2); }
.tl-tab { cursor: pointer; padding-bottom: 2px; border-bottom: 2px solid transparent; }
.tl-tab.on { color: var(--tl-blue); border-bottom-color: var(--tl-blue); font-weight: 500; }
.tl-head-right { margin-left: auto; display: flex; gap: 12px; font-size: 13px; color: var(--tl-fg2); }
.tl-linkbtn { cursor: pointer; }
.tl-linkbtn:hover { color: var(--tl-blue); }

.tl-thread { position: relative; padding: 14px 0 4px; }
.tl-thread + .tl-thread { border-top: 1px solid var(--tl-line); }
.tl-row { position: relative; display: flex; padding: 0 12px 12px 20px; }
.tl-av {
  flex: 0 0 auto; width: 28px; height: 28px;
  border-radius: 50%; overflow: hidden; background: var(--tl-pill); display: block;
}
.tl-kid[data-depth="0"] > .tl-row .tl-av { width: 40px; height: 40px; }
.tl-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tl-main { flex: 1 1 auto; min-width: 0; padding-left: 12px; padding-top: 1px; }
.tl-kid[data-depth="0"] > .tl-row .tl-main { padding-left: 20px; }

.tl-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-height: 20px; }
.tl-name { font-size: 13px; color: var(--tl-fg2); font-weight: 500; }
.tl-name.is-vip, .tl-name.is-up { color: var(--tl-pink); }
.tl-pill {
  font-size: 12px; color: var(--tl-fg2); background: var(--tl-pill);
  border-radius: 3px; padding: 0 5px; height: 18px; line-height: 18px;
}
.tl-lv {
  font-size: 10.5px; font-weight: 700; color: #fff; background: #f28f7c;
  border-radius: 3px; padding: 0 4px; height: 16px; line-height: 16px;
}
.tl-lv.lv6 { background: #f85d5d; }
.tl-lv.lv5 { background: #f28f7c; }
.tl-lv.lv4 { background: #ffb37c; }
.tl-lv.lv3 { background: #92d1e5; }
.tl-lv.lv2 { background: #95ddb2; }
.tl-lv.lv1, .tl-lv.lv0 { background: #bfbfbf; }
.tl-tag {
  font-size: 11.5px; color: #fff; background: var(--tl-pink);
  border-radius: 3px; padding: 0 5px; height: 18px; line-height: 18px;
}
.tl-tag.pin { background: #ff9f3e; }

.tl-content {
  margin-top: 4px; font-size: 14px; line-height: 24px;
  letter-spacing: var(--bwe-comment-ls, 0.8px);
  word-break: break-word; white-space: pre-wrap;
}
.tl-emote { height: 20px; vertical-align: -4px; margin: 0 1px; }
.tl-pics { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.tl-pics img {
  max-width: 140px; max-height: 140px; border-radius: 4px;
  cursor: zoom-in; display: block; object-fit: cover;
}

.tl-acts {
  display: flex; align-items: center; gap: 16px; margin-top: 6px;
  font-size: 12.5px; color: var(--tl-fg3); min-height: 20px;
}
.tl-act { cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.tl-act:hover, .tl-act.liked, .tl-act.hated { color: var(--tl-blue); }
.tl-act svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.6; }
.tl-act.liked svg, .tl-act.hated svg { fill: currentColor; stroke: currentColor; }
.tl-time { color: inherit; cursor: default; }

.tl-kid { position: relative; }
.tl-spine { position: absolute; width: 1px; background: var(--tl-line); pointer-events: none; z-index: 0; }
.tl-tick { position: absolute; pointer-events: none; z-index: 0; border-bottom: 1px solid var(--tl-line); }
.tl-node {
  position: absolute; width: 12px; height: 12px; border-radius: 50%;
  border: 1px solid var(--tl-line-strong); background: var(--tl-bg);
  cursor: pointer; z-index: 2; transition: border-color .15s, transform .15s;
}
.tl-node::before {
  content: ''; position: absolute; left: 2px; right: 2px; top: 50%; height: 1px;
  background: var(--tl-line-strong); transform: translateY(-50%);
}
.tl-node.is-collapsed::after {
  content: ''; position: absolute; top: 2px; bottom: 2px; left: 50%; width: 1px;
  background: var(--tl-line-strong); transform: translateX(-50%);
}
.tl-node:hover { border-color: var(--tl-blue); transform: scale(1.15); }
.tl-node:hover::before, .tl-node:hover::after { background: var(--tl-blue); }

.tl-folded {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 10px; border-radius: 999px;
  background: var(--tl-blue); color: #fff;
  font-size: 12px; line-height: 1.5; cursor: pointer; user-select: none;
}
.tl-folded:hover { background: #00b8f5; }
.tl-folded.ghost {
  background: var(--tl-pill); color: var(--tl-fg2);
}
.tl-folded.ghost:hover {
  background: var(--tl-hover); color: var(--tl-blue);
}
.tl-subbar {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.tl-children { position: relative; }
.tl-hidden { display: none !important; }
.tl-state { padding: 18px 0; color: var(--tl-fg2); font-size: 13px; text-align: center; }
.tl-more {
  display: block; width: 100%; margin: 12px 0 4px; padding: 9px 0; border: 0;
  border-radius: 6px; background: var(--tl-pill); color: var(--tl-fg2);
  font-size: 13.5px; cursor: pointer;
}
.tl-more:hover { background: var(--tl-hover); color: var(--tl-blue); }

.tl-editor { margin-top: 8px; position: relative; }
.tl-editor textarea {
  width: 100%; min-height: 62px; padding: 8px 10px;
  border: 1px solid var(--tl-line); border-radius: 6px;
  background: var(--tl-bg); color: var(--tl-fg); font-size: 13.5px;
  resize: vertical; outline: none; font-family: inherit;
  box-sizing: border-box;
}
.tl-editor textarea:focus { border-color: var(--tl-blue); }
.tl-editor-bar {
  display: flex; gap: 8px; align-items: center; justify-content: space-between;
  margin-top: 6px;
}
.tl-editor-left, .tl-editor-right {
  display: inline-flex; align-items: center; gap: 8px;
}
.tl-emote-btn {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 10px; border-radius: 6px; border: 1px solid var(--tl-line);
  background: var(--tl-bg); color: var(--tl-fg2); font-size: 12.5px;
  cursor: pointer; user-select: none; transition: all .15s;
}
.tl-emote-btn:hover, .tl-emote-btn.active {
  border-color: var(--tl-blue); color: var(--tl-blue);
}
.tl-emote-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; }
.tl-emote-panel {
  margin-top: 8px; border: 1px solid var(--tl-line); border-radius: 8px;
  background: var(--tl-bg); box-shadow: 0 6px 20px rgba(0, 0, 0, .14);
  overflow: hidden; max-width: 400px;
}
.tl-emote-grid {
  display: flex; flex-wrap: wrap; gap: 4px; padding: 8px;
  max-height: 210px; overflow-y: auto; align-content: flex-start;
}
.tl-emote-item {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 34px; height: 34px; padding: 3px; border: 0; border-radius: 6px;
  background: transparent; color: var(--tl-fg); cursor: pointer;
  transition: background .12s;
}
.tl-emote-item:hover { background: var(--tl-pill); }
.tl-emote-item img { width: 26px; height: 26px; object-fit: contain; display: block; pointer-events: none; }
.tl-emote-item.lg { width: 56px; height: 56px; }
.tl-emote-item.lg img { width: 46px; height: 46px; }
.tl-emote-item.txt {
  width: auto; height: auto; padding: 4px 8px; font-size: 12.5px; line-height: 1.4;
  white-space: nowrap;
}
.tl-emote-tabs {
  display: flex; align-items: center; gap: 2px; padding: 4px 6px;
  border-top: 1px solid var(--tl-line); background: var(--tl-hover);
  overflow-x: auto; scrollbar-width: thin;
}
.tl-emote-tab {
  flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center;
  min-width: 34px; height: 30px; padding: 0 6px; border: 0; border-radius: 6px;
  background: transparent; color: var(--tl-fg2); font-size: 12px; cursor: pointer;
}
.tl-emote-tab:hover { background: var(--tl-pill); color: var(--tl-fg); }
.tl-emote-tab.active { background: var(--tl-bg); color: var(--tl-blue); box-shadow: 0 1px 3px rgba(0, 0, 0, .08); }
.tl-emote-tab img { width: 20px; height: 20px; object-fit: contain; display: block; }
.tl-emote-state {
  width: 100%; padding: 20px 8px; text-align: center; font-size: 12.5px; color: var(--tl-fg2);
}
.tl-btn {
  padding: 5px 15px; border-radius: 6px; border: 1px solid var(--tl-line);
  background: var(--tl-bg); color: var(--tl-fg2); font-size: 13px; cursor: pointer;
}
.tl-btn.primary { background: var(--tl-blue); border-color: var(--tl-blue); color: #fff; }
.tl-btn:disabled { opacity: .5; cursor: not-allowed; }

/* 图片预览灯箱 */
.bwe-viewer {
  position: fixed; inset: 0; background: rgba(0, 0, 0, .86); z-index: 2147483000;
  display: flex; align-items: center; justify-content: center;
}
.bwe-viewer img { max-width: 88vw; max-height: 88vh; border-radius: 4px; object-fit: contain; }
.bwe-vv-btn {
  position: absolute; top: 50%; transform: translateY(-50%); width: 42px; height: 42px;
  border: 0; border-radius: 50%; background: rgba(255, 255, 255, .16); color: #fff;
  font-size: 20px; cursor: pointer;
}
.bwe-vv-btn.prev { left: 20px; }
.bwe-vv-btn.next { right: 20px; }
.bwe-vv-close {
  position: absolute; right: 18px; top: 16px; width: 36px; height: 36px;
  border: 0; border-radius: 50%; background: rgba(255, 255, 255, .16); color: #fff;
  font-size: 22px; cursor: pointer;
}
.bwe-vv-count {
  position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%);
  padding: 3px 12px; border-radius: 999px; background: rgba(0, 0, 0, .55);
  color: #fff; font-size: 12px;
}

/* ==================== Toast & 阿瓦隆警报卡片 ==================== */
#bwe-toast {
  position: fixed; left: 50%; top: 74px; transform: translateX(-50%) translateY(-8px);
  z-index: 2147483640; padding: 8px 16px; border-radius: 8px;
  background: rgba(24, 25, 28, .88); color: #fff; font-size: 13px;
  pointer-events: none; opacity: 0; transition: opacity .22s, transform .22s;
  box-shadow: 0 4px 16px rgba(0, 0, 0, .2);
}
#bwe-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
#bwe-toast[data-type="ok"] { background: rgba(16, 134, 72, .92); }
#bwe-toast[data-type="warn"] { background: rgba(196, 114, 14, .94); }
#bwe-toast[data-type="error"] { background: rgba(204, 46, 54, .94); }

.bwe-avalon-card {
  position: fixed; right: 20px; bottom: 72px; width: 360px; max-width: calc(100vw - 32px);
  z-index: 2147483635; background: #fff; color: #18191c;
  border: 1px solid #ffccc7; border-left: 4px solid #ff4d4f;
  border-radius: 10px; padding: 14px 16px; box-shadow: 0 8px 28px rgba(0, 0, 0, .18);
  font: 13px/1.6 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
.bwe-avalon-card.bwe-dark {
  background: #222528; color: #e3e5e7; border-color: #5c2a2c; border-left-color: #ff4d4f;
}
.bwe-av-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.bwe-av-badge { font-weight: 600; color: #ff4d4f; font-size: 14px; }
.bwe-av-x { border: 0; background: transparent; color: #9499a0; font-size: 18px; cursor: pointer; padding: 0 4px; }
.bwe-av-reason { font-size: 12.5px; color: #d4380d; margin-bottom: 6px; }
.bwe-avalon-card.bwe-dark .bwe-av-reason { color: #ff7875; }
.bwe-av-msg {
  background: #f6f7f8; border-radius: 6px; padding: 8px 10px; font-size: 12.5px;
  max-height: 90px; overflow-y: auto; word-break: break-word; margin-bottom: 6px;
}
.bwe-avalon-card.bwe-dark .bwe-av-msg { background: #18191c; }
.bwe-av-tip { font-size: 11.5px; color: #9499a0; margin-bottom: 10px; }
.bwe-av-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.bwe-av-btn {
  padding: 5px 11px; border-radius: 6px; border: 1px solid #dcdfe6;
  background: #fff; color: #333; font-size: 12px; cursor: pointer;
}
.bwe-avalon-card.bwe-dark .bwe-av-btn { background: #2c3035; border-color: #40454d; color: #e3e5e7; }
.bwe-av-btn.danger { background: #ff4d4f; border-color: #ff4d4f; color: #fff; }
.bwe-av-btn.ghost { border-color: transparent; background: transparent; color: #9499a0; }

/* ==================== 用户主页 IP 徽章与弹窗 ==================== */
.bwe-space-ip {
  display: inline-flex; align-items: center; gap: 4px;
  margin-left: 8px; padding: 1px 8px; border-radius: 4px;
  font-size: 12px; line-height: 20px; font-weight: 400;
  color: #fff; background: rgba(255, 255, 255, .2);
  backdrop-filter: blur(4px); vertical-align: middle;
}
.bwe-space-ip.clickable { cursor: pointer; border: 1px dashed rgba(255, 255, 255, .45); }
.bwe-space-ip.clickable:hover { background: rgba(0, 174, 236, .65); }

dialog.bwe-modal {
  border: 0; border-radius: 12px; padding: 0; width: 350px; max-width: calc(100vw - 32px);
  background: #fff; color: #18191c; box-shadow: 0 12px 36px rgba(0, 0, 0, .28);
  font: 13px/1.6 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
dialog.bwe-modal.bwe-dark { background: #222528; color: #e3e5e7; }
dialog.bwe-modal::backdrop { background: rgba(0, 0, 0, .52); }
.bwe-modal-hd {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; border-bottom: 1px solid #e3e5e7; font-size: 15px; font-weight: 600;
}
dialog.bwe-modal.bwe-dark .bwe-modal-hd { border-bottom-color: #33373c; }
.bwe-modal-x { border: 0; background: transparent; color: #9499a0; font-size: 20px; cursor: pointer; }
.bwe-modal-bd { padding: 16px; }
.bwe-qr-wrap { display: flex; justify-content: center; margin: 6px 0 12px; min-height: 220px; align-items: center; }
.bwe-qr-wrap canvas { border-radius: 8px; border: 1px solid #e3e5e7; }
.bwe-qr-status { text-align: center; font-size: 13px; color: #61666d; margin: 0 0 10px; }
dialog.bwe-modal.bwe-dark .bwe-qr-status { color: #a2a7ae; }
.bwe-qr-note {
  margin: 0 0 12px; padding: 8px 10px; border-radius: 8px;
  background: rgba(0, 174, 236, .08); color: #61666d;
  font-size: 12px; line-height: 1.55; text-align: center;
}
dialog.bwe-modal.bwe-dark .bwe-qr-note { background: rgba(0, 174, 236, .14); color: #b4b9c0; }
.bwe-modal-btn {
  display: block; width: 100%; padding: 8px 14px; border: 0; border-radius: 8px;
  background: #00aeec; color: #fff; font-size: 13.5px; cursor: pointer;
}
.bwe-modal-btn:hover { background: #00b8f5; }
.bwe-set-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 0; border-bottom: 1px solid rgba(128, 128, 128, .15);
}
.bwe-set-row:last-child { border-bottom: 0; }
.bwe-set-row label { flex: 1; font-size: 13px; }
.bwe-set-row select {
  padding: 4px 8px; border-radius: 6px; border: 1px solid #dcdfe6;
  background: var(--bg1, #ffffff); color: inherit; font-size: 12.5px; cursor: pointer;
}
dialog.bwe-modal.bwe-dark .bwe-set-row select {
  background: #18191c; border-color: #3a3e44; color: #e3e5e7;
}
`;

  const COMMENT_FONTS = {
    bili: { label: 'B站默认', css: '' },
    browser: { label: '浏览器设置', css: 'initial' },
    system: { label: '跟随系统默认', css: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif' },
  };
  const COMMENT_SPACINGS = ['0px', '0.4px', '0.8px', '1.2px'];

  function applyCommentFont(mode, spacing) {
    const key = COMMENT_FONTS[mode] ? mode : (COMMENT_FONTS[getCfg('commentFont')] ? getCfg('commentFont') : 'bili');
    const ls = COMMENT_SPACINGS.includes(spacing) ? spacing
      : (COMMENT_SPACINGS.includes(getCfg('commentLetterSpacing')) ? getCfg('commentLetterSpacing') : '0.8px');
    document.documentElement.dataset.bweFont = key;
    document.documentElement.style.setProperty('--bwe-comment-ls', ls);
    try {
      const list = document.querySelectorAll('bili-comments');
      for (const bc of list) {
        const sr = bc && bc.shadowRoot;
        if (!sr) continue;
        const id = 'bwe-font-style';
        let st = sr.getElementById(id);
        const cssVal = COMMENT_FONTS[key].css;
        const rules = [];
        if (cssVal) {
          rules.push(`:host, #header, #contents, bili-comments-header-renderer, bili-comment-thread-renderer { font-family: ${cssVal} !important; }`);
        }
        if (ls && ls !== '0px') {
          rules.push(`#contents, bili-comment-thread-renderer { letter-spacing: ${ls}; }`);
        }
        if (!rules.length) {
          if (st) st.remove();
        } else {
          const text = rules.join('\n');
          if (!st) {
            st = document.createElement('style');
            st.id = id;
            sr.appendChild(st);
          }
          if (st.textContent !== text) st.textContent = text;
        }
      }
    } catch (_) {}
  }

  // document-start 立即应用默认显示/隐藏标记、字体与字间距（视频/番剧/影视页，原位折叠）
  document.documentElement.dataset.bweFont = COMMENT_FONTS[getCfg('commentFont')] ? getCfg('commentFont') : 'bili';
  document.documentElement.style.setProperty(
    '--bwe-comment-ls',
    COMMENT_SPACINGS.includes(getCfg('commentLetterSpacing')) ? getCfg('commentLetterSpacing') : '0.8px'
  );
  if (isMediaPlayPageUrl() && getCfg('enableHideControls')) {
    document.documentElement.classList.add('bwe-page-active');
    const initCommentsOpen = getCfg('rememberToggles') ? !!getCfg('lastCommentsOpen') : true;
    const initRecommendOpen = getCfg('rememberToggles') ? !!getCfg('lastRecommendOpen') : true;
    if (initCommentsOpen) document.documentElement.classList.add('bwe-comments-open');
    if (initRecommendOpen) document.documentElement.classList.add('bwe-recommend-open');
  }
  injectStyleTag('bwe-global-style', GLOBAL_CSS);

  /* ==========================================================================
   * 5.5 链接解析器（BV / av / b23.tv 视频标题解析，带缓存与并发限制）
   * ========================================================================== */
  const VideoLinkResolver = (function () {
    const cache = new Map();
    let active = 0;
    const queue = [];

    function schedule(fn) {
      return new Promise((res, rej) => {
        queue.push({ fn, res, rej });
        pump();
      });
    }
    function pump() {
      while (active < 3 && queue.length) {
        const t = queue.shift();
        active++;
        Promise.resolve().then(t.fn).then(t.res, t.rej).finally(() => {
          active--;
          pump();
        });
      }
    }

    function cleanBiliUrl(rawUrl) {
      try {
        const u = new URL(rawUrl);
        if (u.hostname.endsWith('bilibili.com')) {
          ['spm_id_from', 'vd_source', 'buvid', 'is_story_h5', 'mid', 'share_source',
            'share_medium', 'share_plat', 'share_session_id', 'share_tag', 'share_times',
            'timestamp', 'unique_k', 'up_id', 'from_spmid', 'bbid', 'ts'].forEach((k) => u.searchParams.delete(k));
        }
        return u.toString();
      } catch (_) {
        return rawUrl;
      }
    }

    function resolveBvid(bvid) {
      const key = 'bv:' + bvid;
      if (cache.has(key)) return cache.get(key);
      const p = schedule(async () => {
        const d = await biliApi('GET', '/x/web-interface/view', { bvid });
        if (d && d.title) {
          return { title: String(d.title).trim(), href: 'https://www.bilibili.com/video/' + bvid };
        }
        return null;
      }).catch(() => null);
      cache.set(key, p);
      return p;
    }

    function resolveAid(aid) {
      const key = 'av:' + aid;
      if (cache.has(key)) return cache.get(key);
      const p = schedule(async () => {
        const d = await biliApi('GET', '/x/web-interface/view', { aid });
        if (d && d.title) {
          return { title: String(d.title).trim(), href: 'https://www.bilibili.com/video/' + (d.bvid || ('av' + aid)) };
        }
        return null;
      }).catch(() => null);
      cache.set(key, p);
      return p;
    }

    function resolveBangumi(kind, id) {
      const key = 'pgc:' + kind + id;
      if (cache.has(key)) return cache.get(key);
      const p = schedule(async () => {
        const q = kind === 'ep' ? { ep_id: id } : { season_id: id };
        const res = await gmRequest({
          method: 'GET',
          url: 'https://api.bilibili.com/pgc/view/web/season?' + new URLSearchParams(q).toString(),
          withCredentials: true,
          headers: { Referer: 'https://www.bilibili.com/' },
        });
        const j = JSON.parse(res.responseText);
        const data = j && (j.result || j.data);
        if (!data) return null;
        let title = data.season_title || data.title || '';
        if (kind === 'ep' && Array.isArray(data.episodes)) {
          const ep = data.episodes.find((x) => String(x.id || x.ep_id) === String(id));
          if (ep) {
            const epName = ep.share_copy || ep.long_title || ep.title || '';
            if (epName) title = epName.includes(title) ? epName : (title ? `${title} ${epName}` : epName);
          }
        }
        if (title) return { title: String(title).trim(), href: `https://www.bilibili.com/bangumi/play/${kind}${id}` };
        return null;
      }).catch(() => null);
      cache.set(key, p);
      return p;
    }

    function extractTargetFromUrl(u) {
      const s = String(u || '');
      const mBv = s.match(/\/video\/(BV[0-9A-Za-z]{10})/i) || s.match(/^https?:\/\/b23\.tv\/(BV[0-9A-Za-z]{10})/i);
      if (mBv) return { kind: 'bv', id: mBv[1] };
      const mAv = s.match(/\/video\/av(\d+)/i) || s.match(/^https?:\/\/b23\.tv\/av(\d+)/i);
      if (mAv) return { kind: 'av', id: mAv[1] };
      const mPgc = s.match(/\/bangumi\/play\/(ep|ss)(\d+)/i) || s.match(/^https?:\/\/b23\.tv\/(ep|ss)(\d+)/i);
      if (mPgc) return { kind: mPgc[1].toLowerCase(), id: mPgc[2] };
      return null;
    }

    function resolveB23(rawUrl) {
      const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl;
      const direct = extractTargetFromUrl(url);
      if (direct) {
        if (direct.kind === 'bv') return resolveBvid(direct.id);
        if (direct.kind === 'av') return resolveAid(direct.id);
        return resolveBangumi(direct.kind, direct.id);
      }
      const key = 'b23:' + url;
      if (cache.has(key)) return cache.get(key);
      const p = schedule(async () => {
        let finalUrl = '';
        for (const method of ['HEAD', 'GET']) {
          try {
            const r = await gmRequest({ method, url, anonymous: true, timeout: 10000 });
            if (r.finalUrl && !/^https?:\/\/b23\.tv\//i.test(r.finalUrl)) {
              finalUrl = r.finalUrl;
              break;
            }
            const locMatch = String(r.responseHeaders || '').match(/^location:\s*(\S+)/im);
            if (locMatch && locMatch[1]) {
              finalUrl = locMatch[1];
              break;
            }
          } catch (_) {}
        }
        if (!finalUrl) return null;
        const clean = cleanBiliUrl(finalUrl);
        const target = extractTargetFromUrl(clean);
        if (target) {
          let info = null;
          if (target.kind === 'bv') info = await resolveBvid(target.id);
          else if (target.kind === 'av') info = await resolveAid(target.id);
          else info = await resolveBangumi(target.kind, target.id);
          if (info && info.title) return { title: info.title, href: clean };
        }
        return { title: null, href: clean };
      }).catch(() => null);
      cache.set(key, p);
      return p;
    }

    function hydrateLinks(rootNode, onUpdated) {
      if (!rootNode || !rootNode.querySelectorAll) return;
      const anchors = rootNode.querySelectorAll('a[data-bwe-bv], a[data-bwe-av], a[data-bwe-b23]');
      anchors.forEach((a) => {
        if (a.dataset.bweHydrated === '1') return;
        a.dataset.bweHydrated = '1';
        let prom = null;
        if (a.dataset.bweBv) prom = resolveBvid(a.dataset.bweBv);
        else if (a.dataset.bweAv) prom = resolveAid(a.dataset.bweAv);
        else if (a.dataset.bweB23) prom = resolveB23(a.dataset.bweB23);
        if (!prom) return;
        prom.then((info) => {
          if (!info || !a.isConnected) return;
          let changed = false;
          if (info.href && a.dataset.bweB23) {
            a.href = info.href;
          }
          if (info.title) {
            const span = a.querySelector('.tl-vtitle');
            if (span) {
              if (span.textContent !== info.title) { span.textContent = info.title; changed = true; }
            } else if (a.textContent !== info.title) {
              a.textContent = info.title;
              changed = true;
            }
          }
          if (changed && typeof onUpdated === 'function') onUpdated();
        }).catch(() => {});
      });
    }

    return { resolveBvid, resolveAid, resolveB23, hydrateLinks };
  })();

  /* ==========================================================================
   * 6. 评论树 · 时间轴模块 (整合 607651，原位挂载，完整折叠/展开 + WBI 防风控)
   * ========================================================================== */
  const CommentTree = (function () {
    const SORT_HOT = 2;
    const SORT_TIME = 0;
    const CONF = {
      fetchConcurrency: 3,
      baseLeft: 20,        // 与原生 bili-comments 头像左边距 20px 完全对齐
      rootAvatar: 40,      // 根评论头像 40px（+20px间距 = 80px 正文起点，对齐原生评论）
      subAvatar: 28,       // 楼中楼头像 28px
      indent: 30,          // 楼中楼每层缩进
      maxIndentLevel: 8,
    };

    const State = {
      oid: null,
      type: 1,
      upperMid: 0,
      sort: SORT_HOT,
      roots: [],
      topRpids: new Set(),
      collapsed: new Set(),
      likeBusy: new Set(),
      count: 0,
      next: 0,
      nextOffset: '',
      useWbi: true,
      isEnd: false,
      view: getCfg('commentView') || 'tree',
    };

    let SortCache = {};
    let rootEl = null;
    let listEl = null;
    let headHost = null;
    let nativeEl = null;
    let hostEl = null;
    let mounted = false;
    let booting = false;
    let moreBusy = false;
    let emptyStreak = 0;
    let pollTimer = null;
    let ro = null;
    let paintRaf = 0;
    let lastAutoScroll = 0;
    let navToken = 0;
    let prevOid = null;
    let oidFromDom = false;
    const epAidCache = {};

    function isAncestor(a, b) {
      let cur = b, guard = 0;
      while (cur && guard++ < 5000) {
        if (cur === a) return true;
        cur = cur.parent;
      }
      return false;
    }

    function buildTree(flat, rootRpid) {
      const map = new Map();
      const order = [];
      (flat || []).forEach((r) => {
        if (!r || r.rpid == null) return;
        const k = String(r.rpid);
        if (map.has(k)) return;
        const node = { reply: r, key: k, children: [], parent: null, depth: 0 };
        map.set(k, node);
        order.push(node);
      });
      const rootKey = String(rootRpid);
      const roots = [];
      order.forEach((node) => {
        const pk = node.reply.parent != null ? String(node.reply.parent) : '';
        const p = (pk && pk !== rootKey && pk !== '0') ? map.get(pk) : null;
        if (p && p !== node && !isAncestor(node, p)) {
          node.parent = p;
          p.children.push(node);
        } else {
          roots.push(node);
        }
      });
      const setDepth = (n, d) => { n.depth = d; n.children.forEach((c) => setDepth(c, d + 1)); };
      roots.forEach((n) => setDepth(n, 0));
      const byTime = (a, b) => (a.reply.ctime || 0) - (b.reply.ctime || 0);
      const sortRec = (arr) => { arr.sort(byTime); arr.forEach((n) => sortRec(n.children)); };
      sortRec(roots);
      return roots;
    }

    let activeSlots = 0;
    const slotQueue = [];
    function runSlot(fn) {
      return new Promise((res, rej) => {
        slotQueue.push({ fn, res, rej });
        pumpSlots();
      });
    }
    function pumpSlots() {
      while (activeSlots < CONF.fetchConcurrency && slotQueue.length) {
        const task = slotQueue.shift();
        activeSlots++;
        Promise.resolve().then(task.fn).then(task.res, task.rej).finally(() => {
          activeSlots--;
          pumpSlots();
        });
      }
    }

    const aidCache = {};
    function readParamsFromDom() {
      try {
        const list = document.querySelectorAll('bili-comments');
        for (const bc of list) {
          const raw = bc.getAttribute('data-params') || bc.dataset.params;
          if (raw) {
            if (raw.trim().startsWith('{')) {
              const p = JSON.parse(raw);
              if (p && p.oid) return { type: Number(p.type) || 1, oid: Number(p.oid) };
            } else {
              const parts = String(raw).split(',');
              const t = Number(parts[0]);
              const o = Number(parts[1]);
              if (o > 0) return { type: t > 0 ? t : 1, oid: o };
            }
          }
          if (bc.oid) return { type: Number(bc.type) || 1, oid: Number(bc.oid) };
        }
      } catch (_) {}
      return null;
    }

    function readNextDataAid(targetEpId) {
      try {
        const nd = document.getElementById('__NEXT_DATA__');
        if (nd && nd.textContent) {
          const epMatch = location.pathname.match(/\/play\/ep(\d+)/i);
          const epId = targetEpId != null ? Number(targetEpId) : (epMatch ? Number(epMatch[1]) : 0);
          const m = nd.textContent;
          if (epId) {
            const epRe = new RegExp(`"id"\\s*:\\s*${epId}[^}]*?"aid"\\s*:\\s*(\\d+)|"aid"\\s*:\\s*(\\d+)[^}]*?"id"\\s*:\\s*${epId}`);
            const hit = m.match(epRe);
            return hit ? Number(hit[1] || hit[2]) : 0;
          }
          const aidHit = m.match(/"epInfo"\s*:\s*\{[^}]*"aid"\s*:\s*(\d+)/) ||
            m.match(/"aid"\s*:\s*(\d+)/);
          if (aidHit) return Number(aidHit[1]);
        }
      } catch (_) {}
      return 0;
    }

    async function resolveOid() {
      const pathname = location.pathname;
      const sp = new URLSearchParams(location.search);
      oidFromDom = false;

      // 1) 视频页 / 显式查询参数最可信（SPA 切视频时组件 data-params 可能仍停留在上一视频）
      const oidParam = sp.get('oid');
      const avMatch = pathname.match(/\/video\/av(\d+)/i);
      const bvidMatch = pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i) ||
        location.search.match(/[?&]bvid=(BV[0-9A-Za-z]+)/i);

      if (oidParam && /^\d+$/.test(oidParam)) return Number(oidParam);
      if (avMatch) return Number(avMatch[1]);

      if (bvidMatch) {
        const bvid = bvidMatch[1];
        try {
          const st = PW.__INITIAL_STATE__;
          if (st && st.videoData && st.videoData.bvid === bvid && st.videoData.aid) {
            return Number(st.videoData.aid);
          }
          if (st && st.aid && st.bvid === bvid) return Number(st.aid);
        } catch (_) {}
        if (aidCache[bvid]) return aidCache[bvid];
        try {
          const d = await biliApi('GET', '/x/web-interface/view', { bvid });
          if (d && d.aid) {
            aidCache[bvid] = Number(d.aid);
            return aidCache[bvid];
          }
        } catch (_) {}
        // 有明确 bvid 时不回退到可能滞后的 DOM data-params，交由轮询重试
        return null;
      }

      // 2) 番剧 / 影视 / 课堂显式分集 URL（epId）：优先于 DOM data-params，避免切集读取到上一集 oid
      const isMediaSeason = /^\/(bangumi|cheese)\/play\//.test(pathname);
      if (isMediaSeason) {
        const isCheese = /^\/cheese\/play\//.test(pathname);
        if (isCheese) State.type = 33;
        else State.type = 1;
        const epMatch = pathname.match(/\/play\/ep(\d+)/i);
        const ssMatch = pathname.match(/\/play\/ss(\d+)/i);
        const epId = epMatch ? Number(epMatch[1]) : Number(sp.get('ep_id') || 0);
        const ssId = ssMatch ? Number(ssMatch[1]) : Number(sp.get('season_id') || 0);
        const epPrefix = isCheese ? 'cheese:' : 'pgc:';

        const cacheEpisodes = (eps) => {
          (eps || []).forEach((x) => {
            if (!x) return;
            const id = Number(x.id || x.ep_id || 0);
            if (!id) return;
            if (x.aid) epAidCache[epPrefix + id] = Number(x.aid);
            else if (isCheese) epAidCache[epPrefix + id] = id;
          });
        };

        if (epId) {
          if (epAidCache[epPrefix + epId]) return epAidCache[epPrefix + epId];

          const nextAid = readNextDataAid(epId);
          if (nextAid > 0) {
            epAidCache[epPrefix + epId] = nextAid;
            return nextAid;
          }

          try {
            const apiPath = isCheese ? '/pugv/view/web/season' : '/pgc/view/web/season';
            const d = await gmRequest({
              method: 'GET',
              url: 'https://api.bilibili.com' + apiPath + '?' + new URLSearchParams({ ep_id: epId }).toString(),
              withCredentials: true,
              headers: { Referer: 'https://www.bilibili.com/' },
            }).then((r) => JSON.parse(r.responseText));
            const res = d && (d.result || d.data);
            const eps = (res && (res.episodes || res.ep_list)) || [];
            cacheEpisodes(eps);
            if (epAidCache[epPrefix + epId]) return epAidCache[epPrefix + epId];
            const hit = eps.find((x) => Number(x.id || x.ep_id) === epId);
            if (hit && hit.aid) return Number(hit.aid);
            if (hit && (hit.id || hit.ep_id) && isCheese) return Number(hit.id || hit.ep_id);
          } catch (_) {}
          // 有明确 epId 时不回退到可能滞后的 DOM data-params 或默认 epInfo，交由轮询重试
          return null;
        }

        // 3) 仅包含 season_id 的番剧/影视/课堂 URL 或无 bvid 的列表页：仅接受不同于 prevOid 的 DOM data-params
        const domP = readParamsFromDom();
        if (domP && domP.oid && (prevOid == null || domP.oid !== prevOid)) {
          State.type = domP.type;
          oidFromDom = true;
          return domP.oid;
        }

        if (ssId) {
          try {
            const apiPath = isCheese ? '/pugv/view/web/season' : '/pgc/view/web/season';
            const d = await gmRequest({
              method: 'GET',
              url: 'https://api.bilibili.com' + apiPath + '?' + new URLSearchParams({ season_id: ssId }).toString(),
              withCredentials: true,
              headers: { Referer: 'https://www.bilibili.com/' },
            }).then((r) => JSON.parse(r.responseText));
            const res = d && (d.result || d.data);
            const eps = (res && (res.episodes || res.ep_list)) || [];
            cacheEpisodes(eps);
            if (eps[0] && eps[0].aid) return Number(eps[0].aid);
            if (eps[0] && (eps[0].id || eps[0].ep_id) && isCheese) return Number(eps[0].id || eps[0].ep_id);
          } catch (_) {}
        }
        return null;
      }

      // 3b) 非番剧的列表/合集等无显式 bvid 页面：读取 DOM data-params（跳过上一视频滞留值）
      const domP = readParamsFromDom();
      if (domP && domP.oid && (prevOid == null || domP.oid !== prevOid)) {
        State.type = domP.type;
        oidFromDom = true;
        return domP.oid;
      }

      // 4) 通用兜底（仅首次加载使用）
      if (prevOid == null) {
        try {
          const st = PW.__INITIAL_STATE__;
          const aid = (st && st.videoData && st.videoData.aid) ||
            (st && st.epInfo && (st.epInfo.aid || st.epInfo.ep_id)) ||
            (st && st.aid);
          if (aid) return Number(aid);
        } catch (_) {}
      }
      return null;
    }

    function hasEditorDeep(node) {
      if (!node) return false;
      const tag = (node.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'bili-comment-box' || tag === 'input') return true;
      try {
        if (node.querySelector && node.querySelector('textarea, bili-comment-box, [contenteditable="true"]')) return true;
      } catch (_) {}
      if (node.shadowRoot) {
        try {
          if (node.shadowRoot.querySelector('textarea, bili-comment-box, [contenteditable="true"]')) return true;
        } catch (_) {}
      }
      return false;
    }

    function applyStyleToNativeEl(elBc, hideList, canHideHeaderBar) {
      if (!elBc || !elBc.shadowRoot) return;
      const sr = elBc.shadowRoot;
      const styleId = 'bwe-hide-native-list';

      // 监听 bili-comments shadowRoot 内部异步挂载 bili-comments-header-renderer
      if (!elBc.__bweShadowObs && typeof MutationObserver !== 'undefined') {
        try {
          elBc.__bweShadowObs = new MutationObserver(() => {
            if (mounted && State.view === 'tree') {
              applyStyleToNativeEl(elBc, true, !!(headHost && headHost.isConnected && !headHost.classList.contains('tl-hidden')));
            }
          });
          elBc.__bweShadowObs.observe(sr, { childList: true });
        } catch (_) {}
      }

      let st = sr.getElementById(styleId);
      if (hideList) {
        if (!st) {
          st = document.createElement('style');
          st.id = styleId;
          st.textContent = '#contents, #end, .bili-comments-bottom-fixed-wrapper { display: none !important; }';
          sr.appendChild(st);
        }
        const hdr = sr.querySelector('bili-comments-header-renderer');
        if (hdr && hdr.shadowRoot) {
          let hst = hdr.shadowRoot.getElementById(styleId);
          if (canHideHeaderBar) {
            const safeHide = [];
            for (const sel of ['#navbar', '#top-reply']) {
              const part = hdr.shadowRoot.querySelector(sel);
              // 即使 #navbar 尚未完成 Lit 首次渲染，也先写入隐藏规则，避免出现双层标题
              if (!part || !hasEditorDeep(part)) safeHide.push(sel);
            }
            if (safeHide.length) {
              const css = safeHide.join(', ') + ' { display: none !important; } #commentbox { margin-bottom: 10px !important; }';
              if (!hst) {
                hst = document.createElement('style');
                hst.id = styleId;
                hdr.shadowRoot.appendChild(hst);
              }
              if (hst.textContent !== css) hst.textContent = css;
            }
          } else if (hst) {
            hst.remove();
          }
        }
      } else {
        if (st) st.remove();
        const hdr = sr.querySelector('bili-comments-header-renderer');
        if (hdr && hdr.shadowRoot) {
          const hst = hdr.shadowRoot.getElementById(styleId);
          if (hst) hst.remove();
        }
      }
    }

    function applyNativeShadowStyle(hideList) {
      applyCommentFont();
      const allNative = document.querySelectorAll('bili-comments');
      if (allNative.length && (!nativeEl || !nativeEl.isConnected)) {
        nativeEl = allNative[0];
      }
      const canHideHeaderBar = hideList && !!(headHost && headHost.isConnected && !headHost.classList.contains('tl-hidden'));
      allNative.forEach((bc) => applyStyleToNativeEl(bc, hideList, canHideHeaderBar));
      if (nativeEl && nativeEl.shadowRoot && !Array.from(allNative).includes(nativeEl)) {
        applyStyleToNativeEl(nativeEl, hideList, canHideHeaderBar);
      }
    }

    function checkDomOidDrift() {
      if (!mounted || !oidFromDom || !State.oid) return false;
      const domP = readParamsFromDom();
      if (domP && domP.oid && domP.oid !== State.oid && domP.oid !== prevOid) {
        log('检测到 DOM 评论区 oid 变更:', State.oid, '->', domP.oid);
        reset();
        startPolling();
        return true;
      }
      return false;
    }

    function syncNativeVisibility() {
      if (!mounted) return;
      if (checkDomOidDrift()) return;
      ensureAnchorsOrder();
      applyNativeShadowStyle(State.view === 'tree');
    }

    function applyView() {
      const isTree = State.view === 'tree';
      if (rootEl) rootEl.classList.toggle('tl-hidden', !isTree);
      if (headHost) headHost.classList.toggle('tl-hidden', !isTree);
      applyNativeShadowStyle(isTree);
      if (typeof PageToggles.syncUI === 'function') PageToggles.syncUI();
    }

    async function setView(v) {
      State.view = v === 'native' ? 'native' : 'tree';
      setCfg('commentView', State.view);
      applyView();
      if (State.view === 'tree' && !mounted) {
        await boot();
      } else if (State.view === 'tree') {
        schedulePaint();
      }
    }

    function openViewer(list, startIdx) {
      let idx = startIdx || 0;
      const wrap = el('div', 'bwe-viewer');
      const img = el('img');
      const closeBtn = el('button', 'bwe-vv-close', '×');
      const prevBtn = el('button', 'bwe-vv-btn prev', '‹');
      const nextBtn = el('button', 'bwe-vv-btn next', '›');
      const countEl = el('div', 'bwe-vv-count');

      const show = () => {
        img.src = list[idx];
        countEl.textContent = `${idx + 1} / ${list.length}`;
        prevBtn.style.display = list.length > 1 ? '' : 'none';
        nextBtn.style.display = list.length > 1 ? '' : 'none';
        countEl.style.display = list.length > 1 ? '' : 'none';
      };
      const destroy = () => {
        document.removeEventListener('keydown', onKey);
        wrap.remove();
      };
      const onKey = (e) => {
        if (e.key === 'Escape') destroy();
        else if (e.key === 'ArrowLeft' && list.length > 1) { idx = (idx - 1 + list.length) % list.length; show(); }
        else if (e.key === 'ArrowRight' && list.length > 1) { idx = (idx + 1) % list.length; show(); }
      };
      closeBtn.onclick = destroy;
      wrap.onclick = (e) => { if (e.target === wrap) destroy(); };
      prevBtn.onclick = (e) => { e.stopPropagation(); idx = (idx - 1 + list.length) % list.length; show(); };
      nextBtn.onclick = (e) => { e.stopPropagation(); idx = (idx + 1) % list.length; show(); };
      document.addEventListener('keydown', onKey);

      wrap.append(img, closeBtn, prevBtn, nextBtn, countEl);
      document.body.appendChild(wrap);
      show();
    }

    function makeVideoLinkHtml(href, label, tip, dataAttr) {
      const extra = dataAttr ? ' ' + dataAttr : '';
      return `<a class="tl-at tl-vlink" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(tip || href)}"${extra}>${VIDEO_LINK_ICON}<span class="tl-vtitle">${esc(label)}</span></a>`;
    }

    function renderContentHtml(reply) {
      const content = reply.content || {};
      let raw = unent(content.message || '');
      const emotes = content.emote || {};
      const members = content.members || [];
      const jumpUrl = content.jump_url || {};
      const memberMap = {};
      members.forEach((m) => { if (m && m.uname) memberMap[m.uname] = m.mid; });

      const tokens = [];
      const putTok = (html) => {
        const id = `\x00T${tokens.length}\x00`;
        tokens.push(html);
        return id;
      };

      // 1) 表情
      const emoteKeys = Object.keys(emotes);
      if (emoteKeys.length) {
        emoteKeys.sort((a, b) => b.length - a.length);
        emoteKeys.forEach((k) => {
          const em = emotes[k];
          if (!em || !em.url) return;
          const url = String(em.url).replace(/^http:/, 'https:');
          raw = raw.split(k).join(putTok(`<img class="tl-emote" src="${esc(url)}" alt="${esc(k)}" title="${esc(k)}" loading="lazy">`));
        });
      }

      // 2) @用户
      Object.keys(memberMap).sort((a, b) => b.length - a.length).forEach((uname) => {
        const mid = memberMap[uname];
        raw = raw.split('@' + uname).join(
          putTok(`<a class="tl-at" href="https://space.bilibili.com/${esc(mid)}" target="_blank" rel="noopener">@${esc(uname)}</a>`)
        );
      });

      // 3) 接口返回的 jump_url（跳过搜索词条，优先展示原生已解析的视频/专栏标题）
      const jumpKeys = Object.keys(jumpUrl).sort((a, b) => b.length - a.length);
      jumpKeys.forEach((key) => {
        if (!key || !raw.includes(key)) return;
        const info = jumpUrl[key];
        if (!info || (info.extra && info.extra.is_word_search)) return;
        let href = String(info.pc_url || info.url || '').trim();
        if (href.startsWith('//')) href = 'https:' + href;
        if (!href) {
          if (/^https?:\/\//i.test(key)) href = key;
          else if (/^BV[0-9A-Za-z]{10}$/.test(key)) href = 'https://www.bilibili.com/video/' + key;
          else if (/^av\d+$/i.test(key)) href = 'https://www.bilibili.com/video/' + key.toLowerCase();
          else if (/^b23\.tv\/[0-9A-Za-z]+/i.test(key)) href = 'https://' + key;
        }
        href = fixAcgTvUrl(href);
        if (!/^https?:\/\//i.test(href)) return;

        const mBv = href.match(/\/video\/(BV[0-9A-Za-z]{10})/i) || key.match(/^(BV[0-9A-Za-z]{10})$/);
        const mAv = href.match(/\/video\/av(\d+)/i) || key.match(/^av(\d+)$/i);
        const mB23 = href.match(/^https?:\/\/b23\.tv\/[0-9A-Za-z]+/i) || key.match(/^(?:https?:\/\/)?b23\.tv\/[0-9A-Za-z]+/i);
        const title = String(info.title || '').trim();
        const isRawLabel = !title || title === key || /^(?:https?:\/\/)?(?:www\.)?(?:b23\.tv\/|bilibili\.com\/video\/)/i.test(title) || /^(?:BV[0-9A-Za-z]{10}|av\d+)$/i.test(title);

        let html;
        if (mBv || mAv || mB23) {
          let dataAttr = '';
          if (isRawLabel) {
            if (mBv) dataAttr = `data-bwe-bv="${esc(mBv[1])}"`;
            else if (mAv) dataAttr = `data-bwe-av="${esc(mAv[1])}"`;
            else if (mB23) dataAttr = `data-bwe-b23="${esc(/^https?:\/\//i.test(mB23[0]) ? mB23[0] : 'https://' + mB23[0])}"`;
          }
          html = makeVideoLinkHtml(href, title || key, key, dataAttr);
        } else {
          html = `<a class="tl-at tl-url" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(key)}">${esc(title || key)}</a>`;
        }
        raw = raw.split(key).join(putTok(html));
      });

      // 4) 自动识别完整超链接（含 bilibili 视频链接、b23.tv 短链、acg.tv/sm 修复与任意 http/https 链接）
      raw = raw.replace(/(https?:\/\/[^\s<>"'\x00\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]+)/gi, (m) => {
        const { url, trail } = trimUrlTrailing(m);
        if (!url) return m;
        const fixed = fixAcgTvUrl(url);
        const mBv = fixed.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]{10})/i);
        if (mBv) {
          return putTok(makeVideoLinkHtml(fixed, mBv[1], url, `data-bwe-bv="${esc(mBv[1])}"`)) + trail;
        }
        const mAv = fixed.match(/bilibili\.com\/video\/av(\d+)/i);
        if (mAv) {
          return putTok(makeVideoLinkHtml(fixed, 'av' + mAv[1], url, `data-bwe-av="${esc(mAv[1])}"`)) + trail;
        }
        if (/^https?:\/\/b23\.tv\/[0-9A-Za-z]+/i.test(fixed)) {
          return putTok(makeVideoLinkHtml(fixed, fixed, url, `data-bwe-b23="${esc(fixed)}"`)) + trail;
        }
        return putTok(`<a class="tl-at tl-url" href="${esc(fixed)}" target="_blank" rel="noopener noreferrer">${esc(fixed)}</a>`) + trail;
      });

      // 5) 裸写 b23.tv 短链接
      raw = raw.replace(/(^|[^\w/\x00])(b23\.tv\/[0-9A-Za-z]{4,20})(?=$|[^\w/])/gi, (m, pre, shortUrl) => {
        const full = 'https://' + shortUrl;
        return pre + putTok(makeVideoLinkHtml(full, shortUrl, full, `data-bwe-b23="${esc(full)}"`));
      });

      // 6) 独立 BV 号 / av 号（自动解析为视频标题）
      raw = raw.replace(/(^|[^\w/\x00])(BV[0-9A-Za-z]{10})(?=$|[^\w])/g, (m, pre, bv) => {
        return pre + putTok(makeVideoLinkHtml('https://www.bilibili.com/video/' + bv, bv, bv, `data-bwe-bv="${esc(bv)}"`));
      });
      raw = raw.replace(/(^|[^\w/\x00])(av\d{2,12})(?=$|[^\w])/gi, (m, pre, av) => {
        const aid = av.slice(2);
        return pre + putTok(makeVideoLinkHtml('https://www.bilibili.com/video/' + av.toLowerCase(), av, av, `data-bwe-av="${esc(aid)}"`));
      });

      // 7) 独立 Niconico sm / nm 号
      raw = raw.replace(/(^|[^\w/\x00])((?:sm|nm)\d{1,12})(?=$|[^\w])/gi, (m, pre, sm) => {
        const id = sm.toLowerCase();
        return pre + putTok(`<a class="tl-at tl-url" href="https://www.nicovideo.jp/watch/${esc(id)}" target="_blank" rel="noopener noreferrer" title="在 Niconico 观看 ${esc(id)}">${esc(sm)}</a>`);
      });

      // 8) 转义剩余纯文本、高亮回复对象与视频时间戳
      raw = esc(raw).replace(/(回复\s+)(@[^\s:：]+)/g, (m, pre, at) => {
        return `${pre}<span style="color:var(--tl-blue)">${at}</span>`;
      });

      raw = raw.replace(/(^|[\s(（【])((?:\d{1,2}:)?\d{1,2}:\d{2})(?=$|[\s)）】,.，。!！?？])/g, (m, pre, ts) => {
        const parts = ts.split(':').map(Number);
        const secs = parts.length === 3 ? (parts[0] * 3600 + parts[1] * 60 + parts[2]) : (parts[0] * 60 + parts[1]);
        return `${pre}<a class="tl-seek" data-seek="${secs}" title="跳转到 ${ts}">${ts}</a>`;
      });

      return raw.replace(/\x00T(\d+)\x00/g, (_, idx) => tokens[Number(idx)] || '');
    }

    function seekVideo(secs) {
      try {
        const v = document.querySelector('#bilibili-player video, bwp-video');
        if (v && typeof v.currentTime === 'number') {
          v.currentTime = secs;
          if (v.paused && typeof v.play === 'function') v.play().catch(() => {});
          toast(`已跳转到 ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
        }
      } catch (_) {}
    }

    function thumbSvg(down) {
      const style = down ? ' style="transform:rotate(180deg)"' : '';
      return `<svg viewBox="0 0 24 24"${style}><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3m7-2V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/></svg>`;
    }

    async function doLike(reply, btn, hateBtn) {
      const csrf = getCookie('bili_jct');
      if (!csrf) { toast('请先登录B站账号', 'warn'); return; }
      const key = String(reply.rpid);
      if (State.likeBusy.has(key)) return;
      State.likeBusy.add(key);
      const wasHated = hateBtn && hateBtn.classList.contains('hated');
      const liked = btn.classList.toggle('liked');
      if (liked && wasHated) hateBtn.classList.remove('hated');
      try {
        await biliApi('POST', '/x/v2/reply/action', {
          oid: State.oid, type: State.type, rpid: reply.rpid,
          action: liked ? 1 : 0, csrf,
        });
        reply.action = liked ? 1 : 0;
        reply.like = Math.max(0, (reply.like || 0) + (liked ? 1 : -1));
        btn.querySelector('span').textContent = reply.like ? fmtNum(reply.like) : '';
      } catch (e) {
        btn.classList.toggle('liked', !liked);
        if (liked && wasHated) hateBtn.classList.add('hated');
        toast(e.message, 'error');
      } finally {
        State.likeBusy.delete(key);
      }
    }

    async function doHate(reply, btn, likeBtn) {
      const csrf = getCookie('bili_jct');
      if (!csrf) { toast('请先登录B站账号', 'warn'); return; }
      const key = String(reply.rpid);
      if (State.likeBusy.has(key)) return;
      State.likeBusy.add(key);
      const wasLiked = likeBtn && likeBtn.classList.contains('liked');
      const hated = btn.classList.toggle('hated');
      if (hated && wasLiked) {
        likeBtn.classList.remove('liked');
      }
      try {
        await biliApi('POST', '/x/v2/reply/hate', {
          oid: State.oid, type: State.type, rpid: reply.rpid,
          action: hated ? 1 : 0, csrf,
        });
        reply.action = hated ? 2 : 0;
        if (hated && wasLiked) {
          reply.like = Math.max(0, (reply.like || 0) - 1);
          const sp = likeBtn.querySelector('span');
          if (sp) sp.textContent = reply.like ? fmtNum(reply.like) : '';
        }
      } catch (e) {
        btn.classList.toggle('hated', !hated);
        if (hated && wasLiked) likeBtn.classList.add('liked');
        toast(e.message, 'error');
      } finally {
        State.likeBusy.delete(key);
      }
    }

    let emotePkgCache = null;
    let emotePkgPromise = null;

    async function loadEmotePackages() {
      if (emotePkgCache && emotePkgCache.length) return emotePkgCache;
      if (emotePkgPromise) return emotePkgPromise;
      emotePkgPromise = (async () => {
        const normalize = (pkgs) => (pkgs || [])
          .filter((p) => p && Array.isArray(p.emote) && p.emote.length)
          .map((p) => ({
            id: p.id,
            text: p.text || '表情',
            type: p.type,
            url: String(p.url || '').replace(/^http:/, 'https:'),
            emote: p.emote.map((e) => ({
              text: e.text || '',
              url: String(e.url || '').replace(/^http:/, 'https:'),
              type: e.type,
              size: (e.meta && e.meta.size) || 1,
            })).filter((e) => e.text),
          }));

        try {
          const d = await biliApi('GET', '/x/emote/user/panel/web', { business: 'reply' });
          const pkgs = normalize(d && d.packages);
          if (pkgs.length) { emotePkgCache = pkgs; return pkgs; }
        } catch (_) {}

        try {
          const d2 = await biliApi('GET', '/x/emote/package', { business: 'reply', ids: '1,2,4' });
          const pkgs2 = normalize(d2 && d2.packages);
          if (pkgs2.length) { emotePkgCache = pkgs2; return pkgs2; }
        } catch (_) {}

        emotePkgCache = [{
          id: 0,
          text: '常用',
          type: 4,
          url: '',
          emote: ['[doge]', '[滑稽]', '[笑哭]', '[捂脸]', '[吃瓜]', '[妙啊]', '[支持]', '[点赞]', '[热词系列_知识增加]', '( ゜- ゜)つロ', '(・∀・)', '(｀・ω・´)'].map((t) => ({
            text: t, url: '', type: 4, size: 1,
          })),
        }];
        return emotePkgCache;
      })().finally(() => { emotePkgPromise = null; });
      return emotePkgPromise;
    }

    function insertAtCursor(ta, text) {
      const start = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
      const end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
      ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
      const pos = start + text.length;
      ta.focus();
      try { ta.setSelectionRange(pos, pos); } catch (_) {}
    }

    function openInlineEditor(host, reply) {
      const old = host.querySelector('.tl-editor');
      if (old) {
        if (typeof old._bweCleanup === 'function') old._bweCleanup();
        old.remove();
        schedulePaint();
        return;
      }
      const box = el('div', 'tl-editor');
      const ta = el('textarea');
      ta.placeholder = '回复 @' + ((reply.member && reply.member.uname) || '') + '：（Ctrl+Enter 发送）';
      const bar = el('div', 'tl-editor-bar');
      const left = el('div', 'tl-editor-left');
      const right = el('div', 'tl-editor-right');

      const emoteBtn = el('button', 'tl-emote-btn',
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M8.5 14.5c1 1.6 2.3 2.3 3.5 2.3s2.5-.7 3.5-2.3" stroke-linecap="round"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/></svg><span>表情</span>');
      emoteBtn.type = 'button';
      emoteBtn.title = '插入表情';

      const cancel = el('button', 'tl-btn', '取消');
      cancel.type = 'button';
      const send = el('button', 'tl-btn primary', '发布');
      send.type = 'button';

      let panel = null;
      let activePkgIdx = 0;

      const closePanel = () => {
        if (panel) {
          panel.remove();
          panel = null;
        }
        emoteBtn.classList.remove('active');
        schedulePaint();
      };

      const onDocClick = (e) => {
        if (!box.isConnected) {
          document.removeEventListener('click', onDocClick, true);
          return;
        }
        if (panel && !panel.contains(e.target) && !emoteBtn.contains(e.target)) {
          closePanel();
        }
      };
      document.addEventListener('click', onDocClick, true);

      const cleanup = () => {
        document.removeEventListener('click', onDocClick, true);
      };
      box._bweCleanup = cleanup;

      const renderPanelPackages = (pkgs) => {
        if (!panel || !panel.isConnected) return;
        panel.innerHTML = '';
        if (activePkgIdx >= pkgs.length) activePkgIdx = 0;
        const curPkg = pkgs[activePkgIdx];

        const grid = el('div', 'tl-emote-grid');
        (curPkg.emote || []).forEach((em) => {
          const isText = em.type === 4 || !em.url || !/^https?:\/\//.test(em.url);
          const item = el('button', 'tl-emote-item' + (isText ? ' txt' : (em.size === 2 ? ' lg' : '')));
          item.type = 'button';
          item.title = em.text;
          if (isText) {
            item.textContent = em.text;
          } else {
            const img = el('img');
            img.src = em.url + (em.size === 2 ? '@100w_100h.webp' : '@64w_64h.webp');
            img.alt = em.text;
            img.loading = 'lazy';
            item.appendChild(img);
          }
          item.onclick = (ev) => {
            ev.stopPropagation();
            insertAtCursor(ta, em.text);
          };
          grid.appendChild(item);
        });
        panel.appendChild(grid);

        if (pkgs.length > 1) {
          const tabs = el('div', 'tl-emote-tabs');
          pkgs.forEach((p, idx) => {
            const tab = el('button', 'tl-emote-tab' + (idx === activePkgIdx ? ' active' : ''));
            tab.type = 'button';
            tab.title = p.text;
            if (p.url && /^https?:\/\//.test(p.url)) {
              const img = el('img');
              img.src = p.url + '@48w_48h.webp';
              img.alt = p.text;
              tab.appendChild(img);
            } else {
              tab.textContent = p.text.slice(0, 4);
            }
            tab.onclick = (ev) => {
              ev.stopPropagation();
              activePkgIdx = idx;
              renderPanelPackages(pkgs);
            };
            tabs.appendChild(tab);
          });
          panel.appendChild(tabs);
        }
        schedulePaint();
      };

      emoteBtn.onclick = async (e) => {
        e.stopPropagation();
        if (panel) { closePanel(); return; }
        emoteBtn.classList.add('active');
        panel = el('div', 'tl-emote-panel');
        panel.innerHTML = '<div class="tl-emote-state">正在加载表情…</div>';
        box.appendChild(panel);
        schedulePaint();
        const pkgs = await loadEmotePackages();
        renderPanelPackages(pkgs);
      };

      const doSubmit = async () => {
        const msg = ta.value.trim();
        if (!msg) return;
        const csrf = getCookie('bili_jct');
        if (!csrf) { toast('请先登录B站账号', 'warn'); return; }
        send.disabled = true;
        try {
          const root = reply.root && Number(reply.root) !== 0 ? reply.root : reply.rpid;
          const resJson = await biliApi('POST', '/x/v2/reply/add', {
            oid: State.oid, type: State.type, root, parent: reply.rpid,
            message: msg, csrf,
          }, { rawJson: true });
          if (resJson.code !== 0) throw new Error((resJson.message || '发布失败') + '(' + resJson.code + ')');
          toast('回复已发送，正在进行阿瓦隆检测…');
          cleanup();
          box.remove();
          schedulePaint();
          Avalon.inspectReplyAdd(resJson, State.oid, State.type);
        } catch (e) {
          toast(e.message, 'error');
        } finally {
          send.disabled = false;
        }
      };

      cancel.onclick = () => { cleanup(); box.remove(); schedulePaint(); };
      send.onclick = doSubmit;
      ta.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          doSubmit();
        }
      });

      left.appendChild(emoteBtn);
      right.append(cancel, send);
      bar.append(left, right);
      box.append(ta, bar);
      host.appendChild(box);
      ta.focus();
      schedulePaint();
    }

    function countDesc(node) {
      let n = 0;
      (node.children || []).forEach((c) => { n += 1 + countDesc(c); });
      return n;
    }

    function avSize(depth) {
      return Number(depth) === 0 ? CONF.rootAvatar : CONF.subAvatar;
    }

    function rowLeft(depth) {
      const effD = Math.min(Number(depth) || 0, CONF.maxIndentLevel);
      return CONF.baseLeft + effD * CONF.indent;
    }

    function centerX(depth) {
      return rowLeft(depth) + avSize(depth) / 2;
    }

    function paintLines() {
      if (!listEl || !listEl.isConnected) return;
      const kids = listEl.querySelectorAll('.tl-kid');
      for (let i = 0; i < kids.length; i++) {
        const wrap = kids[i];
        const spine = wrap.querySelector(':scope > .tl-spine');
        const box = wrap.querySelector(':scope > .tl-children');
        const row = wrap.querySelector(':scope > .tl-row');
        if (!row) continue;
        const depth = Number(wrap.dataset.depth || 0);
        const av = avSize(depth);
        const cx = centerX(depth);
        const nodeBtn = wrap.querySelector(':scope > .tl-node');
        if (nodeBtn) {
          nodeBtn.style.left = (cx - 6) + 'px';
          nodeBtn.style.top = (av + 3) + 'px';
        }
        if (!spine) continue;
        const collapsed = !box || box.classList.contains('tl-hidden');
        if (collapsed) {
          spine.style.left = cx + 'px';
          spine.style.top = av + 'px';
          spine.style.height = '14px';
          continue;
        }
        const directKids = box.querySelectorAll(':scope > .tl-kid');
        if (!directKids.length) {
          spine.style.height = '0px';
          continue;
        }
        const wrapRect = wrap.getBoundingClientRect();
        let lastY = 0;
        for (let j = 0; j < directKids.length; j++) {
          const ck = directKids[j];
          const cr = ck.querySelector(':scope > .tl-row');
          const tick = ck.querySelector(':scope > .tl-tick');
          if (!cr) continue;
          const cDepth = Number(ck.dataset.depth || 1);
          const cAv = avSize(cDepth);
          const crRect = cr.getBoundingClientRect();
          const midY = crRect.top - wrapRect.top + cAv / 2;
          if (midY > lastY) lastY = midY;
          if (tick) {
            const targetX = rowLeft(cDepth);
            const width = targetX > cx ? (targetX - cx) : 0;
            tick.style.left = cx + 'px';
            tick.style.top = (cAv / 2) + 'px';
            tick.style.width = width + 'px';
            tick.style.height = width > 0 ? '1px' : '0px';
          }
        }
        spine.style.left = cx + 'px';
        spine.style.top = av + 'px';
        spine.style.height = Math.max(0, Math.round(lastY - av)) + 'px';
      }
    }

    function schedulePaint() {
      if (paintRaf) return;
      paintRaf = requestAnimationFrame(() => {
        paintRaf = 0;
        paintLines();
      });
    }

    function toggleFold(node, nodeBtn, wrap) {
      const box = wrap.querySelector(':scope > .tl-children');
      if (!box) return;
      const collapsed = box.classList.toggle('tl-hidden');
      nodeBtn.classList.toggle('is-collapsed', collapsed);
      if (collapsed) State.collapsed.add(node.key);
      else State.collapsed.delete(node.key);
      if (typeof wrap._bweSync === 'function') wrap._bweSync(collapsed);
      schedulePaint();
    }

    function attachParentUI(node, wrap) {
      const depth = Number(wrap.dataset.depth || 0);
      const av = avSize(depth);
      const cx = centerX(depth);

      let spine = wrap.querySelector(':scope > .tl-spine');
      if (!spine) {
        spine = el('div', 'tl-spine');
        wrap.insertBefore(spine, wrap.firstChild);
      }
      let btn = wrap.querySelector(':scope > .tl-node');
      if (!btn) {
        btn = el('div', 'tl-node');
        wrap.appendChild(btn);
      }
      btn.style.left = (cx - 6) + 'px';
      btn.style.top = (av + 3) + 'px';
      btn.classList.remove('is-collapsed');
      const total = countDesc(node);
      btn.title = `点击折叠 / 展开（${total} 条回复）`;
      btn.onclick = (e) => { e.stopPropagation(); toggleFold(node, btn, wrap); };
      return { btn, spine };
    }

    function attachPreloadNode(wrap, total, onOpen) {
      const av = avSize(0);
      const cx = centerX(0);
      const btn = el('div', 'tl-node is-collapsed');
      btn.style.left = (cx - 6) + 'px';
      btn.style.top = (av + 3) + 'px';
      btn.title = `展开 ${total} 条回复`;
      btn.onclick = (e) => { e.stopPropagation(); onOpen(); };
      wrap.appendChild(btn);
    }

    function renderNode(node, ctx) {
      const r = node.reply;
      const m = r.member || {};
      const depth = node.depth || 0;

      const wrap = el('div', 'tl-kid');
      wrap.dataset.rpid = node.key;
      wrap.dataset.depth = String(depth);
      if (depth > 0) wrap.appendChild(el('div', 'tl-tick'));

      const row = el('div', 'tl-row');
      row.style.paddingLeft = rowLeft(depth) + 'px';

      const av = el('a', 'tl-av');
      av.href = `https://space.bilibili.com/${r.mid}`;
      av.target = '_blank';
      av.rel = 'noopener';
      const avatarSrc = String(m.avatar || '').replace(/^http:/, 'https:');
      av.innerHTML = `<img src="${esc(avatarSrc)}@64w_64h.webp" loading="lazy" alt="">`;

      const main = el('div', 'tl-main');
      const meta = el('div', 'tl-meta');
      const isUP = State.upperMid && String(r.mid) === String(State.upperMid);
      const isVip = m.vip && Number(m.vip.vipStatus || m.vip.status) === 1;

      const nameLink = el('a', 'tl-name' + (isUP ? ' is-up' : (isVip ? ' is-vip' : '')), esc(m.uname || '用户'));
      nameLink.href = `https://space.bilibili.com/${r.mid}`;
      nameLink.target = '_blank';
      nameLink.rel = 'noopener';
      meta.appendChild(nameLink);

      const lv = (m.level_info && m.level_info.current_level) || 0;
      if (lv) meta.appendChild(el('span', 'tl-lv lv' + lv, 'LV' + lv));
      if (isUP) meta.appendChild(el('span', 'tl-tag', 'UP'));
      if (ctx.isRoot && State.topRpids.has(node.key)) meta.appendChild(el('span', 'tl-tag pin', '置顶'));
      if (getCfg('enableCommentIp')) {
        const ip = extractIpLocation(r, false);
        if (ip) meta.appendChild(el('span', 'tl-pill', esc(ip)));
      }
      main.appendChild(meta);

      const body = el('div', 'tl-content', renderContentHtml(r));
      body.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a.tl-seek');
        if (a) {
          e.preventDefault();
          seekVideo(Number(a.dataset.seek || 0));
        }
      });
      main.appendChild(body);
      VideoLinkResolver.hydrateLinks(body, schedulePaint);

      const pics = (r.content && r.content.pictures) || [];
      if (pics.length) {
        const pbox = el('div', 'tl-pics');
        const urls = pics.map((p) => String(p.img_src || '').replace(/^http:/, 'https:')).filter(Boolean);
        urls.forEach((u, idx) => {
          const img = el('img');
          img.src = u + '@240w_240h_1c.webp';
          img.loading = 'lazy';
          img.onclick = () => openViewer(urls, idx);
          pbox.appendChild(img);
        });
        main.appendChild(pbox);
      }

      const acts = el('div', 'tl-acts');
      acts.appendChild(el('span', 'tl-time', fmtTime(r.ctime || 0)));

      const likeBtn = el('span', 'tl-act' + (Number(r.action) === 1 ? ' liked' : ''),
        thumbSvg(false) + '<span>' + (r.like ? fmtNum(r.like) : '') + '</span>');
      likeBtn.title = '点赞';

      const hateBtn = el('span', 'tl-act' + (Number(r.action) === 2 ? ' hated' : ''), thumbSvg(true));
      hateBtn.title = '点踩';

      likeBtn.onclick = () => doLike(r, likeBtn, hateBtn);
      hateBtn.onclick = () => doHate(r, hateBtn, likeBtn);
      acts.append(likeBtn, hateBtn);

      const repBtn = el('span', 'tl-act', '回复');
      repBtn.onclick = () => openInlineEditor(main, r);
      acts.appendChild(repBtn);

      main.appendChild(acts);
      row.append(av, main);
      wrap.appendChild(row);

      if (node.children && node.children.length) {
        const box = el('div', 'tl-children');
        node.children.forEach((c) => box.appendChild(renderNode(c, { isRoot: false })));
        wrap.appendChild(box);
        const ui = attachParentUI(node, wrap);
        if (State.collapsed.has(node.key)) toggleFold(node, ui.btn, wrap);
      }
      return wrap;
    }

    async function fetchSubReplyPage(rootRpid, pn, ps) {
      const d = await biliApi('GET', '/x/v2/reply/reply', {
        type: State.type, oid: State.oid, root: rootRpid,
        pn, ps, sort: 2,
      });
      const rawArr = (d && d.replies) || [];
      const page = (d && d.page) || {};
      const serverCount = Number(page.count || page.acount || 0);
      return { rawArr, serverCount };
    }

    function renderThread(rootReply) {
      const thread = el('div', 'tl-thread');
      const total = rootReply.rcount || 0;
      const node = { reply: rootReply, children: [], depth: 0, key: String(rootReply.rpid) };
      const wrap = renderNode(node, { isRoot: true });
      thread.appendChild(wrap);
      if (total <= 0) return thread;

      const batchSize = Math.max(3, Math.min(30, Number(getCfg('replyBatchSize')) || 10));
      const pillPad = CONF.baseLeft + CONF.rootAvatar + 20; // 80px，与根评论正文左边缘对齐

      const bar = el('div', 'tl-subbar');
      bar.style.cssText = `padding-left:${pillPad}px;margin:0 0 8px;`;
      const btn = el('span', 'tl-folded', '▸ 展开 ' + fmtNum(total) + ' 条回复');
      bar.appendChild(btn);
      wrap.appendChild(bar);

      const bar2 = el('div', 'tl-subbar');
      bar2.style.cssText = `padding-left:${pillPad}px;margin:2px 0 8px;display:none;`;
      const moreBtn = el('span', 'tl-folded');
      const btn2 = el('span', 'tl-folded ghost', '▴ 收起回复');
      bar2.append(moreBtn, btn2);

      const loaded = [];
      const seen = new Set();
      let nextPn = 1;
      let serverTotal = total;
      let hasMore = true;
      let loadedOnce = false;
      let busy = false;
      let box = null;
      let ui = null;

      const updateLabels = (collapsed) => {
        const displayTotal = Math.max(serverTotal, loaded.length);
        const remain = Math.max(0, displayTotal - loaded.length);
        if (collapsed) {
          btn.textContent = loaded.length
            ? `▸ 展开回复（已加载 ${fmtNum(loaded.length)} / 共 ${fmtNum(displayTotal)} 条）`
            : `▸ 展开 ${fmtNum(displayTotal)} 条回复`;
          bar.style.display = '';
          bar2.style.display = 'none';
        } else {
          bar.style.display = 'none';
          bar2.style.display = '';
          if (hasMore) {
            const nextStep = remain > 0 ? Math.min(batchSize, remain) : batchSize;
            moreBtn.style.display = '';
            moreBtn.textContent = remain > 0
              ? `▸ 继续展开 ${nextStep} 条（已显示 ${fmtNum(loaded.length)} / ${fmtNum(displayTotal)}）`
              : `▸ 继续展开更多回复（已显示 ${fmtNum(loaded.length)} 条）`;
          } else {
            moreBtn.style.display = 'none';
          }
          btn2.textContent = `▴ 收起回复（${fmtNum(loaded.length)}）`;
        }
      };

      const renderLoadedTree = () => {
        const tree = buildTree(loaded, rootReply.rpid);
        const bump = (n) => { n.depth += 1; n.children.forEach(bump); };
        tree.forEach(bump);
        node.children = tree;

        if (!box) {
          box = el('div', 'tl-children');
          bar.after(box);
          box.after(bar2);
        } else {
          box.innerHTML = '';
        }
        tree.forEach((n) => box.appendChild(renderNode(n, { isRoot: false })));
        ui = attachParentUI(node, wrap);
        wrap._bweSync = (collapsed) => updateLabels(collapsed);
        btn.onclick = () => toggleFold(node, ui.btn, wrap);
        btn2.onclick = () => toggleFold(node, ui.btn, wrap);
      };

      const loadNextBatch = async (triggerBtn) => {
        if (busy) return;
        busy = true;
        const target = triggerBtn || (loadedOnce ? moreBtn : btn);
        target.textContent = '加载中…';
        try {
          const { rawArr, serverCount } = await runSlot(() => fetchSubReplyPage(rootReply.rpid, nextPn, batchSize));
          if (serverCount > 0) serverTotal = Math.max(serverTotal, serverCount);
          const fresh = [];
          rawArr.forEach((x) => {
            const k = String(x.rpid);
            if (!seen.has(k)) {
              seen.add(k);
              fresh.push(x);
            }
          });
          if (fresh.length) loaded.push(...fresh);
          nextPn += 1;
          hasMore = rawArr.length >= batchSize && ((nextPn - 1) * batchSize < serverTotal);

          if (!loaded.length) {
            bar.remove();
            busy = false;
            return;
          }

          loadedOnce = true;
          renderLoadedTree();
          if (State.collapsed.has(node.key) && box && !box.classList.contains('tl-hidden')) {
            toggleFold(node, ui.btn, wrap);
          } else {
            updateLabels(box ? box.classList.contains('tl-hidden') : false);
          }
          schedulePaint();
          setTimeout(schedulePaint, 280);
        } catch (e) {
          target.textContent = '加载失败：' + e.message + '（点击重试）';
        } finally {
          busy = false;
        }
      };

      btn.onclick = () => loadNextBatch(btn);
      moreBtn.onclick = () => loadNextBatch(moreBtn);

      const rawAuto = getCfg('autoExpandMax');
      const autoExpandMax = rawAuto === 0 || rawAuto === '0' ? 0 : (Number(rawAuto) || 3);
      if (autoExpandMax > 0 && total > 0 && total <= autoExpandMax) {
        loadNextBatch(btn);
      } else {
        attachPreloadNode(wrap, total, () => {
          State.collapsed.delete(node.key);
          loadNextBatch(btn);
        });
      }
      return thread;
    }

    async function fetchMainPage(mode) {
      if (State.useWbi) {
        try {
          const signed = await signWbiParams({
            oid: State.oid,
            type: State.type,
            mode,
            pagination_str: JSON.stringify({ offset: State.nextOffset || '' }),
            plat: 1,
            seek_rpid: '',
            web_location: '1315875',
          });
          return await biliApi('GET', '/x/v2/reply/wbi/main', signed);
        } catch (e) {
          if (e.biliCode === 12002) throw e;
          log('WBI main fallback to legacy main:', e.message);
          State.useWbi = false;
        }
      }
      return await biliApi('GET', '/x/v2/reply/main', {
        type: State.type, oid: State.oid, mode, next: State.next || 0, plat: 1,
      });
    }

    async function loadPage(reset, force) {
      const mode = State.sort === SORT_HOT ? 3 : 2;
      if (reset) {
        State.roots = [];
        State.next = 0;
        State.nextOffset = '';
        State.isEnd = false;
        const cached = !force && SortCache[mode];
        if (cached) {
          State.roots = cached.roots.slice();
          State.count = cached.count;
          State.next = cached.next;
          State.nextOffset = cached.nextOffset;
          State.isEnd = cached.isEnd;
          State.topRpids = new Set(cached.top);
          if (cached.upper) State.upperMid = cached.upper;
          return;
        }
      }

      let d;
      try {
        d = await fetchMainPage(mode);
      } catch (e) {
        if (e.biliCode === 12002) {
          const alts = [1, 33, 12].filter((t) => t !== State.type);
          for (const t of alts) {
            try {
              State.type = t;
              d = await fetchMainPage(mode);
              if (d) break;
            } catch (_) {}
          }
        }
        if (!d) throw e;
      }

      let list = (d && d.replies) || [];
      const cur = (d && d.cursor) || {};
      if (cur.all_count != null) State.count = cur.all_count;
      State.next = cur.next || 0;
      State.nextOffset = (cur.pagination_reply && cur.pagination_reply.next_offset) || '';
      State.isEnd = !!cur.is_end;
      if (d && d.upper && d.upper.mid) State.upperMid = d.upper.mid;

      const idOf = (x) => String((x && (x.rpid || x.rpid_str)) || '');
      const tops = [];
      const pushTop = (t) => {
        if (!t || !idOf(t) || !(t.content || t.member)) return;
        if (!tops.some((x) => idOf(x) === idOf(t))) tops.push(t);
      };
      const top = (d && d.top) || {};
      pushTop(top.upper);
      pushTop(top.admin);
      (d.top_replies || []).forEach((t) => {
        if (t && Number(t.root || 0) === 0) pushTop(t);
      });
      if (tops.length) State.topRpids = new Set(tops.map(idOf));
      if (tops.length && reset) {
        list = tops.concat(list.filter((x) => !State.topRpids.has(idOf(x))));
      }

      if (reset) {
        State.roots = list;
      } else {
        const seen = new Set(State.roots.map(idOf));
        list.forEach((x) => {
          if (!seen.has(idOf(x))) { seen.add(idOf(x)); State.roots.push(x); }
        });
      }

      SortCache[mode] = {
        roots: State.roots.slice(),
        count: State.count,
        next: State.next,
        nextOffset: State.nextOffset,
        isEnd: State.isEnd,
        top: Array.from(State.topRpids),
        upper: State.upperMid,
      };
    }

    function updateCountUI() {
      const txt = State.count ? '评论 ' + fmtNum(State.count) : '评论';
      const el1 = document.getElementById('bwe-tl-count');
      if (el1) el1.textContent = txt;
    }

    function renderMoreBtn() {
      const old = document.getElementById('bwe-tl-more');
      if (old) old.remove();
      if (State.isEnd) {
        if (!listEl.querySelector('.tl-end')) {
          listEl.appendChild(el('div', 'tl-state tl-end', '— 没有更多评论了 —'));
        }
        return;
      }
      const b = el('button', 'tl-more', '加载更多评论');
      b.id = 'bwe-tl-more';
      b.onclick = () => loadMore(b);
      listEl.appendChild(b);
    }

    async function loadMore(btn) {
      if (moreBusy || !btn || btn.disabled || State.isEnd) return;
      moreBusy = true;
      btn.disabled = true;
      btn.textContent = '加载中…';
      const token = navToken;
      const oid = State.oid;
      const before = State.roots.length;
      try {
        await loadPage(false, false);
        if (token !== navToken || oid !== State.oid || !listEl || !listEl.isConnected) return;
        const added = State.roots.length - before;
        if (added <= 0) {
          emptyStreak++;
          if (emptyStreak >= 2) State.isEnd = true;
        } else {
          emptyStreak = 0;
        }
        State.roots.slice(before).forEach((r, i) => {
          listEl.insertBefore(renderThread(r), btn);
        });
        updateCountUI();
        schedulePaint();
      } catch (e) {
        if (token === navToken && oid === State.oid) toast('续页失败：' + e.message, 'error');
      } finally {
        if (token === navToken && oid === State.oid) {
          moreBusy = false;
          renderMoreBtn();
        }
      }
    }

    function onWindowScroll() {
      if (State.view !== 'tree' || !mounted || moreBusy || State.isEnd) return;
      if (isMediaPlayPageUrl() && getCfg('enableHideControls') && !PageToggles.isCommentsOpen()) return;
      const now = Date.now();
      if (now - lastAutoScroll < 700) return;
      const stay = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      if (stay > 600) return;
      const b = document.getElementById('bwe-tl-more');
      if (!b || b.disabled) return;
      lastAutoScroll = now;
      loadMore(b);
    }
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    window.addEventListener('resize', () => {
      if (!document.documentElement.classList.contains('bwe-fullscreen')) schedulePaint();
    }, { passive: true });

    async function renderAll(force, expectedToken) {
      if (!listEl) return;
      const token = expectedToken != null ? expectedToken : navToken;
      const oid = State.oid;
      emptyStreak = 0;
      listEl.innerHTML = '<div class="tl-state">正在加载评论…</div>';
      try {
        await loadPage(true, force);
      } catch (e) {
        if (token !== navToken || oid !== State.oid || !listEl || !listEl.isConnected) return;
        listEl.innerHTML = `<div class="tl-state">加载失败：${esc(e.message)}　<span class="tl-linkbtn" id="bwe-tl-retry">重试</span></div>`;
        const retry = document.getElementById('bwe-tl-retry');
        if (retry) retry.onclick = () => renderAll(true);
        return;
      }
      if (token !== navToken || oid !== State.oid || !listEl || !listEl.isConnected) return;
      listEl.innerHTML = '';
      if (!State.roots.length) {
        listEl.innerHTML = '<div class="tl-state">暂无评论</div>';
      } else {
        State.roots.forEach((r) => listEl.appendChild(renderThread(r)));
      }
      updateCountUI();
      renderMoreBtn();
      schedulePaint();
    }

    function switchSort(sortVal) {
      const same = State.sort === sortVal;
      State.sort = sortVal;
      if (headHost) {
        headHost.querySelectorAll('.tl-tab').forEach((t) => t.classList.toggle('on', Number(t.dataset.sort) === sortVal));
      }
      renderAll(same);
      if (same) toast('已刷新' + (sortVal === SORT_HOT ? '最热' : '最新') + '评论');
    }

    function findCommentHost() {
      const native = document.querySelector('bili-comments');
      if (native && native.parentElement) return { host: native.parentElement, native };
      const host = document.querySelector('#commentapp') ||
        document.querySelector('#comment-body') ||
        document.querySelector('#comment-module') ||
        document.querySelector('#comment_module') ||
        document.querySelector('.comment-container') ||
        document.querySelector('#comment');
      return { host, native: host ? host.querySelector('bili-comments') : null };
    }

    function ensureAnchorsOrder() {
      if (!hostEl || !headHost || !rootEl) return;
      if (!nativeEl || !nativeEl.isConnected) {
        nativeEl = hostEl.querySelector('bili-comments') || document.querySelector('bili-comments');
      }
      if (nativeEl && nativeEl.parentNode === hostEl) {
        if (headHost.nextSibling !== nativeEl) {
          hostEl.insertBefore(headHost, nativeEl);
        }
        if (rootEl.previousSibling !== nativeEl) {
          hostEl.insertBefore(rootEl, nativeEl.nextSibling);
        }
      }
    }

    function mountDom() {
      const found = findCommentHost();
      if (!found.host && !found.native) return false;

      hostEl = found.host || found.native.parentElement;
      nativeEl = found.native;
      const dark = isDarkTheme();

      const oldRoot = document.getElementById('bwe-tl-root');
      if (oldRoot) oldRoot.remove();
      const oldHead = document.getElementById('bwe-tl-headroot');
      if (oldHead) oldHead.remove();

      headHost = el('div');
      headHost.id = 'bwe-tl-headroot';
      if (dark) headHost.classList.add('tl-dark');
      headHost.innerHTML = `
        <div class="tl-head">
          <div class="tl-title" id="bwe-tl-count">评论</div>
          <div class="tl-tabs">
            <span class="tl-tab${State.sort === SORT_HOT ? ' on' : ''}" data-sort="${SORT_HOT}">最热</span>
            <span class="tl-tab${State.sort === SORT_TIME ? ' on' : ''}" data-sort="${SORT_TIME}">最新</span>
          </div>
          <div class="tl-head-right">
            <span class="tl-linkbtn" id="bwe-tl-to-native">切到原生评论</span>
          </div>
        </div>
      `;
      headHost.querySelectorAll('.tl-tab').forEach((t) => {
        t.onclick = () => switchSort(Number(t.dataset.sort));
      });
      headHost.querySelector('#bwe-tl-to-native').onclick = () => setView('native');

      rootEl = el('div');
      rootEl.id = 'bwe-tl-root';
      if (dark) rootEl.classList.add('tl-dark');
      listEl = el('div');
      rootEl.appendChild(listEl);

      if (nativeEl && nativeEl.parentNode === hostEl) {
        hostEl.insertBefore(headHost, nativeEl);
        hostEl.insertBefore(rootEl, nativeEl.nextSibling);
      } else {
        hostEl.appendChild(headHost);
        hostEl.appendChild(rootEl);
      }

      if (ro) { try { ro.disconnect(); } catch (_) {} }
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(schedulePaint);
        ro.observe(listEl);
      }

      applyView();
      return true;
    }

    async function boot() {
      if (!isAppHydrated()) return false;
      if (mounted && rootEl && rootEl.isConnected) {
        if (checkDomOidDrift()) return false;
        ensureAnchorsOrder();
        applyNativeShadowStyle(State.view === 'tree');
        return true;
      }
      if (booting) return false;
      if (isMediaPlayPageUrl() && getCfg('enableHideControls') && !PageToggles.isCommentsOpen()) {
        return false;
      }
      const token = navToken;
      booting = true;
      try {
        if (!State.oid) {
          const resolved = await resolveOid();
          if (token !== navToken) return false;
          State.oid = resolved;
        }
        if (!State.oid) return false;
        if (!mountDom()) return false;
        mounted = true;
        if (State.view === 'tree') {
          await renderAll(false, token);
          if (token !== navToken) return false;
        }
        setTimeout(() => {
          if (token !== navToken) return;
          ensureAnchorsOrder();
          applyNativeShadowStyle(State.view === 'tree');
        }, 800);
        setTimeout(() => {
          if (token !== navToken) return;
          ensureAnchorsOrder();
          applyNativeShadowStyle(State.view === 'tree');
        }, 2200);
        return true;
      } catch (e) {
        if (token === navToken) log('CommentTree boot error:', e);
        return false;
      } finally {
        if (token === navToken) booting = false;
      }
    }

    function startPolling() {
      stopPolling();
      let tries = 0;
      pollTimer = setInterval(async () => {
        if (mounted && rootEl && rootEl.isConnected) {
          ensureAnchorsOrder();
          if (nativeEl) applyNativeShadowStyle(State.view === 'tree');
          if (tries > 15) stopPolling();
          tries++;
          return;
        }
        tries++;
        const ok = await boot();
        if (ok && nativeEl && nativeEl.shadowRoot && nativeEl.shadowRoot.querySelector('bili-comments-header-renderer')) {
          stopPolling();
        }
        if (tries > 120) stopPolling();
      }, 600);
    }

    function stopPolling() {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }

    function reset() {
      navToken++;
      if (State.oid) prevOid = State.oid;
      stopPolling();
      applyNativeShadowStyle(false);
      if (ro) { try { ro.disconnect(); } catch (_) {} ro = null; }
      if (rootEl) { try { rootEl.remove(); } catch (_) {} }
      if (headHost) { try { headHost.remove(); } catch (_) {} }
      rootEl = listEl = headHost = nativeEl = hostEl = null;
      mounted = false;
      booting = false;
      moreBusy = false;
      oidFromDom = false;
      State.oid = null;
      State.type = 1;
      State.upperMid = 0;
      State.useWbi = true;
      State.roots = [];
      State.next = 0;
      State.nextOffset = '';
      State.isEnd = false;
      State.count = 0;
      State.topRpids.clear();
      State.collapsed.clear();
      State.likeBusy.clear();
      SortCache = {};
    }

    function refreshIfMounted() {
      if (mounted && State.view === 'tree') renderAll(true);
    }

    function prependLocalReply(reply) {
      if (!mounted || State.view !== 'tree' || !listEl || !reply) return;
      if (String(reply.oid) !== String(State.oid)) return;
      const id = String(reply.rpid || reply.rpid_str || '');
      if (!id || State.roots.some((x) => String(x.rpid || x.rpid_str) === id)) return;
      State.roots.unshift(reply);
      State.count = (State.count || 0) + 1;
      const emptyState = listEl.querySelector('.tl-state:not(.tl-end)');
      if (emptyState) emptyState.remove();
      listEl.insertBefore(renderThread(reply), listEl.firstChild);
      updateCountUI();
      schedulePaint();
    }

    return {
      State,
      SORT_HOT,
      SORT_TIME,
      boot,
      startPolling,
      stopPolling,
      reset,
      setView,
      switchSort,
      schedulePaint,
      syncNativeVisibility,
      refreshIfMounted,
      prependLocalReply,
    };
  })();

  /* ==========================================================================
   * 7. 原位显示/隐藏开关控制器（零 DOM 搬移，不影响任何原站按钮点击）
   * ========================================================================== */
  const PageToggles = (function () {
    let commentsOpen = true;
    let recommendOpen = true;
    let mountTimer = null;
    let navStartTimer = 0;

    function initStates() {
      if (getCfg('rememberToggles')) {
        commentsOpen = !!getCfg('lastCommentsOpen');
        recommendOpen = !!getCfg('lastRecommendOpen');
      } else {
        commentsOpen = true;
        recommendOpen = true;
      }
      applyHtmlClasses();
    }

    function applyHtmlClasses() {
      const root = document.documentElement;
      const active = isMediaPlayPageUrl() && getCfg('enableHideControls');
      root.classList.toggle('bwe-page-active', active);
      root.classList.toggle('bwe-comments-open', active && commentsOpen);
      root.classList.toggle('bwe-recommend-open', active && recommendOpen);
    }

    /* 7.1 在评论容器顶部挂载一次原位展开/折叠条（等待 Vue/Next 水合完成后再插节点） */
    function ensureCommentBar() {
      if (!isMediaPlayPageUrl() || !getCfg('enableHideControls')) return false;
      if (!isAppHydrated()) return false;
      let bar = document.getElementById('bwe-comment-bar');
      if (bar && bar.isConnected) { syncUI(); return true; }
      const commentHost = document.getElementById('commentapp') ||
        document.getElementById('comment-body') ||
        document.getElementById('comment-module') ||
        document.getElementById('comment_module');
      if (!commentHost) return false;

      bar = el('div');
      bar.id = 'bwe-comment-bar';
      bar.innerHTML = `
        <div class="bwe-bar-left">
          <span id="bwe-cbar-title">💬 评论区已展开</span>
          <span class="bwe-bar-sub">快捷键 Alt+C</span>
        </div>
        <div class="bwe-bar-actions">
          <button class="bwe-pill-btn" id="bwe-cbar-toggle" type="button">收起评论区</button>
          <button class="bwe-pill-btn" id="bwe-cbar-view" type="button">🌲 当前：评论树</button>
          <button class="bwe-pill-btn" id="bwe-cbar-set" type="button">⚙ 设置</button>
        </div>
      `;
      bar.querySelector('#bwe-cbar-toggle').onclick = () => setCommentsOpen(!commentsOpen);
      bar.querySelector('#bwe-cbar-view').onclick = () => {
        CommentTree.setView(CommentTree.State.view === 'tree' ? 'native' : 'tree');
      };
      bar.querySelector('#bwe-cbar-set').onclick = () => SettingsUI.open();
      commentHost.insertBefore(bar, commentHost.firstChild);
      syncUI();
      return true;
    }

    /* 7.2 在集数/选集下方（无集数时位于相关推荐上方）吸附挂载推荐开关条 */
    function findRecBarPlacement() {
      const epSelectors = [
        '.right-container-inner .video-pod',
        '.right-container .video-pod',
        '.right-container #multi_page',
        '.right-container .video-sections-v1',
        '.right-container .base-video-sections-v1',
        '.right-container .action-list-container',
        '.plp-r [class*="PaginatedEpList_root"]',
        '.plp-r [class*="epList_root"]',
        '.plp-r [class*="EpList_root"]',
        '.plp-r [class*="eplist_ep_list_wrapper"]',
        '.plp-r [class*="SeasonList_"]',
        '.cheese-ep-list',
      ];
      for (const sel of epSelectors) {
        const node = document.querySelector(sel);
        if (node && node.parentNode && (node.offsetHeight > 0 || node.childElementCount > 0)) {
          return { anchor: node, pos: 'afterend', rank: 3 };
        }
      }

      const rcmdAnchor = document.querySelector('.right-container-inner .recommend-list-v1') ||
        document.querySelector('.rcmd-tab .recommend-list-v1') ||
        document.querySelector('.recommend-list-v1') ||
        document.querySelector('.plp-r [class*="recommend_wrap"]') ||
        document.querySelector('.plp-r [class*="RecommendSkeleton_blockWrap"]');
      if (rcmdAnchor && rcmdAnchor.parentNode) {
        return { anchor: rcmdAnchor, pos: 'beforebegin', rank: 2 };
      }

      const danmukuBox = document.getElementById('danmukuBox') ||
        document.querySelector('.danmaku-box, [class*="DanmukuBox_wrap"]');
      if (danmukuBox && danmukuBox.parentNode) {
        return { anchor: danmukuBox, pos: 'afterend', rank: 1 };
      }

      const rightInner = document.querySelector('.video-container-v1 .right-container-inner') ||
        document.querySelector('.plp-r') ||
        document.querySelector('.video-container-v1 .right-container') ||
        document.querySelector('.plp-r-wrap');
      if (rightInner) {
        return { anchor: rightInner, pos: 'append', rank: 0 };
      }
      return null;
    }

    function isBarAtPlacement(bar, place) {
      if (!bar || !bar.isConnected || !place) return false;
      if (place.pos === 'afterend') return bar.previousElementSibling === place.anchor;
      if (place.pos === 'beforebegin') return bar.nextElementSibling === place.anchor;
      return bar.parentNode === place.anchor;
    }

    function ensureRecBar() {
      if (!isMediaPlayPageUrl() || !getCfg('enableHideControls')) return false;
      if (!isAppHydrated()) return false;
      const place = findRecBarPlacement();
      if (!place) return false;

      let bar = document.getElementById('bwe-rec-bar');
      if (bar && isBarAtPlacement(bar, place)) {
        syncUI();
        return place.rank >= 2;
      }

      if (!bar) {
        bar = el('div');
        bar.id = 'bwe-rec-bar';
        bar.innerHTML = `
          <span id="bwe-rbar-title">📺 相关推荐已展开 (Alt+R)</span>
          <button class="bwe-pill-btn" id="bwe-rbar-toggle" type="button">收起推荐</button>
        `;
        bar.querySelector('#bwe-rbar-toggle').addEventListener('click', (e) => {
          e.stopPropagation();
          setRecommendOpen(!recommendOpen);
        });
      }

      if (place.pos === 'afterend') {
        place.anchor.insertAdjacentElement('afterend', bar);
      } else if (place.pos === 'beforebegin') {
        place.anchor.insertAdjacentElement('beforebegin', bar);
      } else {
        place.anchor.appendChild(bar);
      }
      syncUI();
      return place.rank >= 2;
    }

    /* 7.3 右下角可拖动悬浮胶囊（挂在 document.body，随时一键开关评论/推荐/视图） */
    function ensureFab() {
      const existing = document.getElementById('bwe-fab');
      if (!getCfg('showFab')) {
        if (existing) existing.remove();
        return;
      }
      if (existing && existing.isConnected) { syncUI(); return; }
      if (!isMediaPlayPageUrl()) return;

      const fab = el('div');
      fab.id = 'bwe-fab';
      const mediaBtns = isMediaPlayPageUrl() && getCfg('enableHideControls')
        ? `<button class="bwe-fab-btn" id="bwe-fab-c" type="button" title="开关评论区 (Alt+C)">💬 评论</button>
           <button class="bwe-fab-btn" id="bwe-fab-r" type="button" title="开关相关推荐 (Alt+R)">📺 推荐</button>`
        : '';
      fab.innerHTML = `
        <span class="bwe-fab-drag" title="按住拖动位置，双击恢复默认">⋮⋮</span>
        ${mediaBtns}
        <button class="bwe-fab-btn" id="bwe-fab-v" type="button" title="切换评论树时间轴与原生视图">🌲 树状</button>
        <button class="bwe-fab-btn" id="bwe-fab-s" type="button" title="设置">⚙</button>
      `;

      const cBtn = fab.querySelector('#bwe-fab-c');
      if (cBtn) cBtn.onclick = () => setCommentsOpen(!commentsOpen);
      const rBtn = fab.querySelector('#bwe-fab-r');
      if (rBtn) rBtn.onclick = () => setRecommendOpen(!recommendOpen);
      fab.querySelector('#bwe-fab-v').onclick = () => {
        CommentTree.setView(CommentTree.State.view === 'tree' ? 'native' : 'tree');
      };
      fab.querySelector('#bwe-fab-s').onclick = () => SettingsUI.open();

      // 恢复记忆位置
      try {
        const saved = GM_getValue('bwe_fab_pos', null);
        if (saved && isFinite(saved.left) && isFinite(saved.top)) {
          fab.style.left = Math.max(8, Math.min(saved.left, window.innerWidth - 160)) + 'px';
          fab.style.top = Math.max(8, Math.min(saved.top, window.innerHeight - 44)) + 'px';
          fab.style.right = 'auto';
          fab.style.bottom = 'auto';
        }
      } catch (_) {}

      // 仅拖动手柄可拖动，绝不吞掉按钮 click 事件
      const handle = fab.querySelector('.bwe-fab-drag');
      let drag = null;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const rect = fab.getBoundingClientRect();
        drag = { id: e.pointerId, ox: e.clientX - rect.left, oy: e.clientY - rect.top, w: rect.width, h: rect.height };
        fab.classList.add('dragging');
        try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      });
      handle.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const left = Math.max(8, Math.min(e.clientX - drag.ox, window.innerWidth - drag.w - 8));
        const top = Math.max(8, Math.min(e.clientY - drag.oy, window.innerHeight - drag.h - 8));
        fab.style.left = Math.round(left) + 'px';
        fab.style.top = Math.round(top) + 'px';
        fab.style.right = 'auto';
        fab.style.bottom = 'auto';
      });
      const endDrag = (e) => {
        if (!drag || (e && e.pointerId !== drag.id)) return;
        drag = null;
        fab.classList.remove('dragging');
        const rect = fab.getBoundingClientRect();
        try { GM_setValue('bwe_fab_pos', { left: Math.round(rect.left), top: Math.round(rect.top) }); } catch (_) {}
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
      handle.addEventListener('dblclick', () => {
        fab.style.left = ''; fab.style.top = ''; fab.style.right = ''; fab.style.bottom = '';
        try { GM_deleteValue('bwe_fab_pos'); } catch (_) {}
        toast('悬浮条已复位至右下角');
      });

      document.body.appendChild(fab);
      syncUI();
    }

    function syncUI() {
      const dark = isDarkTheme();
      const isTree = CommentTree.State.view === 'tree';

      const cbar = document.getElementById('bwe-comment-bar');
      if (cbar) {
        cbar.classList.toggle('bwe-dark', dark);
        cbar.querySelector('#bwe-cbar-title').textContent = commentsOpen ? '💬 评论区已展开' : '💬 评论区已隐藏';
        const tBtn = cbar.querySelector('#bwe-cbar-toggle');
        tBtn.textContent = commentsOpen ? '收起评论区' : '展开评论区';
        tBtn.classList.toggle('primary', !commentsOpen);
        cbar.querySelector('#bwe-cbar-view').textContent = isTree ? '🌲 当前：评论树' : '📄 当前：原生评论';
      }

      const rbar = document.getElementById('bwe-rec-bar');
      if (rbar) {
        rbar.classList.toggle('bwe-dark', dark);
        rbar.querySelector('#bwe-rbar-title').textContent = recommendOpen ? '📺 相关推荐已展开 (Alt+R)' : '📺 相关推荐已隐藏 (Alt+R)';
        const rtBtn = rbar.querySelector('#bwe-rbar-toggle');
        rtBtn.textContent = recommendOpen ? '收起推荐' : '展开推荐';
        rtBtn.classList.toggle('primary', !recommendOpen);
      }

      const fab = document.getElementById('bwe-fab');
      if (fab) {
        fab.classList.toggle('bwe-dark', dark);
        const fc = fab.querySelector('#bwe-fab-c');
        if (fc) {
          fc.textContent = commentsOpen ? '💬 评论:开' : '💬 评论:关';
          fc.classList.toggle('on-blue', commentsOpen);
        }
        const fr = fab.querySelector('#bwe-fab-r');
        if (fr) {
          fr.textContent = recommendOpen ? '📺 推荐:开' : '📺 推荐:关';
          fr.classList.toggle('on-pink', recommendOpen);
        }
        const fv = fab.querySelector('#bwe-fab-v');
        if (fv) fv.textContent = isTree ? '🌲 树状' : '📄 原生';
      }
    }

    function setCommentsOpen(open) {
      commentsOpen = !!open;
      if (getCfg('rememberToggles')) setCfg('lastCommentsOpen', commentsOpen);
      applyHtmlClasses();
      syncUI();
      if (commentsOpen) {
        CommentTree.boot().then((ok) => {
          if (!ok) CommentTree.startPolling();
        });
        setTimeout(() => CommentTree.schedulePaint(), 200);
      } else {
        CommentTree.stopPolling();
      }
    }

    function setRecommendOpen(open) {
      recommendOpen = !!open;
      if (getCfg('rememberToggles')) setCfg('lastRecommendOpen', recommendOpen);
      applyHtmlClasses();
      syncUI();
    }

    let guardTimer = null;
    let fsObs = null;

    function isPlayerFullscreen() {
      if (document.fullscreenElement || document.webkitFullscreenElement) return true;
      if (document.body && document.body.classList.contains('webscreen-fix')) return true;
      const bp = document.getElementById('bilibili-player');
      if (bp && (bp.classList.contains('mode-webfullscreen') || bp.classList.contains('mode-fullscreen'))) return true;
      const p = document.querySelector('.bpx-player-container');
      if (p) {
        const sc = p.getAttribute('data-screen');
        if (sc === 'web' || sc === 'full') return true;
      }
      return false;
    }

    function syncFullscreenState() {
      const fs = isPlayerFullscreen();
      const root = document.documentElement;
      if (root.classList.contains('bwe-fullscreen') === fs) return;
      root.classList.toggle('bwe-fullscreen', fs);
      if (fs) {
        const fab = document.getElementById('bwe-fab');
        if (fab && document.activeElement && fab.contains(document.activeElement)) {
          try { document.activeElement.blur(); } catch (_) {}
        }
      }
    }

    function watchFullscreen() {
      if (fsObs) return;
      syncFullscreenState();
      document.addEventListener('fullscreenchange', syncFullscreenState);
      document.addEventListener('webkitfullscreenchange', syncFullscreenState);
      try {
        fsObs = new MutationObserver(syncFullscreenState);
        if (document.body) fsObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        const bindPlayer = () => {
          const bp = document.getElementById('bilibili-player');
          if (bp && !bp.__bweFsWatched) {
            bp.__bweFsWatched = true;
            fsObs.observe(bp, { attributes: true, attributeFilter: ['class'] });
          }
          const p = document.querySelector('.bpx-player-container');
          if (p && !p.__bweFsWatched) {
            p.__bweFsWatched = true;
            fsObs.observe(p, { attributes: true, attributeFilter: ['data-screen'] });
          }
          syncFullscreenState();
        };
        bindPlayer();
        setTimeout(bindPlayer, 1500);
        setTimeout(bindPlayer, 4000);
      } catch (_) {}
    }

    function scheduleMountBars() {
      watchFullscreen();
      if (mountTimer) clearInterval(mountTimer);
      let tries = 0;
      const tick = () => {
        ensureFab();
        syncFullscreenState();
        if (!isAppHydrated()) {
          if (++tries > 60) { clearInterval(mountTimer); mountTimer = null; }
          return;
        }
        const ok1 = !isMediaPlayPageUrl() || !getCfg('enableHideControls') || ensureCommentBar();
        const ok2 = !isMediaPlayPageUrl() || !getCfg('enableHideControls') || ensureRecBar();
        tries++;
        if ((ok1 && ok2) || tries > 60) {
          clearInterval(mountTimer);
          mountTimer = null;
        }
      };
      tick();
      mountTimer = setInterval(tick, 350);

      // 轻量守护：仅在非全屏且按钮被页面重绘移除时补挂，已挂载时零 DOM 写操作
      if (!guardTimer) {
        guardTimer = setInterval(() => {
          syncFullscreenState();
          if (isPlayerFullscreen()) return;
          if (!isMediaPlayPageUrl() || !getCfg('enableHideControls') || !isAppHydrated()) return;
          const cb = document.getElementById('bwe-comment-bar');
          if (!cb || !cb.isConnected) ensureCommentBar();
          const rb = document.getElementById('bwe-rec-bar');
          const place = findRecBarPlacement();
          if (!rb || !rb.isConnected || (place && !isBarAtPlacement(rb, place))) ensureRecBar();
          if (CommentTree.State.view === 'tree') CommentTree.syncNativeVisibility();
          DescEnhancer.scan();
        }, 1800);
      }
    }

    function start() {
      initStates();
      scheduleMountBars();
      if (isMediaPlayPageUrl()) {
        if (!getCfg('enableHideControls') || commentsOpen) {
          CommentTree.startPolling();
        }
      }
    }

    function onNavChanged() {
      clearTimeout(navStartTimer);
      navStartTimer = 0;
      if (!getCfg('rememberToggles')) {
        commentsOpen = true;
        recommendOpen = true;
        applyHtmlClasses();
      }
      scheduleMountBars();
      if (isMediaPlayPageUrl()) {
        if (!getCfg('enableHideControls') || commentsOpen) {
          navStartTimer = setTimeout(() => {
            navStartTimer = 0;
            CommentTree.startPolling();
          }, 300);
        }
      }
    }

    // 快捷键 Alt+C 开关评论区，Alt+R 开关视频推荐
    document.addEventListener('keydown', (e) => {
      if (!isMediaPlayPageUrl() || !getCfg('enableHideControls')) return;
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable)) return;
      if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCommentsOpen(!commentsOpen);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setRecommendOpen(!recommendOpen);
      }
    });

    return {
      start,
      onNavChanged,
      setCommentsOpen,
      setRecommendOpen,
      ensureFab,
      syncUI,
      isCommentsOpen: () => commentsOpen,
      isRecommendOpen: () => recommendOpen,
    };
  })();

  /* ==========================================================================
   * 7.5 简介链接增强 & sm 号 acg.tv 跳转 Niconico 修复
   * ========================================================================== */
  const DescEnhancer = (function () {
    let descObs = null;
    let scanTimer = 0;

    function fixAnchorHref(a) {
      if (!a || !a.getAttribute) return false;
      const rawHref = a.getAttribute('href') || a.href || '';
      if (!/acg\.tv\//i.test(rawHref)) return false;
      const fixed = fixAcgTvUrl(rawHref);
      if (fixed && fixed !== rawHref) {
        a.setAttribute('href', fixed);
        if (/nicovideo\.jp\/watch\//i.test(fixed)) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
          if (!a.title) a.title = '在 Niconico 观看';
        }
        return true;
      }
      return false;
    }

    function fixAllAcgTvLinks(root) {
      try {
        const list = (root || document).querySelectorAll('a[href*="acg.tv/"], a[href*="ACG.TV/"]');
        list.forEach(fixAnchorHref);
      } catch (_) {}
    }

    // 捕获阶段兜底拦截：即使 Vue 重新渲染了旧的 acg.tv 链接，点击/中键点击也直接跳转至 Niconico
    function installClickFix() {
      const handler = (e) => {
        const path = (typeof e.composedPath === 'function' ? e.composedPath() : null) || [];
        let a = null;
        for (let i = 0; i < path.length; i++) {
          const n = path[i];
          if (n && n.tagName && n.tagName.toLowerCase() === 'a') { a = n; break; }
        }
        if (!a && e.target && e.target.closest) a = e.target.closest('a');
        if (a) fixAnchorHref(a);
      };
      document.addEventListener('click', handler, true);
      document.addEventListener('auxclick', handler, true);
    }

    function makeDescAnchor(href, label, tip, dataAttr, isVideo) {
      const a = document.createElement('a');
      a.className = 'bwe-desc-link' + (isVideo ? ' tl-vlink' : '');
      a.dataset.bweAl = '1';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (tip) a.title = tip;
      if (dataAttr) a.setAttribute(dataAttr.name, dataAttr.val);
      if (isVideo) {
        a.innerHTML = VIDEO_LINK_ICON + '<span class="tl-vtitle">' + esc(label) + '</span>';
      } else {
        a.textContent = label;
      }
      return a;
    }

    // 解析简介中的纯文本链接/BV/b23.tv/sm，保留 Vue 原始 TextNode 不拆离，避免 SPA 切换错位
    const DESC_TOKEN_RE = /(https?:\/\/[^\s<>"'\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]+)|((?:^|[^\w/])(?:b23\.tv\/[0-9A-Za-z]{4,20}|BV[0-9A-Za-z]{10}|(?:sm|nm)\d{1,12})(?=$|[^\w/]))/gi;

    function linkifyTextNode(tn) {
      if (!tn || !tn.parentNode) return;
      const parent = tn.parentNode;
      if (parent.closest && parent.closest('a, script, style, textarea, input, [data-bwe-al="1"]')) return;

      const text = tn.nodeValue || '';
      if (tn.__bweLinked && tn.__bweHead === text) return;

      // 若 Vue 更新了该 TextNode（例如 SPA 切换视频），先清理旧的兄弟自动链接节点
      if (tn.__bweLinked) {
        let sib = tn.nextSibling;
        while (sib && sib.nodeType === 1 && sib.dataset && sib.dataset.bweAl === '1') {
          const next = sib.nextSibling;
          sib.remove();
          sib = next;
        }
        tn.__bweLinked = false;
        tn.__bweHead = '';
      }

      if (!/(?:https?:\/\/|b23\.tv\/|BV[0-9A-Za-z]{10}|(?:sm|nm)\d)/i.test(text)) return;

      DESC_TOKEN_RE.lastIndex = 0;
      const parts = [];
      let lastIdx = 0;
      let m;
      while ((m = DESC_TOKEN_RE.exec(text)) !== null) {
        let start = m.index;
        let full = m[0];
        let lead = '';
        if (!m[1] && full.length > 0 && !/^(?:b23\.tv\/|BV|(?:sm|nm)\d)/i.test(full)) {
          lead = full[0];
          full = full.slice(1);
          start += 1;
        }
        if (start > lastIdx) parts.push({ type: 'text', val: text.slice(lastIdx, start) });

        let trail = '';
        let token = full;
        if (m[1]) {
          const t = trimUrlTrailing(full);
          token = t.url;
          trail = t.trail;
        }

        if (token) {
          if (!m[1] && /^bv/i.test(token) && !/^BV[0-9A-Za-z]{10}$/.test(token)) {
            parts.push({ type: 'text', val: token });
          } else {
            parts.push({ type: 'link', val: token });
          }
        }
        if (trail) {
          parts.push({ type: 'text', val: trail });
        }
        lastIdx = m.index + m[0].length;
      }
      if (!parts.some((p) => p.type === 'link')) return;
      if (lastIdx < text.length) parts.push({ type: 'text', val: text.slice(lastIdx) });

      let headText = '';
      let startIdx = 0;
      if (parts[0] && parts[0].type === 'text') {
        headText = parts[0].val;
        startIdx = 1;
      }
      tn.nodeValue = headText;
      tn.__bweLinked = true;
      tn.__bweHead = headText;

      const frag = document.createDocumentFragment();
      for (let i = startIdx; i < parts.length; i++) {
        const p = parts[i];
        if (p.type === 'text') {
          const sp = document.createElement('span');
          sp.dataset.bweAl = '1';
          sp.textContent = p.val;
          frag.appendChild(sp);
        } else {
          const v = p.val;
          if (/^https?:\/\//i.test(v)) {
            const fixed = fixAcgTvUrl(v);
            const mBv = fixed.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]{10})/i);
            const mAv = fixed.match(/bilibili\.com\/video\/av(\d+)/i);
            if (mBv) {
              frag.appendChild(makeDescAnchor(fixed, mBv[1], v, { name: 'data-bwe-bv', val: mBv[1] }, true));
            } else if (mAv) {
              frag.appendChild(makeDescAnchor(fixed, 'av' + mAv[1], v, { name: 'data-bwe-av', val: mAv[1] }, true));
            } else if (/^https?:\/\/b23\.tv\/[0-9A-Za-z]+/i.test(fixed)) {
              frag.appendChild(makeDescAnchor(fixed, fixed, v, { name: 'data-bwe-b23', val: fixed }, true));
            } else {
              frag.appendChild(makeDescAnchor(fixed, fixed, fixed, null, false));
            }
          } else if (/^b23\.tv\//i.test(v)) {
            const full = 'https://' + v;
            frag.appendChild(makeDescAnchor(full, v, full, { name: 'data-bwe-b23', val: full }, true));
          } else if (/^BV[0-9A-Za-z]{10}$/.test(v)) {
            frag.appendChild(makeDescAnchor('https://www.bilibili.com/video/' + v, v, v, { name: 'data-bwe-bv', val: v }, true));
          } else if (/^(?:sm|nm)\d+$/i.test(v)) {
            const id = v.toLowerCase();
            frag.appendChild(makeDescAnchor('https://www.nicovideo.jp/watch/' + id, v, '在 Niconico 观看 ' + id, null, false));
          } else {
            const sp = document.createElement('span');
            sp.dataset.bweAl = '1';
            sp.textContent = v;
            frag.appendChild(sp);
          }
        }
      }
      parent.insertBefore(frag, tn.nextSibling);
    }

    function enhanceDescContainers() {
      if (!isAppHydrated()) return;
      const containers = document.querySelectorAll(
        '#v_desc .desc-info-text, .video-desc-container .desc-info-text, .video-desc-container .basic-desc-info, [class*="mediainfo_mediaDesc"]'
      );
      containers.forEach((box) => {
        fixAllAcgTvLinks(box);
        // 给简介里已有的 b23.tv / BV 纯号链接补全视频标题（原站已是标题的不改）
        box.querySelectorAll('a[href]').forEach((a) => {
          if (a.dataset.bweAl === '1' || a.dataset.bweHydrated === '1') return;
          const txt = (a.textContent || '').trim();
          const href = a.href || '';
          if (/^BV[0-9A-Za-z]{10}$/.test(txt)) {
            a.dataset.bweBv = txt;
          } else if (/^https?:\/\/b23\.tv\/[0-9A-Za-z]+/i.test(href) && /b23\.tv\//i.test(txt)) {
            a.dataset.bweB23 = href;
          }
        });

        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        const textNodes = [];
        let n;
        while ((n = walker.nextNode())) textNodes.push(n);
        textNodes.forEach(linkifyTextNode);
        VideoLinkResolver.hydrateLinks(box);

        if (!box.__bweDescObserved && typeof MutationObserver !== 'undefined') {
          box.__bweDescObserved = true;
          try {
            const obs = new MutationObserver(() => scheduleScan());
            obs.observe(box, { childList: true, subtree: true, characterData: true });
          } catch (_) {}
        }
      });
    }

    function scan() {
      fixAllAcgTvLinks(document);
      enhanceDescContainers();
    }

    function scheduleScan() {
      if (scanTimer) return;
      scanTimer = setTimeout(() => {
        scanTimer = 0;
        scan();
      }, 220);
    }

    function start() {
      installClickFix();
      scan();
      setTimeout(scan, 1000);
      setTimeout(scan, 2600);
      if (!descObs && typeof MutationObserver !== 'undefined' && document.body) {
        try {
          descObs = new MutationObserver((muts) => {
            for (const m of muts) {
              if (m.addedNodes && m.addedNodes.length) {
                scheduleScan();
                break;
              }
            }
          });
          descObs.observe(document.body, { childList: true, subtree: false });
        } catch (_) {}
      }
    }

    function onNavChanged() {
      setTimeout(scan, 450);
      setTimeout(scan, 1500);
    }

    return { start, scan, onNavChanged };
  })();

  /* ==========================================================================
   * 8. 用户主页 IP 属地模块 (space.bilibili.com, 参考 BiliRevealForSpace)
   * ========================================================================== */
  const SpaceIP = (function () {
    const SPACE_CLIENT = { key: '1d8b6e7d45233436', secret: '560c52ccd288fed045859ed18bffd973' };
    const LOGIN_CLIENT = { key: '783bbb7264451d82', secret: '2653583c8873dea268ab9386918b1d65' };
    const SPACE_BUILD = '6720300';
    const QR_BUILD = '9210300';
    const CRED_KEY = 'bwe_space_credential';
    const DEV_KEY = 'bwe_space_device_id';

    const ipCache = new Map();
    let currentReqId = 0;
    let badgeEl = null;

    function getDeviceId() {
      let dev = GM_getValue(DEV_KEY, '');
      if (typeof dev === 'string' && /^XX[0-9A-F]{35}$/.test(dev)) return dev;
      const hex = (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(16) + Math.random().toString(16).slice(2) + '0'.repeat(32)))
        .replace(/-/g, '').toUpperCase().slice(0, 32).padEnd(32, 'A');
      dev = `XX${hex[2]}${hex[12]}${hex[22]}${hex}`;
      GM_setValue(DEV_KEY, dev);
      return dev;
    }

    function loadCred() {
      const c = GM_getValue(CRED_KEY, null);
      if (c && typeof c.accessToken === 'string' && c.accessToken.trim()) return c;
      return null;
    }

    function saveCred(cred) { GM_setValue(CRED_KEY, cred); }
    function clearCred() { try { GM_deleteValue(CRED_KEY); } catch (_) { GM_setValue(CRED_KEY, null); } }

    function signAppParams(params, client) {
      const ts = String(Math.floor(Date.now() / 1000));
      const sp = new URLSearchParams(Object.assign({}, params, { appkey: client.key, ts }));
      sp.sort();
      const encoded = sp.toString();
      const sign = md5(encoded + client.secret);
      return `${encoded}&sign=${sign}`;
    }

    async function appRequest(method, url, signedQueryOrBody, build) {
      const dev = getDeviceId();
      const headers = {
        'user-agent': `Mozilla/5.0 BiliDroid/${build === QR_BUILD ? '9.21.0' : '6.72.0'} os/android model/XQ-CT72 mobi_app/android build/${build} channel/bilih5 innerVer/${build} osVer/12 network/2`,
        buvid: dev,
      };
      const opt = {
        method,
        url: method === 'GET' ? `${url}?${signedQueryOrBody}` : url,
        anonymous: true,
        headers: method === 'GET' ? headers : Object.assign(headers, {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        }),
      };
      if (method === 'POST') opt.data = signedQueryOrBody;
      const res = await gmRequest(opt);
      if (res.status === 412 || res.status === 429) throw new Error('请求受B站频控限制');
      if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
      return JSON.parse(res.responseText);
    }

    async function fetchSpaceLocation(vmid, accessToken) {
      const q = signAppParams({
        access_key: accessToken,
        build: SPACE_BUILD,
        mobi_app: 'android',
        vmid,
      }, SPACE_CLIENT);
      const j = await appRequest('GET', 'https://app.bilibili.com/x/v2/space', q, SPACE_BUILD);
      if (j.code === -101) {
        const err = new Error('授权已失效，请重新扫码');
        err.authExpired = true;
        throw err;
      }
      if (j.code !== 0) throw new Error(`接口错误(${j.code})`);
      const card = j.data && j.data.card;
      if (!card) return '';
      const groups = [card.space_tag, card.space_tag_bottom];
      for (const g of groups) {
        if (!Array.isArray(g)) continue;
        for (const item of g) {
          if (item && item.type === 'location' && typeof item.title === 'string' && item.title.trim()) {
            return item.title.trim();
          }
        }
      }
      return '';
    }

    function currentVmid() {
      const m = /^\/(\d+)(?:\/|$)/.exec(location.pathname);
      return m ? m[1] : '';
    }

    function findHeaderTarget() {
      const app = document.getElementById('app');
      if (!app) return null;
      return app.querySelector('.upinfo__main .upinfo-detail__top') ||
        app.querySelector('.h-inner .h-basic div');
    }

    function renderBadge(text, clickable, onClick) {
      const target = findHeaderTarget();
      if (!target) return false;
      if (!badgeEl || badgeEl.parentElement !== target) {
        if (badgeEl) badgeEl.remove();
        badgeEl = el('span', 'bwe-space-ip');
        target.appendChild(badgeEl);
      }
      if (badgeEl.textContent !== text) badgeEl.textContent = text;
      badgeEl.classList.toggle('clickable', !!clickable);
      badgeEl.onclick = onClick || null;
      return true;
    }

    function drawQRToCanvas(url) {
      const { size, data } = encodeQR(url);
      const border = 4;
      const total = size + border * 2;
      const scale = Math.max(3, Math.floor(240 / total));
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = total * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000000';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (data[r][c]) ctx.fillRect((c + border) * scale, (r + border) * scale, scale, scale);
        }
      }
      return canvas;
    }

    function openQrAuthDialog() {
      const old = document.getElementById('bwe-qr-dialog');
      if (old) old.remove();

      const dlg = document.createElement('dialog');
      dlg.id = 'bwe-qr-dialog';
      dlg.className = 'bwe-modal' + (isDarkTheme() ? ' bwe-dark' : '');
      dlg.innerHTML = `
        <div class="bwe-modal-hd">
          <span>主页 IP 属地 · B站 App 扫码授权</span>
          <button class="bwe-modal-x" type="button">×</button>
        </div>
        <div class="bwe-modal-bd">
          <div class="bwe-qr-wrap" id="bwe-qr-box">正在生成二维码…</div>
          <p class="bwe-qr-status" id="bwe-qr-status">正在获取二维码…</p>
          <p class="bwe-qr-note">由于 B 站网页端个人主页不返回他人 IP，需通过 App 扫码获取授权。凭证仅存本地油猴存储，不上传云端。</p>
          <button class="bwe-modal-btn" id="bwe-qr-retry" type="button" style="display:none">重新获取二维码</button>
        </div>
      `;
      document.body.appendChild(dlg);

      let stopped = false;
      let pollTimer = 0;
      const qrBox = dlg.querySelector('#bwe-qr-box');
      const stEl = dlg.querySelector('#bwe-qr-status');
      const retryBtn = dlg.querySelector('#bwe-qr-retry');

      const cleanup = () => {
        stopped = true;
        clearTimeout(pollTimer);
        if (dlg.open) dlg.close();
        dlg.remove();
      };
      dlg.querySelector('.bwe-modal-x').onclick = cleanup;
      dlg.addEventListener('cancel', cleanup);

      async function startQr() {
        clearTimeout(pollTimer);
        retryBtn.style.display = 'none';
        qrBox.textContent = '正在生成二维码…';
        stEl.textContent = '请稍候…';
        try {
          const dev = getDeviceId();
          const qrParams = {
            build: QR_BUILD,
            c_locale: 'zh-Hans_CN',
            channel: 'website',
            local_id: dev,
            mobi_app: 'android',
            platform: 'android',
            s_locale: 'zh-Hans_CN',
          };
          const body = signAppParams(qrParams, LOGIN_CLIENT);
          const j = await appRequest('POST', 'https://passport.bilibili.com/x/passport-tv-login/qrcode/auth_code', body, QR_BUILD);
          if (stopped) return;
          if (j.code !== 0 || !j.data || !j.data.url || !j.data.auth_code) {
            throw new Error(`获取二维码失败(${j.code})`);
          }
          const authCode = j.data.auth_code;
          qrBox.replaceChildren(drawQRToCanvas(j.data.url));
          stEl.textContent = '请使用哔哩哔哩 App 扫码并确认授权';

          const poll = async () => {
            if (stopped) return;
            try {
              const pb = signAppParams(Object.assign({}, qrParams, { auth_code: authCode }), LOGIN_CLIENT);
              const pj = await appRequest('POST', 'https://passport.bilibili.com/x/passport-tv-login/qrcode/poll', pb, QR_BUILD);
              if (stopped) return;
              if (pj.code === 0) {
                const tok = (pj.data && pj.data.token_info) || pj.data || {};
                if (!tok.access_token) throw new Error('返回数据缺少 access_token');
                saveCred({
                  accessToken: tok.access_token,
                  expiresAt: tok.expires_in ? Date.now() + tok.expires_in * 1000 : null,
                });
                ipCache.clear();
                toast('主页 IP 授权成功！', 'ok');
                cleanup();
                updateSpacePage(true);
                return;
              }
              if (pj.code === 86038) {
                stEl.textContent = '二维码已过期，请重新获取';
                qrBox.textContent = '已过期';
                retryBtn.style.display = '';
                return;
              }
              if (pj.code === 86090) {
                stEl.textContent = '已扫码，请在 B站 App 上点击确认…';
              }
              pollTimer = setTimeout(poll, 2000);
            } catch (err) {
              if (stopped) return;
              stEl.textContent = '轮询出错：' + err.message;
              retryBtn.style.display = '';
            }
          };
          pollTimer = setTimeout(poll, 2000);
        } catch (err) {
          if (stopped) return;
          qrBox.textContent = '加载失败';
          stEl.textContent = err.message + '（请确保油猴允许访问 passport.bilibili.com）';
          retryBtn.style.display = '';
        }
      }

      retryBtn.onclick = startQr;
      dlg.showModal();
      startQr();
    }

    async function updateSpacePage(force) {
      if (!isSpacePageUrl() || !getCfg('enableSpaceIp')) return;
      const vmid = currentVmid();
      if (!vmid) return;
      if (!findHeaderTarget()) return;

      const cred = loadCred();
      if (!cred) {
        renderBadge('IP属地：点击扫码授权', true, openQrAuthDialog);
        return;
      }
      if (cred.expiresAt && cred.expiresAt <= Date.now()) {
        renderBadge('IP授权已到期，点击重新扫码', true, openQrAuthDialog);
        return;
      }

      if (!force && ipCache.has(vmid)) {
        const cached = ipCache.get(vmid);
        if (cached) renderBadge(cached, false, null);
        else if (badgeEl) badgeEl.remove();
        return;
      }

      const reqId = ++currentReqId;
      try {
        const loc = await fetchSpaceLocation(vmid, cred.accessToken);
        if (reqId !== currentReqId || currentVmid() !== vmid) return;
        ipCache.set(vmid, loc || '');
        if (loc) renderBadge(loc, false, null);
        else if (badgeEl) badgeEl.remove();
      } catch (e) {
        if (reqId !== currentReqId) return;
        if (e.authExpired) {
          renderBadge('IP授权已失效，点击重新扫码', true, openQrAuthDialog);
        } else {
          log('Space IP fetch error:', e.message);
        }
      }
    }

    function start() {
      if (!isSpacePageUrl() || !getCfg('enableSpaceIp')) return;
      let timer = 0;
      const schedule = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = 0; updateSpacePage(false); }, 250);
      };
      const obs = new MutationObserver(schedule);
      obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
      window.addEventListener('popstate', schedule);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) schedule();
      });
      schedule();
    }

    return { start, openQrAuthDialog, clearCred, updateSpacePage };
  })();

  /* ==========================================================================
   * 9. 设置弹窗与油猴菜单
   * ========================================================================== */
  const SettingsUI = (function () {
    function open() {
      const old = document.getElementById('bwe-settings-dialog');
      if (old) old.remove();

      const dlg = document.createElement('dialog');
      dlg.id = 'bwe-settings-dialog';
      dlg.className = 'bwe-modal' + (isDarkTheme() ? ' bwe-dark' : '');
      dlg.innerHTML = `
        <div class="bwe-modal-hd">
          <span>B站网页增强设置 (v${VER})</span>
          <button class="bwe-modal-x" type="button">×</button>
        </div>
        <div class="bwe-modal-bd">
          <div class="bwe-set-row">
            <label>视频/番剧/影视页启用评论区与推荐折叠开关（需刷新）</label>
            <input type="checkbox" id="s-hide" ${getCfg('enableHideControls') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>记住评论区/推荐开关状态（关=每次默认显示）</label>
            <input type="checkbox" id="s-remember" ${getCfg('rememberToggles') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>显示右下角快捷悬浮条</label>
            <input type="checkbox" id="s-fab" ${getCfg('showFab') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>回复每次展开条数</label>
            <select id="s-batch">
              <option value="5" ${Number(getCfg('replyBatchSize')) === 5 ? 'selected' : ''}>5 条</option>
              <option value="10" ${Number(getCfg('replyBatchSize')) === 10 ? 'selected' : ''}>10 条（默认）</option>
              <option value="15" ${Number(getCfg('replyBatchSize')) === 15 ? 'selected' : ''}>15 条</option>
              <option value="20" ${Number(getCfg('replyBatchSize')) === 20 ? 'selected' : ''}>20 条</option>
            </select>
          </div>
          <div class="bwe-set-row">
            <label>小楼回复自动展开上限</label>
            <select id="s-autoexp">
              <option value="0" ${Number(getCfg('autoExpandMax')) === 0 ? 'selected' : ''}>不自动展开 (0)</option>
              <option value="3" ${Number(getCfg('autoExpandMax')) === 3 ? 'selected' : ''}>≤ 3 条（默认）</option>
              <option value="5" ${Number(getCfg('autoExpandMax')) === 5 ? 'selected' : ''}>≤ 5 条</option>
              <option value="10" ${Number(getCfg('autoExpandMax')) === 10 ? 'selected' : ''}>≤ 10 条</option>
            </select>
          </div>
          <div class="bwe-set-row">
            <label>评论区字体</label>
            <select id="s-font">
              <option value="bili" ${getCfg('commentFont') === 'bili' ? 'selected' : ''}>B站默认（默认）</option>
              <option value="browser" ${getCfg('commentFont') === 'browser' ? 'selected' : ''}>浏览器设置</option>
              <option value="system" ${getCfg('commentFont') === 'system' ? 'selected' : ''}>跟随系统默认</option>
            </select>
          </div>
          <div class="bwe-set-row">
            <label>评论区字间距</label>
            <select id="s-ls">
              <option value="0px" ${getCfg('commentLetterSpacing') === '0px' ? 'selected' : ''}>紧凑 (0px)</option>
              <option value="0.4px" ${getCfg('commentLetterSpacing') === '0.4px' ? 'selected' : ''}>标准 (0.4px)</option>
              <option value="0.8px" ${getCfg('commentLetterSpacing') === '0.8px' ? 'selected' : ''}>舒展 (0.8px·默认)</option>
              <option value="1.2px" ${getCfg('commentLetterSpacing') === '1.2px' ? 'selected' : ''}>宽松 (1.2px)</option>
            </select>
          </div>
          <div class="bwe-set-row">
            <label>评论区显示 IP 属地</label>
            <input type="checkbox" id="s-cip" ${getCfg('enableCommentIp') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>阿瓦隆吞评自动检测</label>
            <input type="checkbox" id="s-avalon" ${getCfg('enableAvalon') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>用户主页显示 IP 属地</label>
            <input type="checkbox" id="s-sip" ${getCfg('enableSpaceIp') ? 'checked' : ''}>
          </div>
          <div class="bwe-set-row">
            <label>用户主页 IP 扫码授权</label>
            <button class="bwe-pill-btn" id="s-qr" type="button">扫码授权</button>
          </div>
          <div style="margin-top:14px">
            <button class="bwe-modal-btn" id="s-save" type="button">保存并应用</button>
          </div>
        </div>
      `;
      document.body.appendChild(dlg);

      const close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
      const origFont = getCfg('commentFont');
      const origLs = getCfg('commentLetterSpacing');
      const fontSel = dlg.querySelector('#s-font');
      const lsSel = dlg.querySelector('#s-ls');
      const preview = () => {
        applyCommentFont(fontSel.value, lsSel.value);
        CommentTree.schedulePaint();
      };
      fontSel.onchange = preview;
      lsSel.onchange = preview;
      dlg.querySelector('.bwe-modal-x').onclick = () => {
        applyCommentFont(origFont, origLs);
        close();
      };
      dlg.addEventListener('cancel', () => applyCommentFont(origFont, origLs));
      dlg.querySelector('#s-qr').onclick = () => { applyCommentFont(origFont, origLs); close(); SpaceIP.openQrAuthDialog(); };
      dlg.querySelector('#s-save').onclick = () => {
        setCfg('enableHideControls', dlg.querySelector('#s-hide').checked);
        setCfg('rememberToggles', dlg.querySelector('#s-remember').checked);
        setCfg('showFab', dlg.querySelector('#s-fab').checked);
        setCfg('replyBatchSize', Number(dlg.querySelector('#s-batch').value) || 10);
        setCfg('autoExpandMax', Number(dlg.querySelector('#s-autoexp').value));
        setCfg('commentFont', fontSel.value);
        setCfg('commentLetterSpacing', lsSel.value);
        setCfg('enableCommentIp', dlg.querySelector('#s-cip').checked);
        setCfg('enableAvalon', dlg.querySelector('#s-avalon').checked);
        setCfg('enableSpaceIp', dlg.querySelector('#s-sip').checked);
        applyCommentFont(fontSel.value, lsSel.value);
        PageToggles.ensureFab();
        PageToggles.syncUI();
        toast('设置已保存', 'ok');
        close();
        CommentTree.schedulePaint();
      };
      dlg.showModal();
    }

    function registerMenus() {
      if (typeof GM_registerMenuCommand !== 'function') return;
      GM_registerMenuCommand('⚙ 打开增强设置面板', open);
      if (isMediaPlayPageUrl()) {
        GM_registerMenuCommand('💬 开关评论区 (Alt+C)', () => {
          PageToggles.setCommentsOpen(!PageToggles.isCommentsOpen());
        });
        GM_registerMenuCommand('📺 开关相关推荐 (Alt+R)', () => {
          PageToggles.setRecommendOpen(!PageToggles.isRecommendOpen());
        });
        GM_registerMenuCommand('🌲 切换评论树 / 原生评论', () => {
          CommentTree.setView(CommentTree.State.view === 'tree' ? 'native' : 'tree');
        });
        GM_registerMenuCommand('🔤 切换评论区字体（B站/浏览器/系统）', () => {
          const order = ['bili', 'browser', 'system'];
          const cur = getCfg('commentFont');
          const next = order[(order.indexOf(cur) + 1) % order.length];
          setCfg('commentFont', next);
          applyCommentFont(next);
          CommentTree.schedulePaint();
          toast('评论区字体已切换为：' + COMMENT_FONTS[next].label, 'ok');
        });
      }
      GM_registerMenuCommand('👤 主页IP：扫码授权', () => SpaceIP.openQrAuthDialog());
      GM_registerMenuCommand('🗑 主页IP：清除本地授权', () => {
        SpaceIP.clearCred();
        toast('已清除本地主页 IP 授权', 'ok');
      });
    }

    return { open, registerMenus };
  })();

  /* ==========================================================================
   * 10. SPA 路由监听与主入口启动
   * ========================================================================== */
  function pageKey() {
    const sp = new URLSearchParams(location.search);
    const normPath = location.pathname.replace(/\/+$/, '');
    return `${location.hostname}${normPath}|p=${sp.get('p') || '0'}|b=${sp.get('bvid') || ''}|a=${sp.get('aid') || ''}|o=${sp.get('oid') || ''}|ep=${sp.get('ep_id') || ''}|ss=${sp.get('season_id') || ''}`;
  }

  onDomReady(() => {
    injectStyleTag('bwe-global-style', GLOBAL_CSS);
    applyCommentFont();
    setTimeout(applyCommentFont, 1500);
    SettingsUI.registerMenus();

    if (isMediaPlayPageUrl()) {
      PageToggles.start();
    }
    DescEnhancer.start();
    if (isSpacePageUrl()) {
      SpaceIP.start();
    }

    let lastKey = pageKey();
    const checkNav = () => {
      const k = pageKey();
      if (k === lastKey) return;
      lastKey = k;
      log('页面切换:', k);
      CommentTree.reset();
      if (isMediaPlayPageUrl()) {
        PageToggles.onNavChanged();
      }
      DescEnhancer.onNavChanged();
      if (isSpacePageUrl()) {
        SpaceIP.updateSpacePage(false);
      }
    };
    try {
      const hist = PW.history;
      if (hist && !hist.__bweHistoryHooked) {
        hist.__bweHistoryHooked = true;
        for (const method of ['pushState', 'replaceState']) {
          const orig = hist[method];
          if (typeof orig === 'function') {
            hist[method] = function (...args) {
              const ret = orig.apply(this, args);
              setTimeout(checkNav, 0);
              return ret;
            };
          }
        }
      }
    } catch (_) {}
    setInterval(checkNav, 600);
    window.addEventListener('popstate', checkNav);
    window.addEventListener('hashchange', checkNav);

    log(`v${VER} 已就绪`);
  });
})();
