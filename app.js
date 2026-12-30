(() => {
  'use strict';

  const CSV_URL = 'schedule.csv';
  // The store's schedule weeks run Wednesday to Tuesday (0 = Sunday … 3 = Wednesday).
  const WEEK_STARTS_ON = 3;
  // Weeks that ended more than this many days ago are hidden.
  const KEEP_PAST_DAYS = 7;
  const ME_KEY = 'schedule.me';
  // Matches the paper schedule: shifts of 5 hours or more include an unpaid 30-minute break,
  // and shifts over 10 hours include a second one.
  const BREAK_AFTER_MIN = 5 * 60;
  const SECOND_BREAK_AFTER_MIN = 10 * 60;
  const BREAK_MIN = 30;
  // The store's day runs 4 AM to 4 AM, like the paper schedule: a shift that starts before 4 AM
  // (e.g. 12:00 AM – 4:00 AM in Thursday's column) is the end of that day, so it happens early
  // the next calendar morning. Dates in the CSV are store days, exactly as printed.
  const DAY_START = 4 * 60;

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const KINDS = {
    morning: { label: 'Morning', hint: 'starts before 12 PM' },
    day: { label: 'Day', hint: '12–4 PM start' },
    evening: { label: 'Evening', hint: '5 PM+ start' },
    overnight: { label: 'Overnight', hint: 'ends after 3 AM' },
  };

  // A shift that runs past 3 AM (or starts after midnight) is overnight; otherwise go by start time.
  function shiftKind(s) {
    if ((s.end < s.start && s.end > 3 * 60) || s.start < DAY_START) return 'overnight';
    if (s.start < 12 * 60) return 'morning';
    if (s.start < 17 * 60) return 'day';
    return 'evening';
  }

  const state = {
    shifts: [],
    people: [],      // [{ key, name, id, shifts: [], paid }]
    dates: [],       // ['YYYY-MM-DD', ...]
    selected: 'week',
    query: '',
    focus: '',       // person picked in the left menu (their key); '' = everyone
    weeks: [],       // [{ n, dates: [7 keys], shifts }] — the weeks that can be shown
    weekPos: 0,      // which of state.weeks is showing
    me: safeGet(ME_KEY) || '',
    skipped: 0,
  };

  const $ = (sel) => document.querySelector(sel);
  const els = {
    range: $('#week-range'),
    weekNav: $('#week-nav'),
    weekName: $('#week-name'),
    weekPrev: $('#week-prev'),
    weekNext: $('#week-next'),
    search: $('#search'),
    days: $('#days'),
    main: $('#main'),
    banner: $('#banner'),
    bannerText: $('#banner-text'),
    menuBtn: $('#menu-btn'),
    people: $('#people'),
    peopleList: $('#people-list'),
    peopleCount: $('#people-count'),
    scrim: $('#scrim'),
  };

  /* ---------------- Liquid glass ---------------- */
  // Moving deep-blue and green light behind the page; schedule cards are glass (see liquid-glass.js).
  const glass = window.LiquidGlass
    ? window.LiquidGlass.create({ background: 'palette', tame: 0, bend: 1.6, rim: 32, rainbow: 0.18, shine: 0.9, shadow: 0.25 })
    : null;
  // The top bar has its own glass layer inside it (deep blue with soft moving light), so it moves
  // with the sticky bar instead of with the page. It uses its own attribute, data-glass-top, so the
  // page layer doesn't spend its 12-piece limit on the top bar.
  const topGlass = window.LiquidGlass
    ? window.LiquidGlass.create('.top', {
      background: 'palette',
      selector: '[data-glass-top]',
      palette: { base: '#0F2D6B', blobs: ['#2A55A8', '#1E7A55', '#1B4592', '#3A6BC0'] },
      bend: 1.3, rim: 16, rainbow: 0.15, shine: 1, shadow: 0.3,
    })
    : null;
  // The script reads glass elements once, so re-scan after every redraw.
  function syncGlass() { if (glass) glass.refresh(); }
  function syncTopGlass() { if (topGlass) topGlass.refresh(); }
  if (topGlass && topGlass.supported) document.documentElement.classList.add('glass-top');

  // The left menu has its own glass layer too. It sits inside the scrolling list, so it scrolls
  // with the names (no lag). The list is one glass card (data-glass-menu).
  const menuGlass = window.LiquidGlass
    ? window.LiquidGlass.create('#people-stage', {
      background: 'palette', selector: '[data-glass-menu]', tame: 0,
      bend: 1.6, rim: 28, rainbow: 0.18, shine: 0.9, shadow: 0.25,
    })
    : null;
  // Only draw it while it can be seen: always on wide screens, on phones only while the menu is open.
  const wideScreen = matchMedia('(min-width: 1100px)');
  function syncMenuGlass() {
    if (menuGlass && menuGlass.pause) menuGlass.pause(!(wideScreen.matches || document.body.classList.contains('menu-open')));
  }
  wideScreen.addEventListener('change', syncMenuGlass);
  syncMenuGlass();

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
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // A fixed week-start date; week numbers count 7-day blocks from it.
  const WEEK_ZERO = new Date(2026, 0, 7 - ((3 - WEEK_STARTS_ON + 7) % 7)); // Jan 7 2026 was a Wednesday
  function weekNumber(key) {
    const days = Math.round((keyToDate(key) - WEEK_ZERO) / 86400000);
    return Math.floor(days / 7);
  }
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // Minutes since the store day began (4 AM = 0, 3:59 AM = 1439).
  const sinceDayStart = (min) => (min - DAY_START + 1440) % 1440;
  // The store's clock: "today" and "On now" follow Sacramento time whatever the phone's time zone is.
  const STORE_TZ = 'America/Los_Angeles';
  let storeClock = null;
  try {
    storeClock = new Intl.DateTimeFormat('en-US', {
      timeZone: STORE_TZ, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    });
  } catch { /* very old browser: fall back to the phone's own clock */ }
  // The current date and time in Sacramento, as plain numbers.
  function storeWallClock() {
    const now = new Date();
    if (!storeClock) return { y: now.getFullYear(), mo: now.getMonth() + 1, d: now.getDate(), h: now.getHours(), mi: now.getMinutes() };
    const p = {};
    for (const { type, value } of storeClock.formatToParts(now)) p[type] = Number(value);
    return { y: p.year, mo: p.month, d: p.day, h: p.hour % 24, mi: p.minute };
  }
  // Today's store day and the time in it: at 2 AM on Friday it's still Thursday.
  function storeNow() {
    const { y, mo, d: day, h, mi } = storeWallClock();
    const d = new Date(y, mo - 1, day, h - DAY_START / 60, mi);
    return { key: dateKey(d), min: sinceDayStart(h * 60 + mi), date: d };
  }
  const storeToday = () => storeNow().key;
  // Build dates from parts so they stay in local time (new Date('2026-11-25') would be UTC).
  function keyToDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function fmtTime(min) {
    const h24 = Math.floor(min / 60) % 24;
    const m = min % 60;
    const h = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${pad(h)}:${pad(m)} ${h24 < 12 ? 'AM' : 'PM'}`;
  }
  function fmtLen(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return m ? (h ? `${h}h ${m}m` : `${m}m`) : `${h}h`;
  }
  function fmtTotal(min) {
    return `${Math.floor(min / 60)}:${pad(min % 60)}`;
  }
  const paidMinutes = (dur) => dur - (dur >= BREAK_AFTER_MIN ? BREAK_MIN : 0) - (dur > SECOND_BREAK_AFTER_MIN ? BREAK_MIN : 0);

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
      // off: when the shift starts within its store day; it runs past the next 4 AM if off + dur > 1440.
      shifts.push({ name, id, date, start, end, dur, off: sinceDayStart(start) });
    }
    if (!shifts.length) throw new Error('No valid shifts were found in the file.');

    // The file can hold several weeks (new weeks are added at the bottom), so drop exact repeats,
    // e.g. the same week pasted twice.
    const seen = new Set();
    const unique = shifts.filter((sh) => {
      const k = `${sh.name.toLowerCase()}|${sh.date}|${sh.start}|${sh.end}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    // Split into the store's weeks (WEEK_STARTS_ON to the day before). Every week gets all 7 days,
    // so a day nobody works (e.g. a holiday) still has a button.
    const byWeek = new Map();
    for (const sh of unique) {
      const w = weekNumber(sh.date);
      if (!byWeek.has(w)) byWeek.set(w, []);
      byWeek.get(w).push(sh);
    }
    const weeks = [...byWeek.keys()].sort((a, b) => a - b).map((n) => ({
      n,
      dates: Array.from({ length: 7 }, (_, d) => dateKey(addDays(WEEK_ZERO, n * 7 + d))),
      shifts: byWeek.get(n),
    }));

    return { shifts: unique, weeks, skipped };
  }

  // People working in a set of shifts, keyed by name (case-insensitive), with their paid hours.
  function peopleFor(shifts) {
    const byKey = new Map();
    for (const sh of shifts) {
      const key = sh.name.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, { key, name: sh.name, shifts: [], paid: 0 });
      const p = byKey.get(key);
      p.shifts.push(sh);
      p.paid += paidMinutes(sh.dur);
    }
    const people = [...byKey.values()];
    for (const p of people) p.shifts.sort((a, b) => a.date.localeCompare(b.date) || a.off - b.off);
    return people;
  }

  /* ---------------- Rendering ---------------- */

  function matchesQuery(p) {
    if (state.focus) return p.key === state.focus;
    const q = state.query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q);
  }

  function renderRange() {
    if (!state.dates.length) { els.range.textContent = ''; els.weekNav.hidden = true; return; }
    els.weekNav.hidden = false;
    const a = keyToDate(state.dates[0]), b = keyToDate(state.dates[state.dates.length - 1]);
    const left = `${MONTHS[a.getMonth()]} ${a.getDate()}`;
    const right = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS[b.getMonth()]} ${b.getDate()}`;
    els.range.textContent = `${left} – ${right}`;

    // "This week", "Next week" or "Last week", counted from today.
    const diff = state.weeks[state.weekPos].n - weekNumber(storeToday());
    els.weekName.textContent = diff === 0 ? 'This week' : diff === 1 ? 'Next week' : diff === -1 ? 'Last week' : `Week of ${left}`;
    els.weekName.classList.toggle('current', diff === 0);

    const many = state.weeks.length > 1;
    els.weekPrev.hidden = els.weekNext.hidden = !many;
    els.weekPrev.disabled = state.weekPos === 0;
    els.weekNext.disabled = state.weekPos === state.weeks.length - 1;
    // Green dot on › when a later week is posted and you're not looking at it.
    els.weekNext.classList.toggle('has-more', !els.weekNext.disabled);
  }

  function renderDays() {
    const today = storeToday();
    els.days.replaceChildren();
    const mk = (key, top, bottom, extra) => {
      const b = el('button', `day-btn ${extra || ''}`);
      b.type = 'button';
      b.dataset.key = key;
      b.setAttribute('aria-pressed', String(state.selected === key));
      if (state.selected !== key) b.dataset.glassTop = ''; // the selected day stays solid white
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
    syncTopGlass();
  }

  function viewHead(title, count) {
    const h = el('div', 'view-head');
    h.append(el('h2', null, title), el('span', 'count', count));
    return h;
  }

  function emptyMsg(text) { return el('p', 'empty', text); }

  function initials(name) {
    const w = name.split(' ').filter(Boolean);
    return ((w[0] || '')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  }

  function legend(countText) {
    const wrap = el('div', 'legend-wrap');
    wrap.append(el('p', 'legend-count', countText));
    const ul = el('ul', 'legend');
    for (const [k, v] of Object.entries(KINDS)) {
      const li = el('li');
      li.append(el('span', `dot ${k}`), document.createTextNode(`${v.label} · ${v.hint}`));
      ul.append(li);
    }
    wrap.append(ul);
    return wrap;
  }

  // compact: no type label (the day view's group heading already says it).
  function shiftBlock(s, extra, compact) {
    const kind = shiftKind(s);
    const b = el('div', `block ${kind}${compact ? ' compact' : ''}`);
    if (!compact || extra) {
      const top = el('div', 'block-top');
      if (!compact) top.append(el('span', 'block-kind', KINDS[kind].label));
      if (extra) top.append(extra);
      b.append(top);
    }
    b.append(el('div', 'block-time', `${fmtTime(s.start)} – ${fmtTime(s.end)}`));
    return b;
  }

  function renderWeek() {
    const today = storeToday();
    const total = state.people.length;
    const people = state.people
      .filter(matchesQuery)
      .sort((a, b) => (b.key === state.me) - (a.key === state.me) || a.name.localeCompare(b.name));
    const openDates = new Set(state.shifts.map((s) => s.date));

    const frag = document.createDocumentFragment();
    frag.append(legend(people.length === total
      ? `Showing all ${total} people`
      : `Showing ${people.length} of ${total} people`));
    if (!people.length) {
      frag.append(emptyMsg(`No one matches “${state.query.trim()}”.`));
      return frag;
    }

    const grid = el('div', 'cards');
    for (const p of people) {
      const isMe = p.key === state.me;
      const card = el('article', `card${isMe ? ' me' : ''}`);
      card.dataset.glass = '';

      const head = el('div', 'card-head');
      const who = el('div', 'who');
      const meBtn = el('button', 'me-btn', isMe ? '★ This is you' : '☆ This is me');
      meBtn.type = 'button';
      meBtn.dataset.me = p.key;
      meBtn.setAttribute('aria-pressed', String(isMe));
      who.append(el('h3', null, p.name), meBtn);
      const tot = el('div', 'total');
      tot.append(el('strong', null, fmtTotal(p.paid)), el('span', null, 'Hrs / wk'));
      head.append(el('div', 'avatar', initials(p.name)), who, tot);

      const list = el('ul', 'week-days');
      for (const key of state.dates) {
        const d = keyToDate(key);
        const li = el('li', key === today ? 'today' : '');
        const label = el('div', 'dlabel');
        label.append(el('strong', null, DAY_SHORT[d.getDay()]), el('span', null, `${MONTHS[d.getMonth()]} ${d.getDate()}`));
        const slot = el('div', 'dshifts');
        const mine = p.shifts.filter((s) => s.date === key);
        if (mine.length) mine.forEach((s) => slot.append(shiftBlock(s)));
        else if (!openDates.has(key)) slot.append(el('span', 'closed', 'Closed'));
        else slot.append(el('span', 'off', 'Off'));
        li.append(label, slot);
        list.append(li);
      }
      card.append(head, list);
      grid.append(card);
    }
    frag.append(grid);
    return frag;
  }

  function renderDay(key) {
    const d = keyToDate(key);
    const now = storeNow();
    const isToday = key === now.key;
    const nowMin = now.min; // minutes since 4 AM

    const list = [];
    for (const p of state.people) {
      if (!matchesQuery(p)) continue;
      for (const s of p.shifts) if (s.date === key) list.push({ p, s });
    }
    list.sort((a, b) => a.s.off - b.s.off || a.s.dur - b.s.dur || a.p.name.localeCompare(b.p.name));
    const peopleCount = new Set(list.map((x) => x.p.key)).size;

    const frag = document.createDocumentFragment();
    frag.append(viewHead(
      `${DAY_LONG[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${isToday ? ' · Today' : ''}`,
      `${peopleCount} working`,
    ));
    if (list.length) frag.append(legend('').querySelector('.legend'));

    // On today's view, also show shifts from yesterday that run past 4 AM and are still going on.
    const carry = [];
    if (isToday) {
      const prevKey = dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
      // Look in every shift, not just this week's: yesterday may be the last day of the week before.
      for (const s of state.shifts) {
        if (s.date !== prevKey || nowMin >= s.off + s.dur - 1440) continue;
        const p = { key: s.name.toLowerCase(), name: s.name };
        if (matchesQuery(p)) carry.push({ p, s });
      }
      carry.sort((a, b) => a.s.off + a.s.dur - (b.s.off + b.s.dur));
    }

    if (!list.length && !carry.length) {
      frag.append(emptyMsg(state.query.trim()
        ? `No one matching “${state.query.trim()}” works this day.`
        : 'No one is scheduled this day.'));
      return frag;
    }

    const sections = [{ label: 'Still on from last night', kind: 'overnight', items: carry }].concat(
      Object.entries(KINDS).map(([k, v]) => ({ label: v.label, kind: k, items: list.filter((x) => shiftKind(x.s) === k) })),
    );

    for (const { label, kind, items } of sections) {
      const fromYesterday = items === carry;
      if (!items.length) continue;
      const sec = el('section', 'group');
      const h = el('h3');
      h.append(el('span', `dot ${kind}`), document.createTextNode(label));
      sec.append(h);
      const rows = el('div', 'rows');
      rows.dataset.glass = '';
      for (const { p, s } of items) {
        const isMe = p.key === state.me;
        const row = el('div', `row${isMe ? ' me' : ''}`);
        const who = el('div', 'row-who');
        const nameLine = el('div', 'name-line');
        nameLine.append(el('span', 'name', p.name));
        if (isMe) nameLine.append(el('span', 'tag outline', 'You'));
        who.append(el('div', 'avatar small', initials(p.name)), nameLine);
        const onNow = fromYesterday || (isToday && nowMin >= s.off && nowMin < s.off + s.dur);
        row.append(who, shiftBlock(s, onNow ? el('span', 'tag', 'On now') : null, true));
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
    renderPeople();
    els.main.replaceChildren(state.selected === 'week' ? renderWeek() : renderDay(state.selected));
    syncGlass();
  }

  function renderBanner() {
    const parts = [];
    if (state.skipped) parts.push(`${state.skipped} row${state.skipped === 1 ? '' : 's'} could not be read and ${state.skipped === 1 ? 'was' : 'were'} skipped.`);
    els.banner.hidden = !parts.length;
    els.bannerText.textContent = parts.join(' ');
  }

  function showError(msg) {
    els.main.replaceChildren(emptyMsg(msg));
    syncGlass();
  }

  /* ---------------- Left menu: everyone in the current schedule ---------------- */
  // Built from the loaded CSV every time it renders, so new or removed employees show up by themselves.

  function personItem(key, label, sub, active, avatarText, isMe) {
    const li = el('li');
    const b = el('button', `person${isMe ? ' me' : ''}`);
    b.type = 'button';
    b.dataset.person = key;
    if (active) b.setAttribute('aria-current', 'true');
    const text = el('span', 'ptext');
    text.append(el('span', 'pname', label), el('span', 'psub', sub));
    b.append(el('span', 'avatar small', avatarText), text);
    if (isMe) b.append(el('span', 'pme', '★'));
    li.append(b);
    return li;
  }

  function renderPeople() {
    if (!els.peopleList) return;
    const people = [...state.people].sort((a, b) => (b.key === state.me) - (a.key === state.me) || a.name.localeCompare(b.name));
    els.peopleCount.textContent = people.length ? String(people.length) : '';
    const items = [personItem('', 'Everyone', `${people.length} people`, !state.focus && !state.query.trim(), 'All')];
    for (const p of people) {
      items.push(personItem(p.key, p.name, `${fmtTotal(p.paid)} hrs`, state.focus === p.key, initials(p.name), p.key === state.me));
    }
    els.peopleList.replaceChildren(...items);
  }

  function setMenu(open) {
    document.body.classList.toggle('menu-open', open);
    els.scrim.hidden = !open;
    els.menuBtn.setAttribute('aria-expanded', String(open));
    syncMenuGlass();
    if (open) {
      const current = els.peopleList.querySelector('[aria-current="true"]') || els.peopleList.querySelector('button');
      if (current) current.focus({ preventScroll: true });
    }
  }

  /* ---------------- Data loading ---------------- */

  function apply(text) {
    const data = buildSchedule(text); // throws on bad files
    const today = storeToday();
    const cutoff = dateKey(addDays(storeNow().date, -KEEP_PAST_DAYS));
    // Hide weeks that ended a while ago (keep the latest one if that's all there is).
    let weeks = data.weeks.filter((w) => w.dates[6] >= cutoff);
    if (!weeks.length) weeks = [data.weeks[data.weeks.length - 1]];
    state.shifts = data.shifts;
    state.skipped = data.skipped;
    state.weeks = weeks;
    // Open on the week with today in it, else the next one coming up, else the latest.
    let pos = weeks.findIndex((w) => w.dates.includes(today));
    if (pos === -1) pos = weeks.findIndex((w) => w.dates[0] > today);
    if (pos === -1) pos = weeks.length - 1;
    selectWeek(pos);
    renderBanner();
    render();
  }

  // Show one week: its 7 day buttons, the people working it and their hours that week.
  function selectWeek(pos) {
    state.weekPos = pos;
    const w = state.weeks[pos];
    state.dates = w.dates;
    state.people = peopleFor(w.shifts);
    // The person picked in the menu may not work this week.
    if (state.focus && !state.people.some((p) => p.key === state.focus)) {
      state.focus = '';
      els.search.value = state.query;
    }
    const today = storeToday();
    state.selected = state.dates.includes(today) ? today : 'week';
  }

  async function loadPublished() {
    try {
      const res = await fetch(`${CSV_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Could not load ${CSV_URL} (error ${res.status}).`);
      apply(await res.text());
    } catch (err) {
      showError(err instanceof TypeError
        ? `Could not load ${CSV_URL}. If you opened this file directly, it needs to be served from a website (like GitHub Pages).`
        : err.message);
    }
  }

  /* ---------------- Events ---------------- */

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    state.focus = ''; // typing replaces a name picked in the menu
    els.main.replaceChildren(state.selected === 'week' ? renderWeek() : renderDay(state.selected));
    syncGlass();
    renderPeople();
  });

  els.menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  els.scrim.addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  els.peopleList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-person]');
    if (!b) return;
    const p = state.people.find((x) => x.key === b.dataset.person);
    state.focus = p ? p.key : '';
    state.query = '';
    els.search.value = p ? p.name : '';
    if (p) state.selected = 'week'; // show their whole week
    render();
    setMenu(false);
    window.scrollTo({ top: 0 });
  });

  function goWeek(step) {
    const pos = state.weekPos + step;
    if (pos < 0 || pos >= state.weeks.length) return;
    selectWeek(pos);
    render();
    window.scrollTo({ top: 0 });
  }
  els.weekPrev.addEventListener('click', () => goWeek(-1));
  els.weekNext.addEventListener('click', () => goWeek(1));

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

  // Refresh "On now" and the today marker when the user comes back to the tab.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.shifts.length) render();
  });

  /* ---------------- Preview page (preview.html) ---------------- */
  // Shows a CSV picked on this device, so a new schedule can be checked before it goes on GitHub.
  // Nothing is uploaded or saved.
  function setupPreview() {
    const pick = $('#pick'), file = $('#file'), note = $('#pick-note');
    pick.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      try {
        apply(await f.text());
        note.textContent = `Showing “${f.name}”. Only you can see this.`;
        pick.textContent = 'Choose another file';
      } catch (err) {
        note.textContent = `That file couldn't be used. ${err.message}`;
      }
      syncGlass();
    });
    els.main.replaceChildren(emptyMsg('Choose a CSV file to see how the schedule will look.'));
    syncGlass();
  }

  if (document.body.dataset.page === 'preview') setupPreview();
  else loadPublished();
})();
