// DRIFTER member entry, paired with the public P5-LINE-2 member routes.
(() => {
  'use strict';
  const MAINTENANCE_MODE = true;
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
  let hasG3TestMode = false;
  if (action === 'memberPassportView') {
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.get('mode') === 'test') hasG3TestMode = true;
      const states = qs.getAll('liff.state');
      if (!hasG3TestMode && states.length === 1) {
        const u = new URL(states[0], location.href.split('?')[0]);
        if (u.origin === location.origin && !u.username && !u.password && u.searchParams.get('mode') === 'test') {
          hasG3TestMode = true;
        }
      }
    } catch (_) { hasG3TestMode = false; }
  }
  if (MAINTENANCE_MODE && !hasG1Ticket && !hasG3TestMode) {
    const btn = form.querySelector('button[type=submit]');
    const st = document.getElementById('status');
    const dt = document.getElementById('detail');
    if (btn) btn.disabled = true;
    if (st) st.textContent = '目前系統維護設定中，2027/01/01 正式開啟';
    if (dt) dt.textContent = '既有正常預約與人工客服（LINE 官方帳號 @866obeca）不受影響。';
    return;
  }
  if (hasG3TestMode) {
    let modeInput = form.querySelector('input[name=mode]');
    if (!modeInput) {
      modeInput = document.createElement('input');
      modeInput.type = 'hidden';
      modeInput.name = 'mode';
      form.appendChild(modeInput);
    }
    modeInput.value = 'test';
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
      if (hasG3TestMode) back.searchParams.set('mode', 'test');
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

