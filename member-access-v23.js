// DRIFTER member entry, paired with the public P5-LINE-2 member routes.
(() => {
  'use strict';
  const MAINTENANCE_MODE = false;
  const form = document.querySelector('form[data-member-access]');
  if (!form) return;
  const action = form.elements.namedItem('action').value;
  let hasG1Ticket = false;
  if (action === 'g1OrderOpen') {
    try {
      const params = new URLSearchParams(location.search);
      const list = params.getAll('ticket');
      const states = params.getAll('liff.state');
      if (states.length <= 1 && list.length <= 1) {
        if (states.length) {
          const u = new URL(states[0], location.href.split('?')[0]);
          if (u.origin === location.origin && !u.username && !u.password) {
            const inner = u.searchParams.getAll('ticket');
            if (inner.length && !u.hash && ['/', '/member-center.html', location.pathname].includes(u.pathname)) {
              list.push(...inner);
            }
          }
        }
        hasG1Ticket = list.length === 1 && /^[0-9a-f]{64}$/i.test(list[0]);
      }
    } catch (_) { hasG1Ticket = false; }
  }
  if (MAINTENANCE_MODE && !hasG1Ticket) {
    const btn = form.querySelector('button[type=submit]');
    const st = document.getElementById('status');
    const dt = document.getElementById('detail');
    if (btn) btn.disabled = true;
    if (st) st.textContent = '目前系統維護設定中，2027/01/01 正式開啟';
    if (dt) dt.textContent = '既有正常預約與人工客服（LINE 官方帳號 @866obeca）不受影響。';
    return;
  }
  if (hasG1Ticket) {
    const mb = document.getElementById('maintenanceBanner');
    if (mb) mb.classList.add('hidden');
    // Loop guard: stop automatic liff.init() if reloaded > 2 times within 15s.
    try {
      const raw = JSON.parse(sessionStorage.getItem('drifter_mc_g1_guard_v1') || 'null');
      const now = Date.now();
      const cnt = (raw && (now - raw.t) < 15000) ? (raw.c + 1) : 1;
      sessionStorage.setItem('drifter_mc_g1_guard_v1', JSON.stringify({ c: cnt, t: now }));
      if (cnt > 2) {
        const pu = document.getElementById('purchase');
        const st = document.getElementById('status');
        const bt = form.querySelector('button[type=submit]');
        if (pu) pu.classList.remove('hidden');
        if (bt) bt.disabled = true;
        if (st) st.textContent = '偵測到重複轉址，已自動停止以避免循環。請關閉此頁面後重新掃描工作室 QR Code。';
        return;
      }
    } catch (_) {}
  }
  const isOrder = action === 'g1OrderOpen';
  const isPassport = action === 'memberPassportView';
  const isBinding = action === 'memberBindingClaim';
  const needsTicket = isOrder || isBinding;
  if (!needsTicket && !isPassport && action !== 'memberContractOpen') return;
  const status = document.getElementById('status');
  const detail = document.getElementById('detail');
  const button = form.querySelector('button[type=submit]');
  const label = button.querySelector('span') || button;
  const initial = label.textContent;
  const token = form.elements.namedItem('id_token');
  const secret = form.elements.namedItem('ticket');
  let endpoint = null;
  const protocol = 'P5-LINE-2';
  let generation = 0;
  let ready = false;
  let ticket = '';
  let submitted = false;

  function parseEndpoint(raw) {
    if (typeof raw !== 'string' || !raw || /\s/.test(raw)) throw Error();
    const url = new URL(raw);
    if (url.origin !== 'https://script.google.com' || url.search || url.hash ||
        !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)) throw Error();
    return url;
  }
  function say(title, help) {
    status.textContent = detail ? title : [title, help].filter(Boolean).join(' ');
    if (detail) detail.textContent = help || '';
  }
  function clearInputs() {
    token.value = '';
    if (secret) secret.value = '';
  }
  function lock() {
    ready = false;
    button.disabled = true;
    button.setAttribute('aria-busy', 'false');
    label.textContent = initial;
    clearInputs();
  }
  function takeTicket() {
    const params = new URLSearchParams(location.search);
    const list = params.getAll('ticket');
    const states = params.getAll('liff.state');
    if (states.length > 1 || list.length > 1) throw Error();
    if (states.length) {
      // URLSearchParams has already decoded the outer LIFF state.
      const u = new URL(states[0], location.href.split('?')[0]);
      if (u.origin !== location.origin || u.username || u.password) throw Error();
      const inner = u.searchParams.getAll('ticket');
      const route = isBinding ? 'member-bind.html' : 'member-center.html';
      if (inner.length && (u.hash || !['/', '/' + route, location.pathname].includes(u.pathname))) throw Error();
      list.push(...inner);
    }
    if (!list.length) return '';
    if (list.length !== 1 || !/^[0-9a-f]{64}$/i.test(list[0])) throw Error();
    return list[0];
  }

  async function paired() {
    if (!endpoint) return false;
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(), 10000);
    try {
      const url = new URL(endpoint.href);
      url.searchParams.set('action', 'p5ClientStatus');
      const response = await fetch(url, {
        credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', signal:timer.signal
      });
      if (!response.ok) return false;
      const s = await response.json();
      if (!s || s.ok !== true || s.protocol !== protocol || s.identity !== 'verified-post' ||
          s.trialPolicy !== 'submit-checked' || s.memberAccess !== 'P5-MEMBER-23') return false;
      if (isBinding) return s.bindingAccess === 'P5-BIND-24' && s.memberBindingVersion === 'MB-V1-2026-10';
      if (isOrder) return s.orderReady === true && s.contractVersion === 'DRIFTER-MEMBER-2027-V1.2';
      if (isPassport) return s.memberViewVersion === 'MP-READ-2026-10';
      return s.memberContractPortalVersion === 'MC-PORTAL-2027-01' && s.memberContractPortalEnabled === true;
    } catch (_) { return false; }
    finally { clearTimeout(timeout); }
  }

  function validToken() {
    if (!window.liff || !liff.isLoggedIn()) return '';
    const id = liff.getIDToken();
    const decoded = liff.getDecodedIDToken();
    // Convenience check only. GAS verifies signature, issuer, audience, expiry and subject.
    if (typeof id !== 'string' || id.length < 30 || id.length > 6000 || !decoded ||
        !Number.isFinite(decoded.exp) || decoded.exp * 1000 <= Date.now() + 10000) return '';
    return id;
  }
  async function start() {
    const run = ++generation;
    lock();
    try {
      endpoint = parseEndpoint(form.getAttribute('action'));
      if (needsTicket) {
        try { ticket = takeTicket(); }
        catch (_) {
          if (isOrder) document.getElementById('purchase').classList.remove('hidden');
          history.replaceState(null, '', location.pathname);
          say(isBinding ? '綁定連結無效。' : '交易連結無效。','請重新掃描工作室提供的 QR Code。');
          return;
        }
        if (!ticket) {
          if (isBinding) say('請從工作室提供的首次綁定 QR Code 進入。','未取得綁定憑證。');
          return;
        }
        if (isOrder) document.getElementById('purchase').classList.remove('hidden');
      } else if (new URLSearchParams(location.search).has('ticket')) {
        say('請從交易專屬連結進入。','此頁不接受交易授權碼。');
        return;
      }
      say('正在確認入口與 LINE 登入狀態…','');
      if (!window.liff) throw Error();
      const pairPromise = paired();
      if (!liff.id) await liff.init({liffId:form.dataset.memberAccess});
      if (run !== generation) return;
      const back = new URL(location.pathname, location.origin);
      if (needsTicket) {
        const resolved = takeTicket();
        history.replaceState(null, '', back.href);
        if (resolved && resolved !== ticket) throw Error();
      }
      if (!(await pairPromise)) {
        if (run === generation) say('目前無法開啟此服務。','請稍後由官方 LINE 重新開啟，或聯絡工作室。');
        return;
      }
      if (run !== generation) return;
      if (!liff.isLoggedIn()) {
        // Do not put the transaction capability in an OAuth redirect URI.
        if (needsTicket) {
          say('請使用已登入的 LINE 開啟。','請回到 LINE 掃描原 QR Code，不要轉傳專屬連結。');
          return;
        }
        say('需要 LINE 登入。','正在前往 LINE 驗證身分。');
        liff.login({redirectUri:back.href});
        return;
      }
      if (!validToken()) throw Error();
      say('請確認使用本人 LINE 帳號。', isOrder ? '按下方按鈕查看案件進度。' :
          isBinding ? '確認後將綁定工作室已核對的會員資料。' : isPassport ? '工作室會核對綁定身分及查閱權限。' : '僅顯示本人尚待簽署的舊制契約。');
      try {
        sessionStorage.removeItem('drifter_g1_liff_init_v1');
        sessionStorage.removeItem('drifter_mc_g1_guard_v1');
      } catch (_) {}
      ready = true;
      button.disabled = false;
    } catch (_) {
      if (needsTicket && run === generation) {
        ticket = '';
        history.replaceState(null, '', location.pathname);
      }
      if (run === generation) {
        lock();
        say('無法驗證登入。','請從 DRIFTER 官方 LINE 重新開啟。');
      }
    }
  }
  form.addEventListener('submit', event => {
    try {
      const currentEndpoint = parseEndpoint(form.getAttribute('action'));
      if (submitted || !ready || button.disabled || !endpoint || currentEndpoint.href !== endpoint.href ||
          (form.getAttribute('method') || form.method || '').toLowerCase() !== 'post' || (needsTicket && !ticket)) throw Error();
      const id = validToken();
      if (!id) throw Error();
      token.value = id;
      if (secret) secret.value = ticket;
      submitted = true;
      ready = false;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      label.textContent = isBinding ? '正在驗證並綁定…' : '正在安全讀取…';
      setTimeout(clearInputs, 0);
      setTimeout(() => {
        if (submitted) say('若未顯示結果，請從原入口重開。','請先核對進度，避免重複送出。');
      }, 15000);
    } catch (_) {
      event.preventDefault();
      if (!submitted) {
        lock();
        say('登入失效或連結不完整。','請由本人 LINE 重新開啟。');
      }
    }
  });
  window.addEventListener('pagehide',()=>{
    ++generation;
    ticket = '';
    lock();
  });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    submitted = false;
    if (needsTicket) {
      lock();
      say('如需查看最新進度，請重新掃描原 QR Code。',isBinding ? '請先核對綁定狀態。' : '已完成的簽署無須重送。');
    } else start();
  });
  start();
})();

// DRIFTER 6-digit unified member binding handler (MB-6CODE-V1.0)
(() => {
  'use strict';
  const form = document.querySelector('form[data-mb6-access]');
  if (!form) return;
  const qs = new URLSearchParams(location.search);
  const rawState = qs.get('liff.state') || '';
  if (qs.has('ticket') || /(?:^|[?&])ticket=/.test(rawState)) {
    const panel = document.getElementById('bind6Panel');
    if (panel) panel.classList.add('hidden');
    return;
  }
  const codeInput = document.getElementById('mb6Code');
  const tokenInput = form.elements.namedItem('id_token');
  const btn = document.getElementById('mb6Submit');
  const label = btn.querySelector('span') || btn;
  const status = document.getElementById('mb6Status');
  const initialLabel = label.textContent;
  let endpoint = null, ready = false, submitted = false;

  function say(msg) { if (status) status.textContent = msg; }
  function parseEndpoint(raw) {
    if (typeof raw !== 'string' || !raw || /\s/.test(raw)) throw Error();
    const url = new URL(raw);
    if (url.origin !== 'https://script.google.com' || url.search || url.hash ||
        !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)) throw Error();
    return url;
  }
  function validToken() {
    if (!window.liff || !liff.isLoggedIn()) return '';
    const id = liff.getIDToken();
    const decoded = liff.getDecodedIDToken();
    if (typeof id !== 'string' || id.length < 30 || id.length > 6000 || !decoded ||
        !Number.isFinite(decoded.exp) || decoded.exp * 1000 <= Date.now() + 10000) return '';
    return id;
  }
  function syncButton() {
    const digits = (codeInput.value || '').replace(/\D+/g, '').slice(0, 6);
    if (codeInput.value !== digits) codeInput.value = digits;
    btn.disabled = submitted || !ready || !/^\d{6}$/.test(digits);
  }
  async function checkPaired() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    try {
      const u = new URL(endpoint.href);
      u.searchParams.set('action', 'p5ClientStatus');
      const r = await fetch(u, { credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', signal:ctrl.signal });
      if (!r.ok) return false;
      const s = await r.json();
      return !!(s && s.ok === true && s.protocol === 'P5-LINE-2' && s.bindingAccess === 'P5-BIND-24');
    } catch (_) { return false; }
    finally { clearTimeout(t); }
  }
  async function checkAlreadyBound(idToken) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    try {
      const body = new URLSearchParams({
        action: 'memberBindingCheckSelf',
        p5Protocol: 'P5-LINE-2',
        id_token: idToken
      });
      const r = await fetch(endpoint.href, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        body,
        signal: ctrl.signal
      });
      if (!r.ok) return null;
      const s = await r.json();
      return (s && s.ok === true) ? s : null;
    } catch (_) { return null; }
    finally { clearTimeout(t); }
  }
  async function init() {
    ready = false;
    tokenInput.value = '';
    syncButton();
    try {
      endpoint = parseEndpoint(form.getAttribute('action'));
      if (!window.liff) throw Error();
      const pairPromise = checkPaired();
      if (!liff.id) await liff.init({ liffId: form.dataset.mb6Access });
      if (!(await pairPromise)) {
        say('目前暫時無法進行綁定，請稍後再試或聯繫官方 LINE @866obeca。');
        return;
      }
      if (!liff.isLoggedIn()) {
        say('需要 LINE 登入以確認本人身分，正在跳轉…');
        liff.login({ redirectUri: new URL(location.pathname, location.origin).href });
        return;
      }
      const id = validToken();
      if (!id) throw Error();
      say('正在核對您的會員綁定狀態…');
      const selfStatus = await checkAlreadyBound(id);
      if (selfStatus && selfStatus.bound === true) {
        const panel = document.getElementById('bind6Panel');
        const banner = document.getElementById('bound6Banner');
        if (panel) panel.classList.add('hidden');
        if (banner) banner.classList.remove('hidden');
        return;
      }
      ready = true;
      say('已確認 LINE 登入，請輸入 6 位數字驗證碼。');
      syncButton();
    } catch (_) {
      ready = false;
      say('無法確認 LINE 登入，請從 DRIFTER 官方 LINE 重新開啟會員中心。');
      syncButton();
    }
  }
  codeInput.addEventListener('input', syncButton);
  codeInput.addEventListener('paste', () => setTimeout(syncButton, 0));
  form.addEventListener('submit', e => {
    try {
      const cur = parseEndpoint(form.getAttribute('action'));
      const digits = (codeInput.value || '').trim();
      if (submitted || !ready || !endpoint || cur.href !== endpoint.href || !/^\d{6}$/.test(digits)) throw Error();
      const id = validToken();
      if (!id) throw Error();
      tokenInput.value = id;
      codeInput.value = digits;
      submitted = true;
      ready = false;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      label.textContent = '正在驗證並綁定…';
      say('正在驗證六位數驗證碼與本人 LINE 身分…');
      setTimeout(() => { tokenInput.value = ''; }, 0);
      setTimeout(() => { if (submitted) say('若未顯示結果，請勿重複送出，先開啟 Body Passport 核對。'); }, 15000);
    } catch (_) {
      e.preventDefault();
      if (!submitted) {
        say('請輸入正確的 6 位數字驗證碼，或從官方 LINE 重新開啟。');
        syncButton();
      }
    }
  });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    submitted = false;
    label.textContent = initialLabel;
    btn.setAttribute('aria-busy', 'false');
    init();
  });
  init();
})();

