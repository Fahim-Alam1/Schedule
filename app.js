(() => {
  'use strict';

  const CSV_URL = 'schedule.csv';
  const ME_KEY = 'schedule.me';
  // Matches the paper schedule: shifts of 5 hours or more include an unpaid 30-minute break.
  const BREAK_AFTER_MIN = 5 * 60;
  const BREAK_MIN = 30;

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const GROUPS = [
    { label: 'Early morning', from: 0, to: 5 * 60 },
    { label: 'Morning', from: 5 * 60, to: 12 * 60 },
    { label: 'Afternoon', from: 12 * 60, to: 17 * 60 },
    { label: 'Evening & night', from: 17 * 60, to: 24 * 60 },
  ];

  const state = {
    shifts: [],
    people: [],      // [{ key, name, id, shifts: [], paid }]
    dates: [],       // ['YYYY-MM-DD', ...]
    selected: 'week',
    query: '',
    me: safeGet(ME_KEY) || '',
    preview: null,   // file name when showing a local file
    skipped: 0,
  };

  const $ = (sel) => document.querySelector(sel);
  const els = {
    range: $('#week-range'),
    search: $('#search'),
    days: $('#days'),
    main: $('#main'),
    banner: $('#banner'),
    bannerText: $('#banner-text'),
    bannerBack: $('#banner-back'),
    bannerPublish: $('#banner-publish'),
    loadBtn: $('#load-btn'),
    file: $('#file'),
    admin: $('#admin'),
    adminRepo: $('#admin-repo'),
    adminToken: $('#admin-token'),
    adminSave: $('#admin-save'),
    adminForget: $('#admin-forget'),
    adminStatus: $('#admin-status'),
    adminExit: $('#admin-exit'),
  };

  /* ---------------- Helpers ---------------- */

  function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
  function safeSet(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // Build dates from parts so they stay in local time (new Date('2026-11-25') would be UTC).
  function keyToDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function fmtTime(min) {
    const h24 = Math.floor(min / 60) % 24;
    const m = min % 60;
    const h = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h}:${pad(m)} ${h24 < 12 ? 'AM' : 'PM'}`;
  }
  function fmtLen(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return m ? (h ? `${h}h ${m}m` : `${m}m`) : `${h}h`;
  }
  function fmtTotal(min) {
    return `${Math.floor(min / 60)}:${pad(min % 60)}`;
  }
  const paidMinutes = (dur) => (dur >= BREAK_AFTER_MIN ? dur - BREAK_MIN : dur);

  /* ---------------- CSV parsing ---------------- */

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
        } else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((f) => f.trim() !== ''));
  }

  const HEADER_ALIASES = {
    name: ['name', 'employee', 'employee name', 'employee_name'],
    id: ['id', 'employee id', 'emp id', 'employee_id', 'emp_id'],
    date: ['date', 'shift date', 'day'],
    start: ['start', 'start time', 'start_time', 'in', 'time in'],
    end: ['end', 'end time', 'end_time', 'out', 'time out'],
  };

  function mapHeader(headerRow) {
    const norm = headerRow.map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
    const map = {};
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      const idx = norm.findIndex((h) => aliases.includes(h));
      if (idx !== -1) map[field] = idx;
    }
    return map;
  }

  function parseDate(s) {
    s = s.trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return validDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    if (m) return validDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
    return null;
  }
  function validDate(y, mo, d) {
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dateKey(dt);
  }

  // Accepts "6:00 AM", "06:00AM", "6am", "6:00 a.m.", "18:00", "noon", "midnight".
  function parseTime(s) {
    s = s.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, '');
    if (s === 'NOON') return 12 * 60;
    if (s === 'MIDNIGHT') return 0;
    const m = s.match(/^(\d{1,2})(?::?(\d{2}))?(AM|PM|A|P)?$/);
    if (!m) return null;
    let h = +m[1];
    const min = m[2] ? +m[2] : 0;
    if (min > 59) return null;
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (m[3][0] === 'P' ? 12 : 0);
    } else if (h > 24 || !m[2]) {
      return null; // a bare number like "6" is too ambiguous
    }
    return (h % 24) * 60 + min;
  }

  function buildSchedule(text) {
    const rows = parseCSV(text);
    if (!rows.length) throw new Error('The file is empty.');
    const map = mapHeader(rows[0]);
    const missing = ['name', 'date', 'start', 'end'].filter((f) => map[f] == null);
    if (missing.length) {
      throw new Error(`Missing column(s): ${missing.join(', ')}. The first row must be: Name,Date,Start,End`);
    }

    const shifts = [];
    let skipped = 0;
    for (const r of rows.slice(1)) {
      const name = (r[map.name] || '').trim().replace(/\s+/g, ' ');
      const id = map.id != null ? (r[map.id] || '').trim() : '';
      const date = parseDate(r[map.date] || '');
      const start = parseTime(r[map.start] || '');
      const end = parseTime(r[map.end] || '');
      if (!name || !date || start == null || end == null || start === end) { skipped++; continue; }
      const dur = end > start ? end - start : end + 1440 - start; // overnight shifts belong to their start date
      shifts.push({ name, id, date, start, end, dur, overnight: end <= start });
    }
    if (!shifts.length) throw new Error('No valid shifts were found in the file.');

    // People, keyed by name (case-insensitive).
    const byKey = new Map();
    for (const s of shifts) {
      const key = s.name.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, { key, name: s.name, id: s.id, shifts: [], paid: 0 });
      const p = byKey.get(key);
      p.shifts.push(s);
      p.paid += paidMinutes(s.dur);
      if (!p.id && s.id) p.id = s.id;
    }
    const people = [...byKey.values()];
    for (const p of people) p.shifts.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

    // Day buttons: every date from first to last, so days nobody works (e.g. a holiday) still appear.
    const keys = [...new Set(shifts.map((s) => s.date))].sort();
    let dates = keys;
    const first = keyToDate(keys[0]), last = keyToDate(keys[keys.length - 1]);
    const span = Math.round((last - first) / 86400000) + 1;
    if (span <= 14) {
      dates = [];
      for (let i = 0; i < span; i++) dates.push(dateKey(new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)));
    }

    return { shifts, people, dates, skipped };
  }

  /* ---------------- Rendering ---------------- */

  function matchesQuery(p) {
    const q = state.query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q);
  }

  function renderRange() {
    if (!state.dates.length) { els.range.textContent = ''; return; }
    const a = keyToDate(state.dates[0]), b = keyToDate(state.dates[state.dates.length - 1]);
    const left = `${MONTHS[a.getMonth()]} ${a.getDate()}`;
    const right = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS[b.getMonth()]} ${b.getDate()}`;
    els.range.textContent = state.dates.length === 1 ? left : `${left} – ${right}`;
  }

  function renderDays() {
    const today = dateKey(new Date());
    els.days.replaceChildren();
    const mk = (key, top, bottom, extra) => {
      const b = el('button', `day-btn ${extra || ''}`);
      b.type = 'button';
      b.dataset.key = key;
      b.setAttribute('aria-pressed', String(state.selected === key));
      b.append(el('span', 'd', top), el('span', 'n', bottom));
      return b;
    };
    els.days.append(mk('week', 'All', 'Week', 'week'));
    for (const key of state.dates) {
      const d = keyToDate(key);
      const b = mk(key, DAY_SHORT[d.getDay()], String(d.getDate()), key === today ? 'today' : '');
      b.setAttribute('aria-label', `${DAY_LONG[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${key === today ? ' (today)' : ''}`);
      els.days.append(b);
    }
    const active = els.days.querySelector('[aria-pressed="true"]');
    // Keep the selected day visible in the strip without scrolling the page itself.
    if (active && els.days.scrollWidth > els.days.clientWidth) {
      els.days.scrollLeft = active.offsetLeft - (els.days.clientWidth - active.offsetWidth) / 2;
    }
  }

  function viewHead(title, count) {
    const h = el('div', 'view-head');
    h.append(el('h2', null, title), el('span', 'count', count));
    return h;
  }

  function emptyMsg(text) { return el('p', 'empty', text); }

  function renderWeek() {
    const today = dateKey(new Date());
    const people = state.people
      .filter(matchesQuery)
      .sort((a, b) => (b.key === state.me) - (a.key === state.me) || a.name.localeCompare(b.name));

    const frag = document.createDocumentFragment();
    frag.append(viewHead('Whole week', `${people.length} ${people.length === 1 ? 'person' : 'people'}`));
    if (!people.length) {
      frag.append(emptyMsg(`No one matches “${state.query.trim()}”.`));
      return frag;
    }

    const grid = el('div', 'cards');
    for (const p of people) {
      const isMe = p.key === state.me;
      const card = el('article', `card${isMe ? ' me' : ''}`);
      const head = el('div', 'card-head');
      const star = el('button', 'star', isMe ? '★' : '☆');
      star.type = 'button';
      star.dataset.me = p.key;
      star.setAttribute('aria-pressed', String(isMe));
      star.setAttribute('aria-label', isMe ? `Unmark ${p.name} as me` : `Mark ${p.name} as me`);
      star.title = isMe ? 'This is you' : 'This is me';
      head.append(el('h3', null, p.name), el('span', 'total', `${fmtTotal(p.paid)} hrs`), star);

      const list = el('ul', 'shifts');
      let prevDate = '';
      for (const s of p.shifts) {
        const d = keyToDate(s.date);
        const li = el('li', s.date === today ? 'today' : '');
        li.append(
          el('span', `day${s.date === prevDate ? ' repeat' : ''}`, `${DAY_SHORT[d.getDay()]} ${d.getDate()}`),
          el('span', 'time', `${fmtTime(s.start)} – ${fmtTime(s.end)}`),
          el('span', 'len', fmtLen(s.dur)),
        );
        list.append(li);
        prevDate = s.date;
      }
      card.append(head, list);
      grid.append(card);
    }
    frag.append(grid);
    return frag;
  }

  function renderDay(key) {
    const d = keyToDate(key);
    const now = new Date();
    const isToday = key === dateKey(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const list = [];
    for (const p of state.people) {
      if (!matchesQuery(p)) continue;
      for (const s of p.shifts) if (s.date === key) list.push({ p, s });
    }
    list.sort((a, b) => a.s.start - b.s.start || a.s.end - b.s.end || a.p.name.localeCompare(b.p.name));
    const peopleCount = new Set(list.map((x) => x.p.key)).size;

    const frag = document.createDocumentFragment();
    frag.append(viewHead(
      `${DAY_LONG[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${isToday ? ' · Today' : ''}`,
      `${peopleCount} working`,
    ));

    // On today's view, also show overnight shifts from yesterday that are still going on.
    const carry = [];
    if (isToday) {
      const prevKey = dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
      for (const p of state.people) {
        if (!matchesQuery(p)) continue;
        for (const s of p.shifts) if (s.date === prevKey && s.overnight && nowMin < s.end) carry.push({ p, s });
      }
      carry.sort((a, b) => a.s.end - b.s.end);
    }

    if (!list.length && !carry.length) {
      frag.append(emptyMsg(state.query.trim()
        ? `No one matching “${state.query.trim()}” works this day.`
        : 'No one is scheduled this day.'));
      return frag;
    }

    const sections = [{ label: 'Still on from last night', items: carry }].concat(
      GROUPS.map((g) => ({ label: g.label, items: list.filter((x) => x.s.start >= g.from && x.s.start < g.to) })),
    );

    for (const { label, items } of sections) {
      const fromYesterday = items === carry;
      if (!items.length) continue;
      const sec = el('section', 'group');
      sec.append(el('h3', null, label));
      const rows = el('div', 'rows');
      for (const { p, s } of items) {
        const row = el('div', `row${p.key === state.me ? ' me' : ''}`);
        const meta = el('span', 'meta');
        meta.append(el('span', 'len', fmtLen(s.dur)));
        if (fromYesterday || (isToday && nowMin >= s.start && nowMin < s.start + s.dur)) meta.append(el('span', 'tag', 'On now'));
        if (p.key === state.me) meta.append(el('span', 'tag outline', 'You'));
        row.append(
          el('span', 'name', p.name),
          el('span', 'time', `${fmtTime(s.start)} – ${fmtTime(s.end)}`),
          meta,
        );
        rows.append(row);
      }
      sec.append(rows);
      frag.append(sec);
    }
    return frag;
  }

  function render() {
    renderRange();
    renderDays();
    els.main.replaceChildren(state.selected === 'week' ? renderWeek() : renderDay(state.selected));
  }

  function renderBanner() {
    const parts = [];
    if (state.notice) parts.push(state.notice);
    if (state.preview) {
      parts.push(ghConfig()
        ? `Previewing “${state.preview}”. Check it, then publish it for everyone.`
        : `Previewing “${state.preview}” on this device only.`);
    }
    if (state.skipped) parts.push(`${state.skipped} row${state.skipped === 1 ? '' : 's'} could not be read and ${state.skipped === 1 ? 'was' : 'were'} skipped.`);
    els.banner.hidden = !parts.length;
    els.banner.classList.toggle('error', !!state.noticeIsError);
    els.bannerText.textContent = parts.join(' ');
    els.bannerBack.hidden = !state.preview;
    els.bannerPublish.hidden = !(state.preview && ghConfig());
  }

  function showError(msg) {
    els.main.replaceChildren(emptyMsg(msg));
  }

  /* ---------------- Data loading ---------------- */

  function apply(text, previewName) {
    const data = buildSchedule(text); // throws on bad files
    Object.assign(state, data, {
      preview: previewName || null,
      previewText: previewName ? text : null,
      notice: '',
      noticeIsError: false,
    });
    const today = dateKey(new Date());
    if (state.selected !== 'week' && !state.dates.includes(state.selected)) state.selected = 'week';
    if (state._firstLoad !== false) {
      state.selected = state.dates.includes(today) ? today : 'week';
      state._firstLoad = false;
    }
    renderBanner();
    render();
  }

  async function loadPublished() {
    try {
      const res = await fetch(`${CSV_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Could not load ${CSV_URL} (error ${res.status}).`);
      apply(await res.text(), null);
    } catch (err) {
      showError(err instanceof TypeError
        ? `Could not load ${CSV_URL}. If you opened this file directly, it needs to be served from a website (like GitHub Pages).`
        : err.message);
    }
  }

  /* ---------------- Events ---------------- */

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    els.main.replaceChildren(state.selected === 'week' ? renderWeek() : renderDay(state.selected));
  });

  els.days.addEventListener('click', (e) => {
    const b = e.target.closest('.day-btn');
    if (!b) return;
    state.selected = b.dataset.key;
    render();
  });

  els.main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-me]');
    if (!b) return;
    state.me = state.me === b.dataset.me ? '' : b.dataset.me;
    safeSet(ME_KEY, state.me);
    render();
  });

  els.loadBtn.addEventListener('click', () => els.file.click());
  els.file.addEventListener('change', async () => {
    const f = els.file.files && els.file.files[0];
    els.file.value = '';
    if (!f) return;
    try {
      apply(await f.text(), f.name);
      window.scrollTo({ top: 0 });
    } catch (err) {
      alert(`That file couldn't be used.\n\n${err.message}`);
    }
  });

  els.bannerBack.addEventListener('click', () => {
    state.preview = null;
    loadPublished();
  });

  /* ---------------- Publishing to GitHub ---------------- */
  // The token lives only in this browser's localStorage. It is sent only to api.github.com.

  const GH_TOKEN_KEY = 'schedule.ghToken';
  const GH_REPO_KEY = 'schedule.ghRepo';
  const GH_BRANCH = 'main';
  const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

  function ghConfig() {
    const token = safeGet(GH_TOKEN_KEY), repo = safeGet(GH_REPO_KEY);
    return token && repo ? { token, repo } : null;
  }

  // On https://USER.github.io/REPO/ the repository is USER/REPO.
  function guessRepo() {
    const m = location.hostname.match(/^([A-Za-z0-9-]+)\.github\.io$/i);
    if (!m) return '';
    const seg = location.pathname.split('/').filter(Boolean)[0];
    return `${m[1]}/${seg && !seg.includes('.') ? seg : location.hostname}`;
  }

  function toBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function ghRequest({ token, repo }, method, body) {
    const url = `https://api.github.com/repos/${repo}/contents/${CSV_URL}` + (method === 'GET' ? `?ref=${GH_BRANCH}&t=${Date.now()}` : '');
    let res;
    try {
      res = await fetch(url, {
        method,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error('Could not reach GitHub. Check your internet connection.');
    }
    if (res.status === 404 && method === 'GET') return null; // file not there yet
    if (!res.ok) {
      if (res.status === 401) throw new Error('GitHub rejected the token. It may be wrong or expired.');
      if (res.status === 403 || res.status === 404) {
        throw new Error(`This token can't change ${repo}. Check the repository name, and that the token has "Contents: Read and write" for it.`);
      }
      if (res.status === 409) throw Object.assign(new Error('conflict'), { conflict: true });
      throw new Error(`GitHub error ${res.status}.`);
    }
    return res.json();
  }

  async function publishPreview() {
    const cfg = ghConfig();
    if (!cfg || !state.previewText) return;
    const label = els.range.textContent || 'new week';
    els.bannerPublish.disabled = true;
    els.bannerPublish.textContent = 'Publishing…';
    try {
      for (let attempt = 0; ; attempt++) {
        const current = await ghRequest(cfg, 'GET');
        try {
          await ghRequest(cfg, 'PUT', {
            message: `Update schedule (${label})`,
            content: toBase64(state.previewText),
            branch: GH_BRANCH,
            ...(current && current.sha ? { sha: current.sha } : {}),
          });
          break;
        } catch (err) {
          if (!err.conflict || attempt >= 1) throw err; // someone changed it meanwhile: retry once with the new version
        }
      }
      state.preview = null;
      state.previewText = null;
      state.notice = 'Published! Everyone will see the new schedule in about a minute.';
      state.noticeIsError = false;
    } catch (err) {
      state.notice = `Not published. ${err.message}`;
      state.noticeIsError = true;
    } finally {
      els.bannerPublish.disabled = false;
      els.bannerPublish.textContent = 'Publish for everyone';
      renderBanner();
    }
  }

  function setAdminStatus(text, ok) {
    els.adminStatus.textContent = text;
    els.adminStatus.classList.toggle('ok', !!ok);
  }

  function showAdmin() {
    const on = location.hash === '#admin';
    els.admin.hidden = !on;
    if (!on) return;
    const cfg = ghConfig();
    els.adminRepo.value = safeGet(GH_REPO_KEY) || guessRepo();
    els.adminToken.value = '';
    els.adminToken.placeholder = cfg ? 'Saved (paste a new one to replace it)' : 'github_pat_…';
    setAdminStatus(cfg ? `Connected to ${cfg.repo}.` : 'Not connected yet.', !!cfg);
    els.admin.scrollIntoView({ block: 'start' });
  }

  els.adminSave.addEventListener('click', async () => {
    const repo = els.adminRepo.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
    const token = els.adminToken.value.trim() || safeGet(GH_TOKEN_KEY) || '';
    if (!REPO_RE.test(repo)) { setAdminStatus('Repository should look like username/schedule.'); return; }
    if (!token) { setAdminStatus('Paste your GitHub token first.'); return; }
    setAdminStatus('Testing…');
    els.adminSave.disabled = true;
    try {
      await ghRequest({ token, repo }, 'GET');
      safeSet(GH_REPO_KEY, repo);
      safeSet(GH_TOKEN_KEY, token);
      els.adminToken.value = '';
      els.adminToken.placeholder = 'Saved (paste a new one to replace it)';
      setAdminStatus(`Connected to ${repo}. You can publish from this device now.`, true);
      renderBanner();
    } catch (err) {
      setAdminStatus(err.message);
    } finally {
      els.adminSave.disabled = false;
    }
  });

  els.adminForget.addEventListener('click', () => {
    safeSet(GH_TOKEN_KEY, '');
    els.adminToken.value = '';
    els.adminToken.placeholder = 'github_pat_…';
    setAdminStatus('Token removed from this device.');
    renderBanner();
  });

  els.adminExit.addEventListener('click', (e) => {
    e.preventDefault();
    history.replaceState(null, '', location.pathname + location.search);
    showAdmin();
  });

  els.bannerPublish.addEventListener('click', publishPreview);
  window.addEventListener('hashchange', showAdmin);
  showAdmin();

  // Refresh "On now" and the today marker when the user comes back to the tab.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.shifts.length) render();
  });

  loadPublished();
})();
