(() => {
  'use strict';

  const STORAGE_KEY = 'court_and_iron_v3';
  const LEGACY_KEYS = ['court_and_iron_v2', 'court_and_iron_v1'];
  const THEME_OVERRIDE_KEY = 'm3_theme_override';

  // ---------- Safe Local Date Helpers ----------
  function toLocalDateStr(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseLocalDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, delta) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + delta);
    return toLocalDateStr(d);
  }

  function getMondayStr(dateStr) {
    const d = parseLocalDate(dateStr);
    const diff = (d.getDay() + 6) % 7; // Mon=0 ... Sun=6
    d.setDate(d.getDate() - diff);
    return toLocalDateStr(d);
  }

  function formatShortDate(dateStr) {
    const d = parseLocalDate(dateStr);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatWeekdayShort(dateStr) {
    const d = parseLocalDate(dateStr);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function formatDayOnly(dateStr) {
    const d = parseLocalDate(dateStr);
    return d.toLocaleDateString(undefined, { weekday: 'short' });
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ---------- User's Core 7 Gym Exercises (Sets + Weight) ----------
  function getDefaultExercises() {
    return [
      { name: 'Lateral pulldown', defaultSets: 3, defaultWeight: 45 },
      { name: 'Triceps extension', defaultSets: 3, defaultWeight: 25 },
      { name: 'Lateral raise', defaultSets: 3, defaultWeight: 8 },
      { name: 'Cable chest press', defaultSets: 3, defaultWeight: 35 },
      { name: 'Shoulder press', defaultSets: 3, defaultWeight: 25 },
      { name: 'Seated fly', defaultSets: 3, defaultWeight: 30 },
      { name: 'Cable curl', defaultSets: 3, defaultWeight: 20 }
    ];
  }

  function getDefaultState() {
    return {
      theme: null,
      demoMode: false,
      dismissedDemoBanner: false,
      settings: {
        gymTarget: 3,
        badmintonTarget: 2,
        treadmillTarget: 2,
        goalWeight: null
      },
      exercises: getDefaultExercises(),
      gymLogs: [],
      gymNotes: {},
      badmintonSessions: [],
      treadmillSessions: [],
      weightLogs: []
    };
  }

  // ---------- Safe Storage (with gentle legacy carry-over for non-demo data) ----------
  let memoryFallback = null;
  let storageErrorMessage = null;

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = getDefaultState();
        return {
          ...def,
          ...parsed,
          settings: { ...def.settings, ...(parsed.settings || {}) },
          exercises: Array.isArray(parsed.exercises) && parsed.exercises.length ? parsed.exercises : def.exercises,
          gymLogs: Array.isArray(parsed.gymLogs) ? parsed.gymLogs : [],
          gymNotes: parsed.gymNotes && typeof parsed.gymNotes === 'object' ? parsed.gymNotes : {},
          badmintonSessions: Array.isArray(parsed.badmintonSessions) ? parsed.badmintonSessions : [],
          treadmillSessions: Array.isArray(parsed.treadmillSessions) ? parsed.treadmillSessions : [],
          weightLogs: Array.isArray(parsed.weightLogs) ? parsed.weightLogs : []
        };
      }
      for (const key of LEGACY_KEYS) {
        const legacyRaw = window.localStorage.getItem(key);
        if (!legacyRaw) continue;
        const legacy = JSON.parse(legacyRaw);
        const def = getDefaultState();
        if (!legacy.demoMode) {
          def.theme = legacy.theme || null;
          def.settings = { ...def.settings, ...(legacy.settings || {}) };
          def.badmintonSessions = Array.isArray(legacy.badmintonSessions) ? legacy.badmintonSessions : [];
          def.weightLogs = Array.isArray(legacy.weightLogs) ? legacy.weightLogs : [];
        }
        return def;
      }
      return getDefaultState();
    } catch {
      storageErrorMessage = 'Could not read saved browser storage. Changes are kept in memory for this session.';
      return memoryFallback || getDefaultState();
    }
  }

  function saveState() {
    memoryFallback = state;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (storageErrorMessage) {
        storageErrorMessage = null;
        clearErrorBanner();
      }
    } catch {
      showErrorBanner('Browser storage is full or unavailable. Export a JSON backup in Settings so your logs are safe.');
    }
  }

  // ---------- App State & UI Ephemeral State ----------
  let state = loadState();
  let activeTab = 'overview';
  let gymSelectedDate = toLocalDateStr();
  let gymWeekMonday = getMondayStr(toLocalDateStr());
  let badmintonSelectedDate = toLocalDateStr();
  let badmintonWeekMonday = getMondayStr(toLocalDateStr());
  let treadmillSelectedDate = toLocalDateStr();
  let treadmillWeekMonday = getMondayStr(toLocalDateStr());
  let activeModalExercise = null;
  let historyFilter = 'all';
  let selectedProgressExercise = '';
  let exerciseChartMode = 'sets'; // 'sets' | 'weight'

  // ---------- M3 Loading & Error Banner Helpers ----------
  function setLoading(isLoading) {
    document.getElementById('app-loading-bar')?.classList.toggle('is-hidden', !isLoading);
  }

  function clearErrorBanner() {
    const el = document.getElementById('error-banner-container');
    if (!el) return;
    el.innerHTML = '';
    el.classList.add('is-hidden');
  }

  function showErrorBanner(message, retryFn = null) {
    const el = document.getElementById('error-banner-container');
    if (!el) return;
    el.classList.remove('is-hidden');
    el.innerHTML = `
      <div class="md-banner md-banner-error">
        <div class="md-banner-body">
          <span class="material-symbols-rounded" aria-hidden="true">error</span>
          <span class="md-body-medium">${escHtml(message)}</span>
        </div>
        <div class="md-banner-actions">
          ${retryFn ? '<button id="btn-error-retry" type="button" class="md-btn md-btn-text md-state-layer" style="color: inherit;">Retry</button>' : ''}
          <button id="btn-error-dismiss" type="button" class="md-btn md-btn-text md-state-layer" style="color: inherit;">Dismiss</button>
        </div>
      </div>
    `;
    if (retryFn) {
      document.getElementById('btn-error-retry')?.addEventListener('click', () => {
        clearErrorBanner();
        retryFn();
      });
    }
    document.getElementById('btn-error-dismiss')?.addEventListener('click', clearErrorBanner);
  }

  // ---------- M3 Snackbar (with optional Undo action) ----------
  let toastTimer = null;
  let toastActionHandler = null;

  function hideToast() {
    const el = document.getElementById('toast');
    if (el) el.classList.add('is-hidden');
    toastActionHandler = null;
  }

  function showToast(msg, actionLabel = null, onAction = null) {
    const el = document.getElementById('toast');
    const msgEl = document.getElementById('toast-message');
    const actionBtn = document.getElementById('toast-action');
    if (!el || !msgEl || !actionBtn) return;

    msgEl.textContent = msg;
    if (actionLabel && typeof onAction === 'function') {
      toastActionHandler = onAction;
      actionBtn.textContent = actionLabel;
      actionBtn.classList.remove('is-hidden');
    } else {
      toastActionHandler = null;
      actionBtn.classList.add('is-hidden');
    }

    el.classList.add('is-hidden');
    void el.offsetWidth;
    el.classList.remove('is-hidden');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 5000 : 4000);
  }

  // ---------- Light / Dark Theme Handling ----------
  const darkMediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function getStoredThemeOverride() {
    try {
      const val = window.localStorage.getItem(THEME_OVERRIDE_KEY);
      if (val === 'light' || val === 'dark') return val;
    } catch {}
    return null;
  }

  function getEffectiveTheme() {
    const override = getStoredThemeOverride();
    if (override) return override;
    return darkMediaQuery && darkMediaQuery.matches ? 'dark' : 'light';
  }

  function applyTheme(explicitTheme = null) {
    if (explicitTheme === 'light' || explicitTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', explicitTheme);
      try {
        window.localStorage.setItem(THEME_OVERRIDE_KEY, explicitTheme);
      } catch {}
      state.theme = explicitTheme;
    } else {
      const override = getStoredThemeOverride();
      if (override) {
        document.documentElement.setAttribute('data-theme', override);
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
    }

    const effective = getEffectiveTheme();
    const isDark = effective === 'dark';

    const icon = document.getElementById('theme-toggle-icon');
    const toggleBtn = document.getElementById('btn-toggle-theme');
    if (icon) icon.textContent = isDark ? 'light_mode' : 'dark_mode';
    if (toggleBtn) {
      const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
      toggleBtn.setAttribute('aria-label', label);
      toggleBtn.setAttribute('title', label);
    }

    const darkSwitch = document.getElementById('switch-dark-mode');
    if (darkSwitch) darkSwitch.checked = isDark;

    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      const surfaceColor = window.getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-surface').trim();
      if (surfaceColor) metaTheme.setAttribute('content', surfaceColor);
    }
  }

  // ---------- Gym Helpers (Sets + Weight, Weekly Basis) ----------
  function getGymSessionDates() {
    return Array.from(new Set(state.gymLogs.map(l => l.date))).sort((a, b) => b.localeCompare(a));
  }

  function getLogsForDate(dateStr) {
    return state.gymLogs
      .filter(l => l.date === dateStr)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function getLogsForWeek(mondayStr) {
    const sundayStr = addDays(mondayStr, 6);
    return state.gymLogs
      .filter(l => l.date >= mondayStr && l.date <= sundayStr)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  }

  function getLogsForExerciseInWeek(exerciseName, mondayStr) {
    const key = exerciseName.trim().toLowerCase();
    return getLogsForWeek(mondayStr).filter(l => l.exercise.trim().toLowerCase() === key);
  }

  function getWeeklySetsForExercise(exerciseName, mondayStr) {
    return getLogsForExerciseInWeek(exerciseName, mondayStr).reduce((sum, l) => sum + (Number(l.sets) || 0), 0);
  }

  function getLastLogForExercise(exerciseName) {
    const key = exerciseName.trim().toLowerCase();
    const matches = state.gymLogs
      .filter(l => l.exercise.trim().toLowerCase() === key)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    return matches[0] || null;
  }

  function getExerciseBest(exerciseName) {
    const key = exerciseName.trim().toLowerCase();
    let bestWeight = 0;
    let bestSetsAtWeight = 0;
    let totalSetsAllTime = 0;
    let bestEntry = null;
    const weeks = new Set();

    for (const l of state.gymLogs) {
      if (l.exercise.trim().toLowerCase() !== key) continue;
      const w = Number(l.weight) || 0;
      const s = Number(l.sets) || 0;
      totalSetsAllTime += s;
      weeks.add(getMondayStr(l.date));
      if (w > bestWeight || (w === bestWeight && s > bestSetsAtWeight)) {
        bestWeight = w;
        bestSetsAtWeight = s;
        bestEntry = l;
      }
    }
    return { bestWeight, bestSetsAtWeight, totalSetsAllTime, bestEntry, weekCount: weeks.size };
  }

  function isNewPRWeight(exerciseName, weight) {
    const best = getExerciseBest(exerciseName);
    if (best.totalSetsAllTime === 0) return false;
    return (Number(weight) || 0) > best.bestWeight;
  }

  function getAllExerciseNames() {
    const map = new Map();
    for (const ex of state.exercises) {
      map.set(ex.name.trim().toLowerCase(), ex.name.trim());
    }
    for (const l of state.gymLogs) {
      const k = l.exercise.trim().toLowerCase();
      if (!map.has(k)) map.set(k, l.exercise.trim());
    }
    return Array.from(map.values());
  }

  function getWeekSummary(mondayStr) {
    const sundayStr = addDays(mondayStr, 6);
    const weekLogs = getLogsForWeek(mondayStr);
    const gymDates = Array.from(new Set(weekLogs.map(l => l.date)));
    const totalWeeklySets = weekLogs.reduce((sum, l) => sum + (Number(l.sets) || 0), 0);
    const uniqueExercises = new Set(weekLogs.map(l => l.exercise.trim().toLowerCase())).size;

    const badminton = state.badmintonSessions.filter(b => b.date >= mondayStr && b.date <= sundayStr);
    const courtMinutes = badminton.reduce((acc, b) => acc + (Number(b.duration) || 0), 0);

    const treadmill = state.treadmillSessions.filter(t => t.date >= mondayStr && t.date <= sundayStr);
    const treadmillMinutes = treadmill.reduce((acc, t) => acc + (Number(t.duration) || 0), 0);

    const gymHit = gymDates.length >= state.settings.gymTarget;
    const badmintonHit = badminton.length >= state.settings.badmintonTarget;
    const treadmillHit = treadmill.length >= state.settings.treadmillTarget;
    return {
      mondayStr,
      sundayStr,
      gymDates,
      gymCount: gymDates.length,
      totalWeeklySets,
      uniqueExercises,
      badminton,
      badmintonCount: badminton.length,
      courtMinutes,
      treadmill,
      treadmillCount: treadmill.length,
      treadmillMinutes,
      complete: gymHit && badmintonHit && treadmillHit
    };
  }

  function getWeeklyStreak() {
    const currentMon = getMondayStr(toLocalDateStr());
    const currentWeek = getWeekSummary(currentMon);
    let streak = currentWeek.complete ? 1 : 0;
    let checkMon = addDays(currentMon, -7);

    for (let i = 0; i < 104; i++) {
      const summary = getWeekSummary(checkMon);
      if (summary.complete) {
        streak++;
        checkMon = addDays(checkMon, -7);
      } else {
        break;
      }
    }
    return streak;
  }

  function getWeightSeries() {
    const sorted = [...state.weightLogs].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    const byDate = new Map();
    for (const w of sorted) byDate.set(w.date, w);
    const daily = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));

    return daily.map(entry => {
      const minDate = addDays(entry.date, -6);
      const windowItems = daily.filter(x => x.date >= minDate && x.date <= entry.date);
      const avg7 = windowItems.reduce((sum, x) => sum + Number(x.weight), 0) / windowItems.length;
      return {
        ...entry,
        weight: Number(entry.weight),
        avg7: Math.round(avg7 * 100) / 100
      };
    });
  }

  // ---------- Sample Data Generator (4 Weeks) ----------
  function loadSampleData() {
    setLoading(true);
    const today = toLocalDateStr();
    const thisMon = getMondayStr(today);
    const gymLogs = [];
    const gymNotes = {};
    const badmintonSessions = [];
    const treadmillSessions = [];
    const weightLogs = [];

    const baseProg = [
      { name: 'Lateral pulldown', baseW: 40, step: 2.5, sets: 3 },
      { name: 'Triceps extension', baseW: 22.5, step: 2.5, sets: 3 },
      { name: 'Lateral raise', baseW: 7, step: 1, sets: 3 },
      { name: 'Cable chest press', baseW: 32.5, step: 2.5, sets: 3 },
      { name: 'Shoulder press', baseW: 22.5, step: 2.5, sets: 3 },
      { name: 'Seated fly', baseW: 27.5, step: 2.5, sets: 3 },
      { name: 'Cable curl', baseW: 17.5, step: 2.5, sets: 3 }
    ];

    let tCounter = 1;
    for (let w = 3; w >= 0; w--) {
      const mon = addDays(thisMon, -7 * w);
      const prog = 3 - w;
      const gymDays = [mon, addDays(mon, 2), addDays(mon, 4)];
      const badDays = [
        { date: addDays(mon, 1), dur: 90, note: w === 1 ? 'Evening court session' : '' },
        { date: addDays(mon, 5), dur: w % 2 === 0 ? 120 : 60, note: '' }
      ];
      const tmDays = [
        { date: addDays(mon, 0), dur: 30, note: w === 0 ? 'Post-gym incline walk' : '' },
        { date: addDays(mon, 3), dur: w % 2 === 0 ? 40 : 30, note: '' }
      ];

      gymDays.forEach((d, dIdx) => {
        if (d > today) return;
        baseProg.forEach((ex, exIdx) => {
          if (dIdx === 1 && exIdx >= 5) return;
          const weight = Math.round((ex.baseW + prog * ex.step) * 10) / 10;
          const sets = (w === 0 && exIdx === 0 && dIdx === 2) ? 4 : ex.sets;
          gymLogs.push({
            id: uid('gl'),
            date: d,
            exercise: ex.name,
            sets,
            weight,
            createdAt: Date.now() - w * 700000 - (3 - dIdx) * 10000 + (tCounter++)
          });
        });
        if (w === 0 && dIdx === 0) gymNotes[d] = 'Solid session on cable chest press';
      });

      badDays.forEach(b => {
        if (b.date > today) return;
        badmintonSessions.push({
          id: uid('bad'),
          date: b.date,
          duration: b.dur,
          note: b.note,
          createdAt: Date.now() - w * 700000 + (tCounter++)
        });
      });

      tmDays.forEach(t => {
        if (t.date > today) return;
        treadmillSessions.push({
          id: uid('tm'),
          date: t.date,
          duration: t.dur,
          note: t.note,
          createdAt: Date.now() - w * 700000 + (tCounter++)
        });
      });
    }

    const offsets = [0.2, -0.1, 0.3, 0.0, -0.2, 0.1, -0.1, 0.25, -0.15, 0.05, -0.2, 0.1, -0.05, 0.2, -0.1, 0.0, -0.25, 0.15, -0.1, 0.05, -0.15, 0.1, -0.05, 0.0];
    for (let i = 23; i >= 0; i--) {
      const d = addDays(today, -i);
      if (i % 4 === 2) continue;
      const trend = 75.3 - ((23 - i) / 23) * 2.1;
      const val = Math.round((trend + offsets[23 - i]) * 10) / 10;
      weightLogs.push({
        id: uid('wt'),
        date: d,
        weight: val,
        note: i === 0 ? 'Morning weigh-in' : '',
        createdAt: Date.now() - i * 86400000
      });
    }

    state.demoMode = true;
    state.dismissedDemoBanner = false;
    state.settings.goalWeight = 71.0;
    state.exercises = getDefaultExercises();
    state.gymLogs = gymLogs;
    state.gymNotes = gymNotes;
    state.badmintonSessions = badmintonSessions;
    state.treadmillSessions = treadmillSessions;
    state.weightLogs = weightLogs;
    saveState();
    render();
    setTimeout(() => setLoading(false), 180);
    showToast('Loaded 4 weeks of sample workouts & weigh-ins');
  }

  function clearAllData(silent = false) {
    const theme = state.theme;
    state = getDefaultState();
    state.theme = theme;
    saveState();
    render();
    if (!silent) showToast('Cleared all data — ready to start fresh');
  }

  // ---------- Reusable M3 Empty State ----------
  function renderEmptyState({ icon, title, description, ctaLabel = null, ctaId = null, ctaIcon = 'add' }) {
    return `
      <div class="md-empty-state">
        <div class="md-empty-icon-wrap" aria-hidden="true">
          <span class="material-symbols-rounded">${escHtml(icon)}</span>
        </div>
        <h3 class="md-title-medium md-empty-title">${escHtml(title)}</h3>
        <p class="md-body-medium md-empty-desc">${escHtml(description)}</p>
        ${ctaLabel && ctaId ? `
          <button id="${escHtml(ctaId)}" type="button" class="md-btn md-btn-tonal md-state-layer has-icon" style="margin-top: 4px;">
            <span class="material-symbols-rounded">${escHtml(ctaIcon)}</span>
            <span>${escHtml(ctaLabel)}</span>
          </button>
        ` : ''}
      </div>
    `;
  }

  // ---------- Mobile Stats Switcher (Charts | History) ----------
  function renderMobileStatsSwitcher() {
    return `
      <div class="mobile-stats-switcher">
        <div class="md-segmented md-segmented-full" role="tablist" aria-label="Insights views">
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'progress'}"
            data-stats-switch="progress"
            class="md-segmented-btn md-state-layer ${activeTab === 'progress' ? 'is-selected' : ''}"
          >
            ${activeTab === 'progress' ? '<span class="material-symbols-rounded">check</span>' : '<span class="material-symbols-rounded">bar_chart</span>'}
            <span>Charts</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'history'}"
            data-stats-switch="history"
            class="md-segmented-btn md-state-layer ${activeTab === 'history' ? 'is-selected' : ''}"
          >
            ${activeTab === 'history' ? '<span class="material-symbols-rounded">check</span>' : '<span class="material-symbols-rounded">history</span>'}
            <span>History</span>
          </button>
        </div>
      </div>
    `;
  }

  function wireMobileStatsSwitcher(container) {
    container.querySelectorAll('[data-stats-switch]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.statsSwitch));
    });
  }

  // ---------- M3 Progress Ring Component ----------
  function renderProgressRing(value, target, strokeToken, badgeClass, label, sublabel) {
    const pct = Math.min(1, target > 0 ? value / target : (value > 0 ? 1 : 0));
    const r = 32;
    const c = 2 * Math.PI * r;
    const dashOffset = c * (1 - pct);
    const hit = target > 0 && value >= target;
    return `
      <div class="ring-item">
        <div class="ring-svg-wrap">
          <svg viewBox="0 0 80 80" class="ring-svg" aria-hidden="true">
            <circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--md-sys-color-surface-container-highest)" stroke-width="7"></circle>
            <circle cx="40" cy="40" r="${r}" fill="none" stroke="var(${strokeToken})" stroke-width="7"
              stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"
              style="transition: stroke-dashoffset var(--md-sys-motion-duration-medium) var(--md-sys-motion-easing-standard);"></circle>
          </svg>
          <div class="ring-center">
            <span class="md-title-medium tabular-nums">${value}<span class="md-body-small text-muted">/${target}</span></span>
          </div>
        </div>
        <div style="min-width: 0; flex: 1;">
          <div class="row-center" style="flex-wrap: wrap;">
            <span class="md-title-medium">${escHtml(label)}</span>
            ${hit ? `<span class="md-badge ${badgeClass}">Done</span>` : ''}
          </div>
          <p class="md-body-small text-muted" style="margin: 2px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(sublabel)}</p>
        </div>
      </div>
    `;
  }

  // ---------- Demo / First-Run Banner ----------
  function renderDemoBanner() {
    const container = document.getElementById('demo-banner-container');
    const hasAnyData = state.gymLogs.length || state.badmintonSessions.length || state.treadmillSessions.length || state.weightLogs.length;

    if (state.demoMode) {
      container.innerHTML = `
        <div class="md-banner md-banner-info">
          <div class="md-banner-body">
            <span class="material-symbols-rounded" aria-hidden="true">science</span>
            <span class="md-body-medium"><strong>Sample data active</strong> — exploring 4 weeks of weekly sets, PRs, and weight trends.</span>
          </div>
          <div class="md-banner-actions">
            <button id="btn-clear-demo" type="button" class="md-btn md-btn-tonal md-state-layer">Clear &amp; Start Fresh</button>
          </div>
        </div>
      `;
      document.getElementById('btn-clear-demo')?.addEventListener('click', () => clearAllData());
    } else if (!hasAnyData && !state.dismissedDemoBanner) {
      container.innerHTML = `
        <div class="md-banner md-banner-tonal">
          <div class="md-banner-body">
            <span class="material-symbols-rounded text-primary" aria-hidden="true">tips_and_updates</span>
            <span class="md-body-medium">Tap any gym exercise to record sets &amp; weight for the week, or preview 4 weeks of sample data.</span>
          </div>
          <div class="md-banner-actions">
            <button id="btn-load-demo" type="button" class="md-btn md-btn-tonal md-state-layer">Preview Sample</button>
            <button id="btn-dismiss-demo" type="button" class="md-icon-btn md-state-layer" aria-label="Dismiss tip">
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>
        </div>
      `;
      document.getElementById('btn-load-demo')?.addEventListener('click', loadSampleData);
      document.getElementById('btn-dismiss-demo')?.addEventListener('click', () => {
        state.dismissedDemoBanner = true;
        saveState();
        renderDemoBanner();
      });
    } else {
      container.innerHTML = '';
    }
  }

  // ---------- TAB 1: OVERVIEW ----------
  function renderOverview() {
    const today = toLocalDateStr();
    const mondayStr = getMondayStr(today);
    const week = getWeekSummary(mondayStr);
    const streak = getWeeklyStreak();
    const weightSeries = getWeightSeries();
    const latestWeight = weightSeries[weightSeries.length - 1] || null;

    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayCells = dayNames.map((label, idx) => {
      const dStr = addDays(mondayStr, idx);
      const hasGym = week.gymDates.includes(dStr);
      const hasBad = week.badminton.some(b => b.date === dStr);
      const hasTm = week.treadmill.some(t => t.date === dStr);
      const isToday = dStr === today;
      return `
        <div class="day-cell ${isToday ? 'is-today' : ''}">
          <span class="md-label-medium">${label}</span>
          <div class="day-dots">
            ${hasGym ? '<span class="dot-indicator dot-gym" title="Gym"></span>' : ''}
            ${hasBad ? '<span class="dot-indicator dot-badminton" title="Badminton"></span>' : ''}
            ${hasTm ? '<span class="dot-indicator dot-treadmill" title="Treadmill"></span>' : ''}
            ${!hasGym && !hasBad && !hasTm ? '<span class="dot-indicator dot-empty"></span>' : ''}
          </div>
        </div>
      `;
    }).join('');

    const weeklyBreakdown = state.exercises.map(ex => ({
      name: ex.name,
      sets: getWeeklySetsForExercise(ex.name, mondayStr)
    }));
    const maxWeekSets = Math.max(6, ...weeklyBreakdown.map(x => x.sets));

    const main = document.getElementById('main-content');
    main.innerHTML = `
      <!-- Hero Weekly Consistency Elevated Card -->
      <section class="md-card md-card-elevated section-stack">
        <div class="row-between">
          <div>
            <h2 class="md-title-large" style="margin: 0;">This Week's Rhythm</h2>
            <p class="md-body-small text-muted tabular-nums" style="margin: 4px 0 0;">${formatShortDate(mondayStr)} – ${formatShortDate(week.sundayStr)}</p>
          </div>
          <div class="md-badge ${streak > 0 ? 'md-badge-tertiary' : 'md-badge-surface'} tabular-nums">
            <span class="material-symbols-rounded" style="font-size: 16px;">local_fire_department</span>
            <span>${streak} wk${streak === 1 ? '' : 's'} streak</span>
          </div>
        </div>

        <div class="rings-grid">
          ${renderProgressRing(
            week.gymCount,
            state.settings.gymTarget,
            '--md-sys-color-primary',
            'md-badge-primary',
            'Gym',
            week.totalWeeklySets > 0
              ? `${week.totalWeeklySets} sets · ${week.uniqueExercises} exercises`
              : `${state.settings.gymTarget} sessions / wk`
          )}
          ${renderProgressRing(
            week.badmintonCount,
            state.settings.badmintonTarget,
            '--md-sys-color-tertiary',
            'md-badge-tertiary',
            'Badminton',
            week.courtMinutes > 0
              ? `${(week.courtMinutes / 60).toFixed(1)} hrs (${week.courtMinutes}m)`
              : `${state.settings.badmintonTarget} sessions / wk`
          )}
          ${renderProgressRing(
            week.treadmillCount,
            state.settings.treadmillTarget,
            '--md-sys-color-secondary',
            'md-badge-secondary',
            'Treadmill',
            week.treadmillMinutes > 0
              ? `${week.treadmillMinutes} mins (${(week.treadmillMinutes / 60).toFixed(1)} hrs)`
              : `${state.settings.treadmillTarget} sessions / wk`
          )}
        </div>

        <div class="days-strip">
          ${dayCells}
        </div>
      </section>

      <!-- Quick Log & Body Weight Snapshot -->
      <section class="overview-lower-grid">
        <div class="md-card md-card-outlined section-stack">
          <div class="row-between">
            <div>
              <h2 class="md-title-medium" style="margin: 0;">Quick-Log a Session</h2>
              <p class="md-body-small text-muted" style="margin: 2px 0 0;">Jump straight to today's board</p>
            </div>
          </div>

          <div class="quick-log-grid">
            <button id="btn-overview-gym" type="button" class="md-card-action md-state-layer">
              <div class="section-stack" style="gap: 12px;">
                <div class="row-between">
                  <div class="md-avatar-tonal md-avatar-primary" aria-hidden="true">
                    <span class="material-symbols-rounded">fitness_center</span>
                  </div>
                  <span class="material-symbols-rounded text-muted">arrow_forward</span>
                </div>
                <div>
                  <div class="md-title-medium">Gym</div>
                  <div class="md-body-small text-muted tabular-nums" style="margin-top: 2px;">
                    ${week.totalWeeklySets > 0 ? `${week.totalWeeklySets} sets this week` : `${state.exercises.length} exercises`}
                  </div>
                </div>
              </div>
            </button>

            <button id="btn-overview-badminton" type="button" class="md-card-action md-state-layer">
              <div class="section-stack" style="gap: 12px;">
                <div class="row-between">
                  <div class="md-avatar-tonal md-avatar-tertiary" aria-hidden="true">
                    <span class="material-symbols-rounded">sports_tennis</span>
                  </div>
                  <span class="material-symbols-rounded text-muted">arrow_forward</span>
                </div>
                <div>
                  <div class="md-title-medium">Badminton</div>
                  <div class="md-body-small text-muted tabular-nums" style="margin-top: 2px;">
                    ${week.badmintonCount > 0 ? `${week.badmintonCount}x · ${(week.courtMinutes / 60).toFixed(1)} hrs` : 'Track court time'}
                  </div>
                </div>
              </div>
            </button>

            <button id="btn-overview-treadmill" type="button" class="md-card-action md-state-layer">
              <div class="section-stack" style="gap: 12px;">
                <div class="row-between">
                  <div class="md-avatar-tonal md-avatar-secondary" aria-hidden="true">
                    <span class="material-symbols-rounded">directions_run</span>
                  </div>
                  <span class="material-symbols-rounded text-muted">arrow_forward</span>
                </div>
                <div>
                  <div class="md-title-medium">Treadmill</div>
                  <div class="md-body-small text-muted tabular-nums" style="margin-top: 2px;">
                    ${week.treadmillCount > 0 ? `${week.treadmillCount} session${week.treadmillCount === 1 ? '' : 's'} this wk` : 'Track weekly runs'}
                  </div>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- Body Weight Elevated Card -->
        <div class="md-card md-card-elevated section-stack" style="justify-content: space-between;">
          <div class="section-stack" style="gap: 12px;">
            <div class="row-between">
              <div class="row-center">
                <span class="material-symbols-rounded text-tertiary" aria-hidden="true">monitor_weight</span>
                <h2 class="md-title-medium" style="margin: 0;">Body Weight</h2>
              </div>
              <button id="btn-overview-weigh" type="button" class="md-btn md-btn-text md-state-layer">+ Log</button>
            </div>

            ${latestWeight ? `
              <div class="row-center" style="align-items: baseline;">
                <span class="md-display-small tabular-nums">${latestWeight.weight.toFixed(1)}</span>
                <span class="md-body-medium text-muted">kg</span>
              </div>
              <div class="section-stack" style="gap: 6px;">
                <div class="row-between md-body-small">
                  <span class="text-muted">7-day average</span>
                  <strong class="tabular-nums">${latestWeight.avg7.toFixed(1)} kg</strong>
                </div>
                ${state.settings.goalWeight ? `
                  <div class="row-between md-body-small">
                    <span class="text-muted">Goal (${state.settings.goalWeight} kg)</span>
                    <strong class="tabular-nums">${(latestWeight.avg7 - state.settings.goalWeight) > 0 ? '+' : ''}${(latestWeight.avg7 - state.settings.goalWeight).toFixed(1)} kg</strong>
                  </div>
                ` : `
                  <div class="row-between md-body-small">
                    <span class="text-muted">Goal weight</span>
                    <button id="btn-set-goal-inline" type="button" class="md-label-medium text-primary" style="text-decoration: underline;">Set goal</button>
                  </div>
                `}
                <div class="row-between md-body-small">
                  <span class="text-muted">Last logged</span>
                  <span class="tabular-nums">${formatShortDate(latestWeight.date)}</span>
                </div>
              </div>
            ` : `
              <p class="md-body-medium text-muted" style="margin: 0;">Log your weight in kg to track a smoothed 7-day trend line against your target.</p>
            `}
          </div>

          <button data-goto="progress" type="button" class="md-btn md-btn-tonal md-btn-full md-state-layer has-icon">
            <span class="material-symbols-rounded">bar_chart</span>
            <span>View All Charts</span>
          </button>
        </div>
      </section>

      <!-- Weekly Sets per Exercise Card -->
      <section class="md-card md-card-outlined section-stack">
        <div class="row-between">
          <div>
            <h2 class="md-title-medium" style="margin: 0;">Weekly Sets per Exercise</h2>
            <p class="md-body-small text-muted tabular-nums" style="margin: 2px 0 0;">${formatShortDate(mondayStr)} – ${formatShortDate(week.sundayStr)} · ${week.totalWeeklySets} total sets</p>
          </div>
          <button data-goto="gym" type="button" class="md-btn md-btn-text md-state-layer">Record Sets</button>
        </div>

        <div class="weekly-sets-grid">
          ${weeklyBreakdown.map(item => {
            const pct = Math.min(100, (item.sets / maxWeekSets) * 100);
            return `
              <div class="section-stack" style="gap: 6px;">
                <div class="row-between md-body-small">
                  <span class="md-title-small">${escHtml(item.name)}</span>
                  <span class="md-label-medium tabular-nums ${item.sets > 0 ? 'text-primary' : 'text-muted'}">${item.sets} set${item.sets === 1 ? '' : 's'}</span>
                </div>
                <div class="md-linear-progress">
                  <div class="md-linear-progress-bar" style="width: ${pct}%;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;

    document.getElementById('btn-overview-gym')?.addEventListener('click', () => {
      gymSelectedDate = toLocalDateStr();
      gymWeekMonday = getMondayStr(gymSelectedDate);
      switchTab('gym');
    });
    document.getElementById('btn-overview-badminton')?.addEventListener('click', () => {
      badmintonSelectedDate = toLocalDateStr();
      badmintonWeekMonday = getMondayStr(badmintonSelectedDate);
      switchTab('badminton');
    });
    document.getElementById('btn-overview-treadmill')?.addEventListener('click', () => {
      treadmillSelectedDate = toLocalDateStr();
      treadmillWeekMonday = getMondayStr(treadmillSelectedDate);
      switchTab('treadmill');
    });
    document.getElementById('btn-overview-weigh')?.addEventListener('click', () => openWeighModal());
    document.getElementById('btn-set-goal-inline')?.addEventListener('click', () => openSettingsModal());
    main.querySelectorAll('[data-goto]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.goto));
    });
  }

  // ---------- TAB 2: WEEKLY GYM SESSION ----------
  function renderGymTab() {
    const currentMonday = getMondayStr(toLocalDateStr());
    const isCurrentWeek = gymWeekMonday === currentMonday;
    const weekSunday = addDays(gymWeekMonday, 6);
    const week = getWeekSummary(gymWeekMonday);
    const dayNote = state.gymNotes[gymSelectedDate] || '';

    const main = document.getElementById('main-content');
    main.innerHTML = `
      <!-- Weekly Header & Week Controls -->
      <section class="md-card md-card-elevated section-stack">
        <div class="row-between">
          <div>
            <h2 class="md-title-large" style="margin: 0;">Gym Session</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Tap any exercise card to log sets and weight for the week.</p>
          </div>
          <span class="md-badge ${week.totalWeeklySets ? 'md-badge-primary' : 'md-badge-surface'} tabular-nums">
            <span class="material-symbols-rounded" style="font-size: 16px;">fitness_center</span>
            ${week.totalWeeklySets} set${week.totalWeeklySets === 1 ? '' : 's'} this week
          </span>
        </div>

        <div class="week-controls-bar">
          <div class="row-center">
            <button id="btn-gym-prev-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Previous week">
              <span class="material-symbols-rounded">chevron_left</span>
            </button>
            <span class="week-nav-pill md-label-large tabular-nums">
              ${isCurrentWeek ? 'This Week · ' : ''}${formatShortDate(gymWeekMonday)} – ${formatShortDate(weekSunday)}
            </span>
            <button id="btn-gym-next-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Next week" ${isCurrentWeek ? 'disabled' : ''}>
              <span class="material-symbols-rounded">chevron_right</span>
            </button>
          </div>

          <label class="row-center md-body-small text-muted">
            <span>Log date</span>
            <input id="gym-date-picker" type="date" value="${escHtml(gymSelectedDate)}" class="md-input md-input-compact tabular-nums" style="width: auto;" />
          </label>
        </div>
      </section>

      <!-- Exercise Cards Grid -->
      <section class="exercise-grid" aria-label="Exercises">
        ${state.exercises.map(ex => {
          const weekEntries = getLogsForExerciseInWeek(ex.name, gymWeekMonday);
          const weeklySets = weekEntries.reduce((sum, l) => sum + (Number(l.sets) || 0), 0);
          const last = getLastLogForExercise(ex.name);
          const hasWeek = weeklySets > 0;

          return `
            <button data-open-ex="${escHtml(ex.name)}" type="button" class="md-card-action md-state-layer ${hasWeek ? 'is-logged' : ''}">
              <div class="exercise-card-inner">
                <div class="row-between" style="align-items: flex-start; flex-wrap: nowrap;">
                  <div style="min-width: 0;">
                    <div class="md-title-medium">${escHtml(ex.name)}</div>
                    <div class="md-body-small text-muted tabular-nums" style="margin-top: 4px;">
                      ${last
                        ? `Last: ${last.sets} set${last.sets === 1 ? '' : 's'} @ ${last.weight > 0 ? last.weight + ' kg' : 'BW'}`
                        : `Start: ${ex.defaultSets} sets @ ${ex.defaultWeight} kg`}
                    </div>
                  </div>
                  ${hasWeek ? `
                    <span class="md-badge md-badge-primary tabular-nums">${weeklySets} set${weeklySets === 1 ? '' : 's'}</span>
                  ` : `
                    <span class="md-badge md-badge-surface">Record</span>
                  `}
                </div>

                ${hasWeek ? `
                  <div class="exercise-entry-tags">
                    ${weekEntries.map(l => `
                      <span class="entry-tag md-label-small tabular-nums">
                        ${formatDayOnly(l.date)}: <strong style="margin: 0 3px;">${l.sets}s</strong> @ ${l.weight > 0 ? l.weight + 'kg' : 'BW'}
                      </span>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            </button>
          `;
        }).join('')}
      </section>

      <!-- Session Note & Add Exercise Card -->
      <section class="md-card md-card-outlined section-stack" style="gap: 8px;">
        <details class="md-disclosure" ${dayNote ? 'open' : ''}>
          <summary class="md-label-large">
            <span class="material-symbols-rounded" style="font-size: 18px;">notes</span>
            <span>Session note for ${formatShortDate(gymSelectedDate)}</span>
          </summary>
          <div class="row-center" style="margin-top: 8px;">
            <input id="gym-day-note" type="text" maxlength="200" value="${escHtml(dayNote)}" placeholder="e.g., Good energy, moved up in weight" class="md-input md-input-compact" style="flex: 1;" />
            <button id="btn-save-gym-note" type="button" class="md-btn md-btn-tonal md-state-layer">Save</button>
          </div>
        </details>

        <hr class="md-divider" />

        <div class="row-between" style="padding-top: 4px;">
          <span class="md-body-medium text-muted">Need another exercise on your weekly board?</span>
          <button id="btn-inline-add-ex" type="button" class="md-btn md-btn-text md-state-layer has-icon">
            <span class="material-symbols-rounded">add</span>
            <span>Add Exercise</span>
          </button>
        </div>
      </section>
    `;

    document.getElementById('btn-gym-prev-wk')?.addEventListener('click', () => {
      gymWeekMonday = addDays(gymWeekMonday, -7);
      gymSelectedDate = gymWeekMonday;
      renderGymTab();
    });

    document.getElementById('btn-gym-next-wk')?.addEventListener('click', () => {
      if (gymWeekMonday >= currentMonday) return;
      gymWeekMonday = addDays(gymWeekMonday, 7);
      gymSelectedDate = gymWeekMonday === currentMonday ? toLocalDateStr() : gymWeekMonday;
      renderGymTab();
    });

    document.getElementById('gym-date-picker')?.addEventListener('change', e => {
      gymSelectedDate = e.target.value || toLocalDateStr();
      gymWeekMonday = getMondayStr(gymSelectedDate);
      renderGymTab();
    });

    main.querySelectorAll('[data-open-ex]').forEach(btn => {
      btn.addEventListener('click', () => openExerciseModal(btn.dataset.openEx));
    });

    document.getElementById('btn-save-gym-note')?.addEventListener('click', () => {
      const val = document.getElementById('gym-day-note').value.trim();
      if (val) state.gymNotes[gymSelectedDate] = val;
      else delete state.gymNotes[gymSelectedDate];
      saveState();
      showToast('Session note saved');
    });

    document.getElementById('btn-inline-add-ex')?.addEventListener('click', openAddExerciseModal);
  }

  // ---------- Exercise Modal Helpers ----------
  function syncQuickSetChips() {
    const currentSets = Number(document.getElementById('ex-sets').value) || 0;
    document.querySelectorAll('[data-quick-sets]').forEach(btn => {
      btn.classList.toggle('is-selected', Number(btn.dataset.quickSets) === currentSets);
    });
  }

  function updateModalIndicators() {
    if (!activeModalExercise) return;
    const w = Number(document.getElementById('ex-weight').value) || 0;
    const hit = isNewPRWeight(activeModalExercise, w);
    document.getElementById('modal-ex-pr-badge').classList.toggle('is-hidden', !hit);
    syncQuickSetChips();
  }

  function renderModalWeekEntries() {
    const container = document.getElementById('modal-ex-week-list');
    const doneBtn = document.getElementById('btn-done-ex');
    if (!activeModalExercise) return;
    const entries = getLogsForExerciseInWeek(activeModalExercise, gymWeekMonday);
    const totalSets = entries.reduce((sum, l) => sum + (Number(l.sets) || 0), 0);

    if (!entries.length) {
      container.innerHTML = '';
      container.classList.add('is-hidden');
      doneBtn.classList.add('is-hidden');
      return;
    }
    container.classList.remove('is-hidden');
    doneBtn.classList.remove('is-hidden');
    container.innerHTML = `
      <div class="section-stack" style="gap: 8px; padding-top: 16px; border-top: 1px solid var(--md-sys-color-outline-variant);">
        <div class="row-between">
          <span class="md-label-medium text-muted">This week (${formatShortDate(gymWeekMonday)} – ${formatShortDate(addDays(gymWeekMonday, 6))})</span>
          <span class="md-label-large text-primary tabular-nums">${totalSets} set${totalSets === 1 ? '' : 's'}</span>
        </div>
        <div class="md-card md-card-tonal md-list" style="padding: 0;">
          ${entries.map(l => `
            <div class="md-list-item" style="min-height: 56px; padding: 8px 12px;">
              <div class="md-list-text tabular-nums">
                <div class="md-body-medium"><strong>${l.sets} set${l.sets === 1 ? '' : 's'}</strong> @ ${l.weight > 0 ? l.weight + ' kg' : 'BW'}</div>
                <div class="md-body-small text-muted">${formatWeekdayShort(l.date)}</div>
              </div>
              <button data-undo-log="${escHtml(l.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Remove entry" aria-label="Remove entry">
                <span class="material-symbols-rounded">delete</span>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    container.querySelectorAll('[data-undo-log]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.gymLogs.find(l => l.id === btn.dataset.undoLog);
        state.gymLogs = state.gymLogs.filter(l => l.id !== btn.dataset.undoLog);
        saveState();
        renderModalWeekEntries();
        updateModalIndicators();
        render();
        showToast('Entry removed', removed ? 'Undo' : null, removed ? () => {
          state.gymLogs.push(removed);
          saveState();
          renderModalWeekEntries();
          updateModalIndicators();
          render();
          hideToast();
        } : null);
      });
    });
  }

  function openExerciseModal(exerciseName) {
    activeModalExercise = exerciseName;
    const exDef = state.exercises.find(e => e.name.toLowerCase() === exerciseName.toLowerCase());
    const last = getLastLogForExercise(exerciseName);
    const defaultS = last ? Number(last.sets) : Number(exDef?.defaultSets ?? 3);
    const defaultW = last ? Number(last.weight) : Number(exDef?.defaultWeight ?? 20);

    document.getElementById('modal-ex-title').textContent = exerciseName;
    document.getElementById('modal-ex-last').textContent = last
      ? `Last: ${last.sets} set${last.sets === 1 ? '' : 's'} @ ${last.weight > 0 ? last.weight + ' kg' : 'BW'} (${formatShortDate(last.date)})`
      : 'First time recording this exercise';
    document.getElementById('ex-sets').value = defaultS;
    document.getElementById('ex-weight').value = defaultW;

    updateModalIndicators();
    renderModalWeekEntries();

    document.getElementById('modal-exercise').classList.add('is-open');
  }

  function closeExerciseModal() {
    activeModalExercise = null;
    document.getElementById('modal-exercise').classList.remove('is-open');
  }

  // ---------- Add Exercise Modal Helpers ----------
  function openAddExerciseModal() {
    const nameInp = document.getElementById('modal-new-exercise-name');
    const errEl = document.getElementById('modal-add-ex-error');
    nameInp.value = '';
    nameInp.classList.remove('is-error');
    errEl.classList.add('is-hidden');
    document.getElementById('modal-new-ex-sets').value = 3;
    document.getElementById('modal-new-ex-weight').value = 20;
    document.getElementById('modal-add-exercise').classList.add('is-open');
    setTimeout(() => nameInp.focus(), 60);
  }

  function closeAddExerciseModal() {
    document.getElementById('modal-add-exercise').classList.remove('is-open');
  }

  // ---------- TAB 3: BADMINTON ----------
  function syncBadmintonModalUI() {
    const mins = Math.max(10, Number(document.getElementById('bad-duration').value) || 60);
    document.getElementById('bad-hours-readout').textContent = `${mins} mins · ${(mins / 60).toFixed(1)} hrs`;
    document.querySelectorAll('[data-quick-dur]').forEach(btn => {
      btn.classList.toggle('is-selected', Number(btn.dataset.quickDur) === mins);
    });
  }

  function openBadmintonModal(existing = null) {
    const last = [...state.badmintonSessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))[0];
    const defaultDur = existing ? Number(existing.duration) : (last ? Number(last.duration) : 90);

    document.getElementById('modal-bad-title').textContent = existing ? 'Edit Badminton Session' : 'Record Badminton';
    document.getElementById('modal-bad-sub').textContent = existing
      ? `Editing entry from ${formatWeekdayShort(existing.date)}`
      : `Week of ${formatShortDate(badmintonWeekMonday)} – ${formatShortDate(addDays(badmintonWeekMonday, 6))}`;
    document.getElementById('bad-edit-id').value = existing ? existing.id : '';
    document.getElementById('bad-duration').value = defaultDur;
    document.getElementById('bad-date').value = existing ? existing.date : badmintonSelectedDate;
    document.getElementById('bad-note').value = existing ? (existing.note || '') : '';
    document.getElementById('bad-note-details').open = Boolean(existing && existing.note);
    document.getElementById('btn-submit-bad').querySelector('span:last-child').textContent = existing ? 'Update Session' : 'Record Session';

    syncBadmintonModalUI();
    document.getElementById('modal-badminton').classList.add('is-open');
  }

  function closeBadmintonModal() {
    document.getElementById('modal-badminton').classList.remove('is-open');
  }

  function renderBadmintonTab() {
    const currentMonday = getMondayStr(toLocalDateStr());
    const isCurrentWeek = badmintonWeekMonday === currentMonday;
    const weekSunday = addDays(badmintonWeekMonday, 6);
    const week = getWeekSummary(badmintonWeekMonday);
    const weekSessions = [...week.badminton].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const pct = Math.min(100, state.settings.badmintonTarget > 0 ? (week.badmintonCount / state.settings.badmintonTarget) * 100 : (week.badmintonCount > 0 ? 100 : 0));

    const main = document.getElementById('main-content');
    main.innerHTML = `
      <!-- Weekly Header -->
      <section class="md-card md-card-elevated section-stack">
        <div class="row-between">
          <div>
            <h2 class="md-title-large" style="margin: 0;">Badminton</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Record each court session's length on a weekly basis.</p>
          </div>
          <span class="md-badge ${week.badmintonCount ? 'md-badge-tertiary' : 'md-badge-surface'} tabular-nums">
            <span class="material-symbols-rounded" style="font-size: 16px;">sports_tennis</span>
            ${week.badmintonCount} session${week.badmintonCount === 1 ? '' : 's'} · ${(week.courtMinutes / 60).toFixed(1)} hrs
          </span>
        </div>

        <div class="week-controls-bar">
          <div class="row-center">
            <button id="btn-bad-prev-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Previous week">
              <span class="material-symbols-rounded">chevron_left</span>
            </button>
            <span class="week-nav-pill md-label-large tabular-nums">
              ${isCurrentWeek ? 'This Week · ' : ''}${formatShortDate(badmintonWeekMonday)} – ${formatShortDate(weekSunday)}
            </span>
            <button id="btn-bad-next-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Next week" ${isCurrentWeek ? 'disabled' : ''}>
              <span class="material-symbols-rounded">chevron_right</span>
            </button>
          </div>

          <label class="row-center md-body-small text-muted">
            <span>Log date</span>
            <input id="bad-tab-date" type="date" value="${escHtml(badmintonSelectedDate)}" class="md-input md-input-compact tabular-nums" style="width: auto;" />
          </label>
        </div>
      </section>

      <!-- Adaptive 2-Pane Split View on Desktop -->
      <section class="split-pane-layout">
        <!-- Left Pane: Weekly Summary -->
        <div class="md-card md-card-outlined section-stack">
          <div class="kpi-grid-2">
            <div class="kpi-tile">
              <span class="md-label-medium text-muted">Weekly Sessions</span>
              <div class="row-center" style="align-items: baseline;">
                <span class="md-headline-medium text-tertiary tabular-nums">${week.badmintonCount}</span>
                <span class="md-body-small text-muted tabular-nums">/ ${state.settings.badmintonTarget}</span>
              </div>
            </div>
            <div class="kpi-tile">
              <span class="md-label-medium text-muted">Court Time</span>
              <div class="row-center" style="align-items: baseline;">
                <span class="md-headline-medium tabular-nums">${(week.courtMinutes / 60).toFixed(1)}</span>
                <span class="md-body-small text-muted tabular-nums">hrs (${week.courtMinutes}m)</span>
              </div>
            </div>
          </div>

          <div class="md-linear-progress">
            <div class="md-linear-progress-bar is-tertiary" style="width: ${pct}%;"></div>
          </div>

          <button id="btn-record-badminton" type="button" class="md-btn md-btn-tonal-tertiary md-btn-full md-state-layer has-icon">
            <span class="material-symbols-rounded">add</span>
            <span>Record Badminton Session</span>
          </button>
        </div>

        <!-- Right Pane: Sessions This Week -->
        <div class="md-card md-card-outlined section-stack" style="gap: 0; padding: 0; overflow: hidden;">
          <div class="row-between" style="padding: 16px; border-bottom: 1px solid var(--md-sys-color-outline-variant);">
            <h3 class="md-title-medium" style="margin: 0;">Sessions This Week</h3>
            <span class="md-label-medium text-muted tabular-nums">${weekSessions.length} recorded</span>
          </div>

          ${weekSessions.length ? `
            <div class="md-list">
              ${weekSessions.map(b => `
                <div class="md-list-item">
                  <div class="md-list-leading">
                    <div class="md-avatar-tonal md-avatar-tertiary" aria-hidden="true">
                      <span class="material-symbols-rounded">sports_tennis</span>
                    </div>
                    <div class="md-list-text">
                      <p class="md-body-large md-list-headline tabular-nums">
                        <strong>${b.duration} mins</strong>
                        <span class="md-body-small text-muted">(${(b.duration / 60).toFixed(1)} hrs)</span>
                      </p>
                      <p class="md-body-medium md-list-supporting tabular-nums">
                        ${formatWeekdayShort(b.date)}${b.note ? ' · ' + escHtml(b.note) : ''}
                      </p>
                    </div>
                  </div>
                  <div class="md-list-trailing">
                    <button data-week-edit-bad="${escHtml(b.id)}" type="button" class="md-icon-btn md-state-layer" title="Edit session" aria-label="Edit session">
                      <span class="material-symbols-rounded">edit</span>
                    </button>
                    <button data-week-del-bad="${escHtml(b.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete session" aria-label="Delete session">
                      <span class="material-symbols-rounded">delete</span>
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : renderEmptyState({
            icon: 'sports_tennis',
            title: 'No court sessions yet',
            description: 'Record a badminton session for this week to track your weekly target and court hours.',
            ctaLabel: 'Record Session',
            ctaId: 'btn-empty-badminton'
          })}
        </div>
      </section>
    `;

    document.getElementById('btn-bad-prev-wk')?.addEventListener('click', () => {
      badmintonWeekMonday = addDays(badmintonWeekMonday, -7);
      badmintonSelectedDate = badmintonWeekMonday;
      renderBadmintonTab();
    });

    document.getElementById('btn-bad-next-wk')?.addEventListener('click', () => {
      if (badmintonWeekMonday >= currentMonday) return;
      badmintonWeekMonday = addDays(badmintonWeekMonday, 7);
      badmintonSelectedDate = badmintonWeekMonday === currentMonday ? toLocalDateStr() : badmintonWeekMonday;
      renderBadmintonTab();
    });

    document.getElementById('bad-tab-date')?.addEventListener('change', e => {
      badmintonSelectedDate = e.target.value || toLocalDateStr();
      badmintonWeekMonday = getMondayStr(badmintonSelectedDate);
      renderBadmintonTab();
    });

    document.getElementById('btn-record-badminton')?.addEventListener('click', () => openBadmintonModal(null));
    document.getElementById('btn-empty-badminton')?.addEventListener('click', () => openBadmintonModal(null));

    main.querySelectorAll('[data-week-edit-bad]').forEach(btn => {
      btn.addEventListener('click', () => {
        const b = state.badmintonSessions.find(x => x.id === btn.dataset.weekEditBad);
        if (b) openBadmintonModal(b);
      });
    });

    main.querySelectorAll('[data-week-del-bad]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.badmintonSessions.find(b => b.id === btn.dataset.weekDelBad);
        state.badmintonSessions = state.badmintonSessions.filter(b => b.id !== btn.dataset.weekDelBad);
        saveState();
        render();
        showToast('Deleted badminton session', removed ? 'Undo' : null, removed ? () => {
          state.badmintonSessions.push(removed);
          saveState();
          render();
          hideToast();
        } : null);
      });
    });
  }

  // ---------- TAB 4: TREADMILL ----------
  function syncTreadmillModalUI() {
    const mins = Math.max(5, Number(document.getElementById('tm-duration').value) || 30);
    document.getElementById('tm-mins-readout').textContent = `${mins} mins`;
    document.querySelectorAll('[data-tm-dur]').forEach(btn => {
      btn.classList.toggle('is-selected', Number(btn.dataset.tmDur) === mins);
    });
  }

  function openTreadmillModal(existing = null) {
    const last = [...state.treadmillSessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))[0];
    const defaultDur = existing ? Number(existing.duration) : (last ? Number(last.duration) : 30);

    document.getElementById('modal-tm-title').textContent = existing ? 'Edit Treadmill Session' : 'Record Treadmill';
    document.getElementById('modal-tm-sub').textContent = existing
      ? `Editing entry from ${formatWeekdayShort(existing.date)}`
      : `Week of ${formatShortDate(treadmillWeekMonday)} – ${formatShortDate(addDays(treadmillWeekMonday, 6))}`;
    document.getElementById('tm-edit-id').value = existing ? existing.id : '';
    document.getElementById('tm-duration').value = defaultDur;
    document.getElementById('tm-date').value = existing ? existing.date : treadmillSelectedDate;
    document.getElementById('tm-note').value = existing ? (existing.note || '') : '';
    document.getElementById('tm-note-details').open = Boolean(existing && existing.note);
    document.getElementById('btn-submit-tm').querySelector('span:last-child').textContent = existing ? 'Update Session' : 'Record Session';

    syncTreadmillModalUI();
    document.getElementById('modal-treadmill').classList.add('is-open');
  }

  function closeTreadmillModal() {
    document.getElementById('modal-treadmill').classList.remove('is-open');
  }

  function renderTreadmillTab() {
    const currentMonday = getMondayStr(toLocalDateStr());
    const isCurrentWeek = treadmillWeekMonday === currentMonday;
    const weekSunday = addDays(treadmillWeekMonday, 6);
    const week = getWeekSummary(treadmillWeekMonday);
    const weekSessions = [...week.treadmill].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const pct = Math.min(100, state.settings.treadmillTarget > 0 ? (week.treadmillCount / state.settings.treadmillTarget) * 100 : (week.treadmillCount > 0 ? 100 : 0));

    const main = document.getElementById('main-content');
    main.innerHTML = `
      <!-- Weekly Header -->
      <section class="md-card md-card-elevated section-stack">
        <div class="row-between">
          <div>
            <h2 class="md-title-large" style="margin: 0;">Treadmill</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Track your treadmill sessions and weekly cardio time.</p>
          </div>
          <span class="md-badge ${week.treadmillCount ? 'md-badge-secondary' : 'md-badge-surface'} tabular-nums">
            <span class="material-symbols-rounded" style="font-size: 16px;">directions_run</span>
            ${week.treadmillCount} session${week.treadmillCount === 1 ? '' : 's'} this week
          </span>
        </div>

        <div class="week-controls-bar">
          <div class="row-center">
            <button id="btn-tm-prev-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Previous week">
              <span class="material-symbols-rounded">chevron_left</span>
            </button>
            <span class="week-nav-pill md-label-large tabular-nums">
              ${isCurrentWeek ? 'This Week · ' : ''}${formatShortDate(treadmillWeekMonday)} – ${formatShortDate(weekSunday)}
            </span>
            <button id="btn-tm-next-wk" type="button" class="md-icon-btn md-icon-btn-outlined md-state-layer" aria-label="Next week" ${isCurrentWeek ? 'disabled' : ''}>
              <span class="material-symbols-rounded">chevron_right</span>
            </button>
          </div>

          <label class="row-center md-body-small text-muted">
            <span>Log date</span>
            <input id="tm-tab-date" type="date" value="${escHtml(treadmillSelectedDate)}" class="md-input md-input-compact tabular-nums" style="width: auto;" />
          </label>
        </div>
      </section>

      <!-- Adaptive 2-Pane Split View on Desktop -->
      <section class="split-pane-layout">
        <!-- Left Pane: Weekly Summary -->
        <div class="md-card md-card-outlined section-stack">
          <div class="kpi-grid-2">
            <div class="kpi-tile">
              <span class="md-label-medium text-muted">Weekly Sessions</span>
              <div class="row-center" style="align-items: baseline;">
                <span class="md-headline-medium text-secondary tabular-nums">${week.treadmillCount}</span>
                <span class="md-body-small text-muted tabular-nums">/ ${state.settings.treadmillTarget}</span>
              </div>
            </div>
            <div class="kpi-tile">
              <span class="md-label-medium text-muted">Weekly Time</span>
              <div class="row-center" style="align-items: baseline;">
                <span class="md-headline-medium tabular-nums">${week.treadmillMinutes}</span>
                <span class="md-body-small text-muted tabular-nums">mins (${(week.treadmillMinutes / 60).toFixed(1)} hrs)</span>
              </div>
            </div>
          </div>

          <div class="md-linear-progress">
            <div class="md-linear-progress-bar is-secondary" style="width: ${pct}%;"></div>
          </div>

          <button id="btn-record-treadmill" type="button" class="md-btn md-btn-tonal md-btn-full md-state-layer has-icon">
            <span class="material-symbols-rounded">add</span>
            <span>Record Treadmill Session</span>
          </button>
        </div>

        <!-- Right Pane: Sessions This Week -->
        <div class="md-card md-card-outlined section-stack" style="gap: 0; padding: 0; overflow: hidden;">
          <div class="row-between" style="padding: 16px; border-bottom: 1px solid var(--md-sys-color-outline-variant);">
            <h3 class="md-title-medium" style="margin: 0;">Sessions This Week</h3>
            <span class="md-label-medium text-muted tabular-nums">${weekSessions.length} recorded</span>
          </div>

          ${weekSessions.length ? `
            <div class="md-list">
              ${weekSessions.map(t => `
                <div class="md-list-item">
                  <div class="md-list-leading">
                    <div class="md-avatar-tonal md-avatar-secondary" aria-hidden="true">
                      <span class="material-symbols-rounded">directions_run</span>
                    </div>
                    <div class="md-list-text">
                      <p class="md-body-large md-list-headline tabular-nums">
                        <strong>${t.duration} mins</strong>
                        <span class="md-body-small text-muted">· Treadmill</span>
                      </p>
                      <p class="md-body-medium md-list-supporting tabular-nums">
                        ${formatWeekdayShort(t.date)}${t.note ? ' · ' + escHtml(t.note) : ''}
                      </p>
                    </div>
                  </div>
                  <div class="md-list-trailing">
                    <button data-week-edit-tm="${escHtml(t.id)}" type="button" class="md-icon-btn md-state-layer" title="Edit session" aria-label="Edit session">
                      <span class="material-symbols-rounded">edit</span>
                    </button>
                    <button data-week-del-tm="${escHtml(t.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete session" aria-label="Delete session">
                      <span class="material-symbols-rounded">delete</span>
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : renderEmptyState({
            icon: 'directions_run',
            title: 'No treadmill runs yet',
            description: 'Log a treadmill session for this week to track your cardio consistency.',
            ctaLabel: 'Record Session',
            ctaId: 'btn-empty-treadmill'
          })}
        </div>
      </section>
    `;

    document.getElementById('btn-tm-prev-wk')?.addEventListener('click', () => {
      treadmillWeekMonday = addDays(treadmillWeekMonday, -7);
      treadmillSelectedDate = treadmillWeekMonday;
      renderTreadmillTab();
    });

    document.getElementById('btn-tm-next-wk')?.addEventListener('click', () => {
      if (treadmillWeekMonday >= currentMonday) return;
      treadmillWeekMonday = addDays(treadmillWeekMonday, 7);
      treadmillSelectedDate = treadmillWeekMonday === currentMonday ? toLocalDateStr() : treadmillWeekMonday;
      renderTreadmillTab();
    });

    document.getElementById('tm-tab-date')?.addEventListener('change', e => {
      treadmillSelectedDate = e.target.value || toLocalDateStr();
      treadmillWeekMonday = getMondayStr(treadmillSelectedDate);
      renderTreadmillTab();
    });

    document.getElementById('btn-record-treadmill')?.addEventListener('click', () => openTreadmillModal(null));
    document.getElementById('btn-empty-treadmill')?.addEventListener('click', () => openTreadmillModal(null));

    main.querySelectorAll('[data-week-edit-tm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = state.treadmillSessions.find(x => x.id === btn.dataset.weekEditTm);
        if (t) openTreadmillModal(t);
      });
    });

    main.querySelectorAll('[data-week-del-tm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.treadmillSessions.find(t => t.id === btn.dataset.weekDelTm);
        state.treadmillSessions = state.treadmillSessions.filter(t => t.id !== btn.dataset.weekDelTm);
        saveState();
        render();
        showToast('Deleted treadmill session', removed ? 'Undo' : null, removed ? () => {
          state.treadmillSessions.push(removed);
          saveState();
          render();
          hideToast();
        } : null);
      });
    });
  }

  // ---------- M3 SVG CHARTS (Zero hardcoded colors — strictly --md-sys-color-*) ----------
  function buildWeeklyBarChartSVG({ weeks, color = 'var(--md-sys-color-primary)', unit = 'sets', emptyMsg = 'No weekly data yet' }) {
    if (!weeks.some(w => w.value > 0)) {
      return `
        <div class="md-card md-card-tonal" style="text-align: center; padding: 36px 16px;">
          <p class="md-body-medium text-muted" style="margin: 0;">${escHtml(emptyMsg)}</p>
        </div>
      `;
    }

    const W = 640;
    const H = 220;
    const pad = { top: 24, right: 20, bottom: 32, left: 44 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxVal = Math.max(6, Math.ceil(Math.max(...weeks.map(w => w.value)) * 1.25));
    const slotW = plotW / weeks.length;
    const barW = Math.min(40, slotW * 0.5);

    let gridSvg = '';
    for (let t = 0; t <= 4; t++) {
      const v = (maxVal * t) / 4;
      const y = pad.top + plotH - (v / maxVal) * plotH;
      gridSvg += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--md-sys-color-outline-variant)" stroke-width="1"/>
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--md-sys-color-on-surface-variant)" class="tabular-nums">${Math.round(v)}</text>
      `;
    }

    const barsSvg = weeks.map((w, i) => {
      const cx = pad.left + slotW * i + slotW / 2;
      const h = (w.value / maxVal) * plotH;
      const y = pad.top + plotH - h;
      const tip = `Week of ${w.label}: ${w.value} ${unit}${w.extra ? ' (' + w.extra + ')' : ''}`;
      return `
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="6" fill="${color}" opacity="0.88">
          <title>${escHtml(tip)}</title>
        </rect>
        ${w.value > 0 ? `<text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="500" fill="var(--md-sys-color-on-surface)" class="tabular-nums">${w.value}</text>` : ''}
        <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--md-sys-color-on-surface-variant)">${escHtml(w.label)}</text>
      `;
    }).join('');

    return `
      <div class="chart-container">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Weekly ${escHtml(unit)} bar chart">
          ${gridSvg}
          ${barsSvg}
        </svg>
      </div>
    `;
  }

  function buildLineChartSVG({ points, secondaryPoints = null, goalLine = null, color, secondaryColor = null, unit = 'kg', emptyMsg = 'No data yet' }) {
    if (!points.length) {
      return `
        <div class="md-card md-card-tonal" style="text-align: center; padding: 36px 16px;">
          <p class="md-body-medium text-muted" style="margin: 0;">${escHtml(emptyMsg)}</p>
        </div>
      `;
    }

    const W = 640;
    const H = 220;
    const pad = { top: 20, right: 20, bottom: 32, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allVals = points.map(p => p.y);
    if (secondaryPoints) secondaryPoints.forEach(p => allVals.push(p.y));
    if (goalLine !== null && !isNaN(goalLine)) allVals.push(goalLine);

    let minY = Math.min(...allVals);
    let maxY = Math.max(...allVals);
    if (minY === maxY) {
      minY = Math.max(0, minY - 2);
      maxY = maxY + 2;
    } else {
      const span = maxY - minY;
      minY = Math.max(0, minY - span * 0.16);
      maxY = maxY + span * 0.16;
    }

    const xAt = (i) => points.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (points.length - 1)) * plotW;
    const yAt = (v) => pad.top + plotH - ((v - minY) / (maxY - minY)) * plotH;

    const yTicks = 4;
    let gridSvg = '';
    for (let t = 0; t <= yTicks; t++) {
      const v = minY + ((maxY - minY) * t) / yTicks;
      const y = yAt(v);
      gridSvg += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--md-sys-color-outline-variant)" stroke-width="1"/>
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--md-sys-color-on-surface-variant)" class="tabular-nums">${v.toFixed(1).replace(/\.0$/, '')}</text>
      `;
    }

    const maxLabels = Math.min(5, points.length);
    const labelIndices = new Set();
    for (let k = 0; k < maxLabels; k++) {
      labelIndices.add(Math.round((k * (points.length - 1)) / Math.max(1, maxLabels - 1)));
    }
    let xLabelSvg = '';
    labelIndices.forEach(idx => {
      const x = xAt(idx);
      xLabelSvg += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--md-sys-color-on-surface-variant)">${escHtml(points[idx].label)}</text>`;
    });

    let goalSvg = '';
    if (goalLine !== null && !isNaN(goalLine)) {
      const gy = yAt(goalLine);
      goalSvg = `
        <line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="var(--md-sys-color-tertiary)" stroke-width="1.5" stroke-dasharray="5 5"/>
        <text x="${W - pad.right - 4}" y="${(gy - 6).toFixed(1)}" text-anchor="end" font-size="12" font-weight="500" fill="var(--md-sys-color-tertiary)">Goal ${goalLine} ${unit}</text>
      `;
    }

    const primaryPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.y).toFixed(1)}`).join(' ');
    const secondaryPath = secondaryPoints
      ? secondaryPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.y).toFixed(1)}`).join(' ')
      : '';

    const areaSvg = !secondaryPoints && points.length > 1
      ? `<path d="${primaryPath} L ${xAt(points.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z" fill="${color}" opacity="0.14"/>`
      : '';

    const dotsSvg = points.map((p, i) => {
      const cx = xAt(i).toFixed(1);
      const cy = yAt(p.y).toFixed(1);
      const secVal = secondaryPoints ? ` · 7d avg: ${secondaryPoints[i].y.toFixed(1)} ${unit}` : '';
      const tip = `${p.fullDate}: ${p.y} ${unit}${p.extra ? ' (' + p.extra + ')' : ''}${secVal}`;
      return `
        <circle cx="${cx}" cy="${cy}" r="${secondaryPoints ? 3.5 : 4.5}" fill="${color}" stroke="var(--md-sys-color-surface)" stroke-width="1.8">
          <title>${escHtml(tip)}</title>
        </circle>
      `;
    }).join('');

    return `
      <div class="chart-container">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Trend line chart">
          ${gridSvg}
          ${goalSvg}
          ${areaSvg}
          ${!secondaryPoints && points.length > 1 ? `<path d="${primaryPath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
          ${secondaryPoints && secondaryPoints.length > 1 ? `<path d="${secondaryPath}" fill="none" stroke="${secondaryColor}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
          ${dotsSvg}
          ${xLabelSvg}
        </svg>
      </div>
    `;
  }

  function buildBadmintonChartSVG(weeks) {
    if (!weeks.some(w => w.hours > 0)) {
      return `
        <div class="md-card md-card-tonal" style="text-align: center; padding: 36px 16px;">
          <p class="md-body-medium text-muted" style="margin: 0;">Record badminton sessions to see your weekly court hours.</p>
        </div>
      `;
    }

    const W = 640;
    const H = 220;
    const pad = { top: 24, right: 20, bottom: 32, left: 44 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxHours = Math.max(3, Math.ceil(Math.max(...weeks.map(w => w.hours)) * 1.25));
    const slotW = plotW / weeks.length;
    const barW = Math.min(40, slotW * 0.5);

    let gridSvg = '';
    for (let t = 0; t <= 4; t++) {
      const hr = (maxHours * t) / 4;
      const y = pad.top + plotH - (hr / maxHours) * plotH;
      gridSvg += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--md-sys-color-outline-variant)" stroke-width="1"/>
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--md-sys-color-on-surface-variant)" class="tabular-nums">${hr.toFixed(1).replace(/\.0$/, '')}h</text>
      `;
    }

    const barsSvg = weeks.map((w, i) => {
      const cx = pad.left + slotW * i + slotW / 2;
      const h = (w.hours / maxHours) * plotH;
      const y = pad.top + plotH - h;
      const tip = `Week of ${w.label}: ${w.hours.toFixed(1)} hrs (${w.count} session${w.count === 1 ? '' : 's'})`;
      return `
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="6" fill="var(--md-sys-color-tertiary)" opacity="0.88">
          <title>${escHtml(tip)}</title>
        </rect>
        ${w.hours > 0 ? `<text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="500" fill="var(--md-sys-color-on-surface)" class="tabular-nums">${w.hours.toFixed(1)}h</text>` : ''}
        <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--md-sys-color-on-surface-variant)">${escHtml(w.label)}</text>
      `;
    }).join('');

    return `
      <div class="chart-container">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Badminton weekly court hours bar chart">
          ${gridSvg}
          ${barsSvg}
        </svg>
      </div>
    `;
  }

  // ---------- TAB 5: PROGRESS CHARTS ----------
  function renderProgressTab() {
    const exNames = getAllExerciseNames();
    if (!selectedProgressExercise || !exNames.includes(selectedProgressExercise)) {
      selectedProgressExercise = exNames.find(n => getExerciseBest(n).totalSetsAllTime > 0) || exNames[0] || '';
    }

    const thisMon = getMondayStr(toLocalDateStr());

    // 1. Selected exercise: Last 6 weeks of sets + weight progression
    const exWeeks = [];
    for (let i = 5; i >= 0; i--) {
      const mon = addDays(thisMon, -7 * i);
      const logs = getLogsForExerciseInWeek(selectedProgressExercise, mon);
      const totalSets = logs.reduce((s, l) => s + (Number(l.sets) || 0), 0);
      const maxW = logs.length ? Math.max(...logs.map(l => Number(l.weight) || 0)) : 0;
      exWeeks.push({
        label: formatShortDate(mon),
        value: totalSets,
        extra: maxW > 0 ? `top ${maxW} kg` : ''
      });
    }

    const exKey = selectedProgressExercise.toLowerCase();
    const byDateWeight = new Map();
    for (const l of state.gymLogs) {
      if (l.exercise.trim().toLowerCase() !== exKey) continue;
      const w = Number(l.weight) || 0;
      const s = Number(l.sets) || 0;
      const cur = byDateWeight.get(l.date);
      if (!cur) byDateWeight.set(l.date, { date: l.date, weight: w, sets: s });
      else {
        cur.sets += s;
        if (w > cur.weight) cur.weight = w;
      }
    }
    const weightPoints = Array.from(byDateWeight.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(e => ({
        label: formatShortDate(e.date),
        fullDate: formatWeekdayShort(e.date),
        y: e.weight,
        extra: `${e.sets} set${e.sets === 1 ? '' : 's'}`
      }));

    const exBest = selectedProgressExercise ? getExerciseBest(selectedProgressExercise) : null;
    const thisWeekExSets = selectedProgressExercise ? getWeeklySetsForExercise(selectedProgressExercise, thisMon) : 0;

    // 2. Total Weekly Gym Sets (6 weeks)
    const totalGymWeeks = [];
    for (let i = 5; i >= 0; i--) {
      const mon = addDays(thisMon, -7 * i);
      const sum = getWeekSummary(mon);
      totalGymWeeks.push({
        label: formatShortDate(mon),
        value: sum.totalWeeklySets,
        extra: `${sum.gymCount} session${sum.gymCount === 1 ? '' : 's'}`
      });
    }

    // 3. Body weight series
    const weightSeries = getWeightSeries();
    const latestW = weightSeries[weightSeries.length - 1] || null;
    const firstW = weightSeries[0] || null;
    const wDelta = latestW && firstW && weightSeries.length > 1
      ? Math.round((latestW.avg7 - firstW.avg7) * 10) / 10
      : null;

    const weightRawPoints = weightSeries.map(w => ({
      label: formatShortDate(w.date),
      fullDate: formatWeekdayShort(w.date),
      y: w.weight
    }));
    const weightAvgPoints = weightSeries.map(w => ({
      label: formatShortDate(w.date),
      fullDate: formatWeekdayShort(w.date),
      y: w.avg7
    }));

    // 4. Badminton last 6 weeks
    const badWeeks = [];
    for (let i = 5; i >= 0; i--) {
      const mon = addDays(thisMon, -7 * i);
      const sum = getWeekSummary(mon);
      badWeeks.push({
        label: formatShortDate(mon),
        hours: Math.round((sum.courtMinutes / 60) * 10) / 10,
        count: sum.badmintonCount
      });
    }
    const totalBad = state.badmintonSessions.length;
    const totalBadMins = state.badmintonSessions.reduce((acc, b) => acc + (Number(b.duration) || 0), 0);
    const avgBadMins = totalBad ? Math.round(totalBadMins / totalBad) : 0;
    const thisWeekBad = badWeeks[badWeeks.length - 1];

    // 5. Treadmill last 6 weeks
    const tmWeeks = [];
    for (let i = 5; i >= 0; i--) {
      const mon = addDays(thisMon, -7 * i);
      const sum = getWeekSummary(mon);
      tmWeeks.push({
        label: formatShortDate(mon),
        value: sum.treadmillCount,
        extra: sum.treadmillMinutes > 0 ? `${sum.treadmillMinutes} mins` : ''
      });
    }
    const totalTm = state.treadmillSessions.length;
    const totalTmMins = state.treadmillSessions.reduce((acc, t) => acc + (Number(t.duration) || 0), 0);
    const avgTmMins = totalTm ? Math.round(totalTmMins / totalTm) : 0;
    const thisWeekTm = tmWeeks[tmWeeks.length - 1];

    const main = document.getElementById('main-content');
    main.innerHTML = `
      ${renderMobileStatsSwitcher()}

      <div class="charts-grid">
        <!-- 1. Exercise Weekly Tracking (Full Width on Desktop) -->
        <section class="md-card md-card-elevated chart-card-wide section-stack">
          <div class="row-between">
            <div>
              <h2 class="md-title-large" style="margin: 0;">Exercise Weekly Tracking</h2>
              <p class="md-body-small text-muted" style="margin: 4px 0 0;">Track weekly sets completed or weight progression per exercise.</p>
            </div>
            <div class="row-center" style="flex-wrap: wrap;">
              <div class="md-select-wrap">
                <select id="prog-ex-select" class="md-select" aria-label="Select exercise">
                  ${exNames.map(n => `<option value="${escHtml(n)}" ${n === selectedProgressExercise ? 'selected' : ''}>${escHtml(n)}</option>`).join('')}
                </select>
                <span class="material-symbols-rounded md-select-chevron" aria-hidden="true">arrow_drop_down</span>
              </div>
              <div class="md-segmented">
                <button data-ex-mode="sets" type="button" class="md-segmented-btn md-state-layer ${exerciseChartMode === 'sets' ? 'is-selected' : ''}">
                  ${exerciseChartMode === 'sets' ? '<span class="material-symbols-rounded">check</span>' : ''}
                  <span>Weekly Sets</span>
                </button>
                <button data-ex-mode="weight" type="button" class="md-segmented-btn md-state-layer ${exerciseChartMode === 'weight' ? 'is-selected' : ''}">
                  ${exerciseChartMode === 'weight' ? '<span class="material-symbols-rounded">check</span>' : ''}
                  <span>Weight (kg)</span>
                </button>
              </div>
            </div>
          </div>

          ${exBest && exBest.totalSetsAllTime > 0 ? `
            <div class="md-chip-row">
              <span class="md-badge md-badge-primary tabular-nums">This Week: ${thisWeekExSets} sets</span>
              <span class="md-badge md-badge-tertiary tabular-nums">Best Weight: ${exBest.bestWeight > 0 ? exBest.bestWeight + ' kg' : 'BW'}</span>
              <span class="md-badge md-badge-surface tabular-nums">All-time: ${exBest.totalSetsAllTime} sets</span>
            </div>
          ` : ''}

          ${exerciseChartMode === 'sets'
            ? buildWeeklyBarChartSVG({
                weeks: exWeeks,
                color: 'var(--md-sys-color-primary)',
                unit: 'sets',
                emptyMsg: `No sets recorded yet for ${selectedProgressExercise || 'this exercise'}.`
              })
            : buildLineChartSVG({
                points: weightPoints,
                color: 'var(--md-sys-color-primary)',
                unit: 'kg',
                emptyMsg: `No weights recorded yet for ${selectedProgressExercise || 'this exercise'}.`
              })
          }
        </section>

        <!-- 2. Total Weekly Gym Volume -->
        <section class="md-card md-card-outlined section-stack">
          <div>
            <h2 class="md-title-medium" style="margin: 0;">Total Weekly Gym Sets</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Combined sets across all exercises over the last 6 weeks.</p>
          </div>
          ${buildWeeklyBarChartSVG({
            weeks: totalGymWeeks,
            color: 'var(--md-sys-color-primary)',
            unit: 'sets',
            emptyMsg: 'Record gym sets to see your total weekly volume trend.'
          })}
        </section>

        <!-- 3. Body Weight Trend -->
        <section class="md-card md-card-outlined section-stack">
          <div class="row-between">
            <div>
              <h2 class="md-title-medium" style="margin: 0;">Body Weight &amp; 7-Day Trend</h2>
              <p class="md-body-small text-muted" style="margin: 4px 0 0;">Dots show daily weigh-ins; smooth line tracks 7-day average.</p>
            </div>
            <button id="btn-prog-weigh" type="button" class="md-btn md-btn-tonal md-state-layer has-icon">
              <span class="material-symbols-rounded">add</span>
              <span>Weigh-in</span>
            </button>
          </div>

          ${latestW ? `
            <div class="md-chip-row">
              <span class="md-badge md-badge-surface tabular-nums">Latest: ${latestW.weight.toFixed(1)} kg</span>
              <span class="md-badge md-badge-tertiary tabular-nums">7d Avg: ${latestW.avg7.toFixed(1)} kg</span>
              ${wDelta !== null ? `<span class="md-badge ${wDelta <= 0 ? 'md-badge-tertiary' : 'md-badge-primary'} tabular-nums">Trend: ${wDelta > 0 ? '+' : ''}${wDelta.toFixed(1)} kg</span>` : ''}
              ${state.settings.goalWeight ? `<span class="md-badge md-badge-secondary tabular-nums">Goal: ${state.settings.goalWeight} kg</span>` : ''}
            </div>
          ` : ''}

          ${buildLineChartSVG({
            points: weightRawPoints,
            secondaryPoints: weightAvgPoints,
            goalLine: state.settings.goalWeight ? Number(state.settings.goalWeight) : null,
            color: 'var(--md-sys-color-outline)',
            secondaryColor: 'var(--md-sys-color-primary)',
            unit: 'kg',
            emptyMsg: 'Log your first weigh-in to see your 7-day moving average chart.'
          })}
        </section>

        <!-- 4. Badminton Weekly Court Time -->
        <section class="md-card md-card-outlined section-stack">
          <div>
            <h2 class="md-title-medium" style="margin: 0;">Badminton Weekly Court Time</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Total hours played per week over the last 6 weeks.</p>
          </div>

          ${totalBad > 0 ? `
            <div class="md-chip-row">
              <span class="md-badge md-badge-tertiary tabular-nums">This Week: ${thisWeekBad.hours.toFixed(1)} hrs (${thisWeekBad.count})</span>
              <span class="md-badge md-badge-surface tabular-nums">Avg: ${avgBadMins} mins</span>
              <span class="md-badge md-badge-surface tabular-nums">All-time: ${totalBad}</span>
            </div>
          ` : ''}

          ${buildBadmintonChartSVG(badWeeks)}
        </section>

        <!-- 5. Treadmill Weekly Sessions -->
        <section class="md-card md-card-outlined section-stack">
          <div>
            <h2 class="md-title-medium" style="margin: 0;">Treadmill Weekly Sessions</h2>
            <p class="md-body-small text-muted" style="margin: 4px 0 0;">Sessions completed per week over the last 6 weeks.</p>
          </div>

          ${totalTm > 0 ? `
            <div class="md-chip-row">
              <span class="md-badge md-badge-secondary tabular-nums">This Week: ${thisWeekTm.value} session${thisWeekTm.value === 1 ? '' : 's'}</span>
              <span class="md-badge md-badge-surface tabular-nums">Avg: ${avgTmMins} mins</span>
              <span class="md-badge md-badge-surface tabular-nums">All-time: ${totalTm}</span>
            </div>
          ` : ''}

          ${buildWeeklyBarChartSVG({
            weeks: tmWeeks,
            color: 'var(--md-sys-color-secondary)',
            unit: 'sessions',
            emptyMsg: 'Record treadmill sessions to see your weekly session count.'
          })}
        </section>
      </div>
    `;

    wireMobileStatsSwitcher(main);

    document.getElementById('prog-ex-select')?.addEventListener('change', e => {
      selectedProgressExercise = e.target.value;
      renderProgressTab();
    });
    main.querySelectorAll('[data-ex-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        exerciseChartMode = btn.dataset.exMode;
        renderProgressTab();
      });
    });
    document.getElementById('btn-prog-weigh')?.addEventListener('click', () => openWeighModal());
  }

  // ---------- TAB 6: ACTIVITY HISTORY ----------
  function renderHistoryTab() {
    const gymDates = getGymSessionDates();
    const items = [];
    if (historyFilter === 'all' || historyFilter === 'gym') {
      gymDates.forEach(date => {
        const logs = getLogsForDate(date);
        const maxTs = Math.max(...logs.map(l => l.createdAt || 0));
        items.push({ kind: 'gym', date, createdAt: maxTs, logs, note: state.gymNotes[date] || '' });
      });
    }
    if (historyFilter === 'all' || historyFilter === 'badminton') {
      state.badmintonSessions.forEach(b => items.push({ kind: 'badminton', date: b.date, createdAt: b.createdAt || 0, data: b }));
    }
    if (historyFilter === 'all' || historyFilter === 'treadmill') {
      state.treadmillSessions.forEach(t => items.push({ kind: 'treadmill', date: t.date, createdAt: t.createdAt || 0, data: t }));
    }
    if (historyFilter === 'all' || historyFilter === 'weight') {
      state.weightLogs.forEach(w => items.push({ kind: 'weight', date: w.date, createdAt: w.createdAt || 0, data: w }));
    }

    items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    const filters = [
      { id: 'all', label: 'All' },
      { id: 'gym', label: `Gym (${gymDates.length})` },
      { id: 'badminton', label: `Badminton (${state.badmintonSessions.length})` },
      { id: 'treadmill', label: `Treadmill (${state.treadmillSessions.length})` },
      { id: 'weight', label: `Weight (${state.weightLogs.length})` }
    ];

    const main = document.getElementById('main-content');
    main.innerHTML = `
      ${renderMobileStatsSwitcher()}

      <section class="section-stack">
        <div class="row-between">
          <h2 class="md-title-large" style="margin: 0;">Activity History</h2>
          <div class="md-chip-row" role="group" aria-label="Filter history">
            ${filters.map(f => {
              const active = historyFilter === f.id;
              return `
                <button data-hist-filter="${f.id}" type="button" class="md-chip md-state-layer ${active ? 'is-selected' : ''}" aria-pressed="${active}">
                  ${active ? '<span class="material-symbols-rounded">check</span>' : ''}
                  <span>${escHtml(f.label)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        ${items.length ? `
          <div class="section-stack" style="gap: 12px;">
            ${items.map(item => {
              if (item.kind === 'gym') {
                const totalSets = item.logs.reduce((s, l) => s + (Number(l.sets) || 0), 0);
                const grouped = new Map();
                item.logs.forEach(l => {
                  const cur = grouped.get(l.exercise);
                  if (!cur) grouped.set(l.exercise, { sets: Number(l.sets) || 0, maxW: Number(l.weight) || 0 });
                  else {
                    cur.sets += Number(l.sets) || 0;
                    if ((Number(l.weight) || 0) > cur.maxW) cur.maxW = Number(l.weight) || 0;
                  }
                });
                const chips = Array.from(grouped.entries()).map(([name, info]) => `
                  <span class="entry-tag md-label-small tabular-nums">
                    ${escHtml(name)}: <strong style="margin: 0 3px;">${info.sets} set${info.sets === 1 ? '' : 's'}</strong> @ ${info.maxW > 0 ? info.maxW + ' kg' : 'BW'}
                  </span>
                `).join('');

                return `
                  <article class="md-card md-card-outlined section-stack" style="gap: 12px;">
                    <div class="row-between" style="flex-wrap: nowrap; align-items: flex-start;">
                      <div class="md-list-leading">
                        <div class="md-avatar-tonal md-avatar-primary" aria-hidden="true">
                          <span class="material-symbols-rounded">fitness_center</span>
                        </div>
                        <div class="md-list-text">
                          <h3 class="md-title-medium md-list-headline">Gym Session</h3>
                          <p class="md-body-small text-muted md-list-supporting tabular-nums">${formatWeekdayShort(item.date)} · ${grouped.size} exercise${grouped.size === 1 ? '' : 's'} · ${totalSets} set${totalSets === 1 ? '' : 's'}</p>
                        </div>
                      </div>
                      <div class="md-list-trailing">
                        <button data-edit-gym-date="${escHtml(item.date)}" type="button" class="md-btn md-btn-tonal md-state-layer">Open</button>
                        <button data-del-gym-date="${escHtml(item.date)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete gym session" aria-label="Delete gym session">
                          <span class="material-symbols-rounded">delete</span>
                        </button>
                      </div>
                    </div>
                    <div class="md-chip-row">${chips}</div>
                    ${item.note ? `<p class="md-body-small text-muted" style="margin: 0; font-style: italic;">“${escHtml(item.note)}”</p>` : ''}
                  </article>
                `;
              }
              if (item.kind === 'badminton') {
                const b = item.data;
                return `
                  <article class="md-card md-card-outlined" style="padding: 0; overflow: hidden;">
                    <div class="md-list-item" style="border: none;">
                      <div class="md-list-leading">
                        <div class="md-avatar-tonal md-avatar-tertiary" aria-hidden="true">
                          <span class="material-symbols-rounded">sports_tennis</span>
                        </div>
                        <div class="md-list-text">
                          <p class="md-body-large md-list-headline tabular-nums">
                            <strong>${b.duration} mins</strong>
                            <span class="md-body-small text-muted">(${(b.duration / 60).toFixed(1)} hrs) · Badminton</span>
                          </p>
                          <p class="md-body-medium md-list-supporting tabular-nums">${formatWeekdayShort(b.date)}${b.note ? ' · ' + escHtml(b.note) : ''}</p>
                        </div>
                      </div>
                      <div class="md-list-trailing">
                        <button data-edit-bad="${escHtml(b.id)}" type="button" class="md-icon-btn md-state-layer" title="Edit session" aria-label="Edit session">
                          <span class="material-symbols-rounded">edit</span>
                        </button>
                        <button data-del-bad="${escHtml(b.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete session" aria-label="Delete session">
                          <span class="material-symbols-rounded">delete</span>
                        </button>
                      </div>
                    </div>
                  </article>
                `;
              }
              if (item.kind === 'treadmill') {
                const t = item.data;
                return `
                  <article class="md-card md-card-outlined" style="padding: 0; overflow: hidden;">
                    <div class="md-list-item" style="border: none;">
                      <div class="md-list-leading">
                        <div class="md-avatar-tonal md-avatar-secondary" aria-hidden="true">
                          <span class="material-symbols-rounded">directions_run</span>
                        </div>
                        <div class="md-list-text">
                          <p class="md-body-large md-list-headline tabular-nums">
                            <strong>${t.duration} mins</strong>
                            <span class="md-body-small text-muted">· Treadmill</span>
                          </p>
                          <p class="md-body-medium md-list-supporting tabular-nums">${formatWeekdayShort(t.date)}${t.note ? ' · ' + escHtml(t.note) : ''}</p>
                        </div>
                      </div>
                      <div class="md-list-trailing">
                        <button data-edit-tm="${escHtml(t.id)}" type="button" class="md-icon-btn md-state-layer" title="Edit session" aria-label="Edit session">
                          <span class="material-symbols-rounded">edit</span>
                        </button>
                        <button data-del-tm="${escHtml(t.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete session" aria-label="Delete session">
                          <span class="material-symbols-rounded">delete</span>
                        </button>
                      </div>
                    </div>
                  </article>
                `;
              }
              const w = item.data;
              return `
                <article class="md-card md-card-outlined" style="padding: 0; overflow: hidden;">
                  <div class="md-list-item" style="border: none;">
                    <div class="md-list-leading">
                      <div class="md-avatar-tonal md-avatar-tertiary" aria-hidden="true">
                        <span class="material-symbols-rounded">monitor_weight</span>
                      </div>
                      <div class="md-list-text">
                        <p class="md-body-large md-list-headline tabular-nums">
                          <strong>${Number(w.weight).toFixed(1)} kg</strong>
                          <span class="md-body-small text-muted">· Weigh-in</span>
                        </p>
                        <p class="md-body-medium md-list-supporting tabular-nums">${formatWeekdayShort(w.date)}${w.note ? ' · ' + escHtml(w.note) : ''}</p>
                      </div>
                    </div>
                    <div class="md-list-trailing">
                      <button data-edit-wt="${escHtml(w.id)}" type="button" class="md-icon-btn md-state-layer" title="Edit weigh-in" aria-label="Edit weigh-in">
                        <span class="material-symbols-rounded">edit</span>
                      </button>
                      <button data-del-wt="${escHtml(w.id)}" type="button" class="md-icon-btn md-icon-btn-danger md-state-layer" title="Delete weigh-in" aria-label="Delete weigh-in">
                        <span class="material-symbols-rounded">delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="md-card md-card-outlined">
            ${renderEmptyState({
              icon: 'history',
              title: historyFilter === 'all' ? 'No entries logged yet' : `No ${historyFilter} entries yet`,
              description: 'Your gym sessions, badminton court time, treadmill runs, and weigh-ins will appear here.',
              ctaLabel: historyFilter === 'all' ? 'Load Sample Data' : 'Show All Activity',
              ctaId: 'btn-history-empty-cta',
              ctaIcon: historyFilter === 'all' ? 'science' : 'filter_alt_off'
            })}
          </div>
        `}
      </section>
    `;

    wireMobileStatsSwitcher(main);

    document.getElementById('btn-history-empty-cta')?.addEventListener('click', () => {
      if (historyFilter === 'all') loadSampleData();
      else {
        historyFilter = 'all';
        renderHistoryTab();
      }
    });

    main.querySelectorAll('[data-hist-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        historyFilter = btn.dataset.histFilter;
        renderHistoryTab();
      });
    });

    main.querySelectorAll('[data-edit-gym-date]').forEach(btn => {
      btn.addEventListener('click', () => {
        gymSelectedDate = btn.dataset.editGymDate;
        gymWeekMonday = getMondayStr(gymSelectedDate);
        switchTab('gym');
      });
    });

    main.querySelectorAll('[data-del-gym-date]').forEach(btn => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.delGymDate;
        const removedLogs = state.gymLogs.filter(l => l.date === d);
        const removedNote = state.gymNotes[d];
        state.gymLogs = state.gymLogs.filter(l => l.date !== d);
        delete state.gymNotes[d];
        saveState();
        renderHistoryTab();
        showToast('Deleted gym session', 'Undo', () => {
          state.gymLogs.push(...removedLogs);
          if (removedNote) state.gymNotes[d] = removedNote;
          saveState();
          renderHistoryTab();
          hideToast();
        });
      });
    });

    main.querySelectorAll('[data-del-bad]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.badmintonSessions.find(b => b.id === btn.dataset.delBad);
        state.badmintonSessions = state.badmintonSessions.filter(b => b.id !== btn.dataset.delBad);
        saveState();
        renderHistoryTab();
        showToast('Deleted badminton session', removed ? 'Undo' : null, removed ? () => {
          state.badmintonSessions.push(removed);
          saveState();
          renderHistoryTab();
          hideToast();
        } : null);
      });
    });

    main.querySelectorAll('[data-del-tm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.treadmillSessions.find(t => t.id === btn.dataset.delTm);
        state.treadmillSessions = state.treadmillSessions.filter(t => t.id !== btn.dataset.delTm);
        saveState();
        renderHistoryTab();
        showToast('Deleted treadmill session', removed ? 'Undo' : null, removed ? () => {
          state.treadmillSessions.push(removed);
          saveState();
          renderHistoryTab();
          hideToast();
        } : null);
      });
    });

    main.querySelectorAll('[data-del-wt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const removed = state.weightLogs.find(w => w.id === btn.dataset.delWt);
        state.weightLogs = state.weightLogs.filter(w => w.id !== btn.dataset.delWt);
        saveState();
        renderHistoryTab();
        showToast('Deleted weigh-in', removed ? 'Undo' : null, removed ? () => {
          state.weightLogs.push(removed);
          saveState();
          renderHistoryTab();
          hideToast();
        } : null);
      });
    });

    main.querySelectorAll('[data-edit-bad]').forEach(btn => {
      btn.addEventListener('click', () => {
        const b = state.badmintonSessions.find(x => x.id === btn.dataset.editBad);
        if (b) openBadmintonModal(b);
      });
    });

    main.querySelectorAll('[data-edit-tm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = state.treadmillSessions.find(x => x.id === btn.dataset.editTm);
        if (t) openTreadmillModal(t);
      });
    });

    main.querySelectorAll('[data-edit-wt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = state.weightLogs.find(x => x.id === btn.dataset.editWt);
        if (w) openWeighModal(w);
      });
    });
  }

  // ---------- Modals: Weigh-in, Settings, Confirm Clear ----------
  function openWeighModal(existing = null) {
    const modal = document.getElementById('modal-weigh');
    const series = getWeightSeries();
    const latest = series[series.length - 1];

    document.getElementById('modal-weigh-title').textContent = existing ? 'Edit Weigh-in' : 'Quick Weigh-in';
    document.getElementById('weigh-edit-id').value = existing ? existing.id : '';
    const kgInput = document.getElementById('weigh-kg');
    kgInput.value = existing ? existing.weight : (latest ? latest.weight : 70.0);
    kgInput.classList.remove('is-error');
    document.getElementById('weigh-error').classList.add('is-hidden');
    document.getElementById('weigh-date').value = existing ? existing.date : toLocalDateStr();
    document.getElementById('weigh-note').value = existing ? (existing.note || '') : '';
    document.getElementById('weigh-note-details').open = Boolean(existing && existing.note);

    modal.classList.add('is-open');
  }

  function closeWeighModal() {
    document.getElementById('modal-weigh').classList.remove('is-open');
  }

  function openSettingsModal() {
    document.getElementById('set-gym-target').value = state.settings.gymTarget;
    document.getElementById('set-badminton-target').value = state.settings.badmintonTarget;
    document.getElementById('set-treadmill-target').value = state.settings.treadmillTarget;
    document.getElementById('set-goal-weight').value = state.settings.goalWeight ?? '';
    document.getElementById('switch-dark-mode').checked = getEffectiveTheme() === 'dark';
    document.getElementById('modal-settings').classList.add('is-open');
  }

  function closeSettingsModal() {
    document.getElementById('modal-settings').classList.remove('is-open');
  }

  function openConfirmClearDialog() {
    document.getElementById('modal-confirm-clear').classList.add('is-open');
  }

  function closeConfirmClearDialog() {
    document.getElementById('modal-confirm-clear').classList.remove('is-open');
  }

  // ---------- Contextual Top Bar & FAB Config ----------
  const VIEW_META = {
    overview: {
      title: 'Court & Iron',
      subtitle: 'Weekly Gym, Badminton & Treadmill',
      fabIcon: 'monitor_weight',
      fabLabel: 'Weigh-in',
      fabAction: () => openWeighModal()
    },
    gym: {
      title: 'Gym Session',
      subtitle: 'Weekly sets & weight per exercise',
      fabIcon: 'add',
      fabLabel: 'Add Exercise',
      fabAction: () => openAddExerciseModal()
    },
    badminton: {
      title: 'Badminton',
      subtitle: 'Weekly court sessions & time',
      fabIcon: 'add',
      fabLabel: 'Record Court',
      fabAction: () => openBadmintonModal(null)
    },
    treadmill: {
      title: 'Treadmill',
      subtitle: 'Weekly running & walking sessions',
      fabIcon: 'add',
      fabLabel: 'Record Run',
      fabAction: () => openTreadmillModal(null)
    },
    progress: {
      title: 'Progress',
      subtitle: '6-week volume, PRs & weight trends',
      fabIcon: 'monitor_weight',
      fabLabel: 'Weigh-in',
      fabAction: () => openWeighModal()
    },
    history: {
      title: 'History',
      subtitle: 'All recorded sessions & weigh-ins',
      fabIcon: 'monitor_weight',
      fabLabel: 'Weigh-in',
      fabAction: () => openWeighModal()
    }
  };

  function syncChromeForTab() {
    const meta = VIEW_META[activeTab] || VIEW_META.overview;
    const titleEl = document.getElementById('top-bar-title');
    const subEl = document.getElementById('top-bar-subtitle');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;

    document.querySelectorAll('[data-fab-icon]').forEach(el => { el.textContent = meta.fabIcon; });
    document.querySelectorAll('[data-fab-label]').forEach(el => { el.textContent = meta.fabLabel; });
    document.querySelectorAll('[data-fab-action]').forEach(el => {
      el.setAttribute('aria-label', meta.fabLabel);
      el.setAttribute('title', meta.fabLabel);
    });

    document.querySelectorAll('[data-tab]').forEach(btn => {
      const isMobileStats = btn.hasAttribute('data-mobile-stats-tab');
      const isActive = isMobileStats
        ? (activeTab === 'progress' || activeTab === 'history')
        : btn.dataset.tab === activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    });
  }

  // ---------- Navigation & Render ----------
  function switchTab(tab) {
    activeTab = tab;
    syncChromeForTab();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function render() {
    applyTheme();
    syncChromeForTab();
    renderDemoBanner();
    if (activeTab === 'overview') renderOverview();
    else if (activeTab === 'gym') renderGymTab();
    else if (activeTab === 'badminton') renderBadmintonTab();
    else if (activeTab === 'treadmill') renderTreadmillTab();
    else if (activeTab === 'progress') renderProgressTab();
    else if (activeTab === 'history') renderHistoryTab();
  }

  // ---------- Global Event Wire-up ----------
  // Scroll-aware Top App Bar surface transition
  const topAppBar = document.getElementById('top-app-bar');
  window.addEventListener('scroll', () => {
    if (topAppBar) topAppBar.classList.toggle('is-scrolled', window.scrollY > 4);
  }, { passive: true });

  // Navigation items (Bottom Nav, Rail, Drawer)
  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Contextual FABs (Mobile, Rail, Drawer)
  document.querySelectorAll('[data-fab-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const meta = VIEW_META[activeTab] || VIEW_META.overview;
      meta.fabAction();
    });
  });

  // Quick Weigh-in & Settings triggers (Top App Bar + Drawer footer)
  document.querySelectorAll('[data-open-weigh]').forEach(btn => {
    btn.addEventListener('click', () => openWeighModal());
  });
  document.querySelectorAll('[data-open-settings]').forEach(btn => {
    btn.addEventListener('click', openSettingsModal);
  });

  // Theme Toggle (Top App Bar button + Settings M3 Switch + OS preference sync)
  document.getElementById('btn-toggle-theme').addEventListener('click', () => {
    const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveState();
  });

  document.getElementById('switch-dark-mode').addEventListener('change', e => {
    const next = e.target.checked ? 'dark' : 'light';
    applyTheme(next);
    saveState();
  });

  if (darkMediaQuery && typeof darkMediaQuery.addEventListener === 'function') {
    darkMediaQuery.addEventListener('change', () => {
      if (!getStoredThemeOverride()) applyTheme();
    });
  }

  // Snackbar action button
  document.getElementById('toast-action').addEventListener('click', () => {
    if (typeof toastActionHandler === 'function') toastActionHandler();
  });

  // Record Exercise Sheet/Dialog events
  document.getElementById('btn-close-ex').addEventListener('click', closeExerciseModal);
  document.getElementById('btn-done-ex').addEventListener('click', closeExerciseModal);
  document.getElementById('modal-exercise').addEventListener('click', e => {
    if (e.target.id === 'modal-exercise') closeExerciseModal();
  });

  const adjustExSets = (delta) => {
    const inp = document.getElementById('ex-sets');
    inp.value = Math.max(1, Math.min(30, (Number(inp.value) || 1) + delta));
    updateModalIndicators();
  };
  const adjustExWeight = (delta) => {
    const inp = document.getElementById('ex-weight');
    inp.value = Math.max(0, Math.round((Number(inp.value || 0) + delta) * 10) / 10);
    updateModalIndicators();
  };

  document.getElementById('ex-s-dec').addEventListener('click', () => adjustExSets(-1));
  document.getElementById('ex-s-inc').addEventListener('click', () => adjustExSets(1));
  document.getElementById('ex-w-dec').addEventListener('click', () => adjustExWeight(-2.5));
  document.getElementById('ex-w-inc').addEventListener('click', () => adjustExWeight(2.5));
  document.querySelectorAll('[data-quick-sets]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('ex-sets').value = Number(btn.dataset.quickSets);
      updateModalIndicators();
    });
  });
  document.querySelectorAll('[data-weight-nudge]').forEach(btn => {
    btn.addEventListener('click', () => adjustExWeight(Number(btn.dataset.weightNudge)));
  });
  document.getElementById('ex-sets').addEventListener('input', updateModalIndicators);
  document.getElementById('ex-weight').addEventListener('input', updateModalIndicators);

  document.getElementById('form-record-ex').addEventListener('submit', e => {
    e.preventDefault();
    if (!activeModalExercise) return;
    const sets = Math.max(1, Math.min(30, Number(document.getElementById('ex-sets').value) || 1));
    const weight = Math.max(0, Math.round((Number(document.getElementById('ex-weight').value) || 0) * 10) / 10);
    const prHit = isNewPRWeight(activeModalExercise, weight);

    state.gymLogs.push({
      id: uid('gl'),
      date: gymSelectedDate,
      exercise: activeModalExercise,
      sets,
      weight,
      createdAt: Date.now()
    });
    saveState();
    renderModalWeekEntries();
    updateModalIndicators();
    render();
    showToast(prHit
      ? `Recorded ${activeModalExercise}: ${sets} set${sets === 1 ? '' : 's'} @ ${weight} kg · NEW PR!`
      : `Recorded ${activeModalExercise}: ${sets} set${sets === 1 ? '' : 's'} @ ${weight > 0 ? weight + ' kg' : 'BW'}`);
  });

  // Add Exercise Sheet/Dialog events
  document.getElementById('btn-close-add-ex').addEventListener('click', closeAddExerciseModal);
  document.getElementById('btn-cancel-add-ex').addEventListener('click', closeAddExerciseModal);
  document.getElementById('modal-add-exercise').addEventListener('click', e => {
    if (e.target.id === 'modal-add-exercise') closeAddExerciseModal();
  });

  document.getElementById('form-add-exercise').addEventListener('submit', e => {
    e.preventDefault();
    const nameInp = document.getElementById('modal-new-exercise-name');
    const errEl = document.getElementById('modal-add-ex-error');
    const name = nameInp.value.trim();

    if (!name) {
      nameInp.classList.add('is-error');
      errEl.textContent = 'Please enter an exercise name.';
      errEl.classList.remove('is-hidden');
      return;
    }
    if (state.exercises.some(ex => ex.name.toLowerCase() === name.toLowerCase())) {
      nameInp.classList.add('is-error');
      errEl.textContent = 'That exercise is already on your board.';
      errEl.classList.remove('is-hidden');
      return;
    }

    const defaultSets = Math.max(1, Math.min(20, Number(document.getElementById('modal-new-ex-sets').value) || 3));
    const defaultWeight = Math.max(0, Math.round((Number(document.getElementById('modal-new-ex-weight').value) || 20) * 10) / 10);
    state.exercises.push({ name, defaultSets, defaultWeight });
    saveState();
    closeAddExerciseModal();
    render();
    showToast(`Added "${name}" to your gym board`);
  });

  // Weigh-in Sheet/Dialog events
  document.getElementById('btn-close-weigh').addEventListener('click', closeWeighModal);
  document.getElementById('modal-weigh').addEventListener('click', e => {
    if (e.target.id === 'modal-weigh') closeWeighModal();
  });

  document.getElementById('weigh-dec').addEventListener('click', () => {
    const inp = document.getElementById('weigh-kg');
    inp.value = Math.max(25, Math.round((Number(inp.value || 70) - 0.1) * 10) / 10).toFixed(1);
    inp.classList.remove('is-error');
    document.getElementById('weigh-error').classList.add('is-hidden');
  });
  document.getElementById('weigh-inc').addEventListener('click', () => {
    const inp = document.getElementById('weigh-kg');
    inp.value = Math.min(250, Math.round((Number(inp.value || 70) + 0.1) * 10) / 10).toFixed(1);
    inp.classList.remove('is-error');
    document.getElementById('weigh-error').classList.add('is-hidden');
  });

  document.getElementById('form-weigh').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('weigh-edit-id').value;
    const kgInput = document.getElementById('weigh-kg');
    const errEl = document.getElementById('weigh-error');
    const weight = Math.round(Number(kgInput.value) * 10) / 10;
    const date = document.getElementById('weigh-date').value || toLocalDateStr();
    const note = document.getElementById('weigh-note').value.trim();

    if (!weight || isNaN(weight) || weight < 25 || weight > 250) {
      kgInput.classList.add('is-error');
      errEl.classList.remove('is-hidden');
      return;
    }

    if (editId) {
      const idx = state.weightLogs.findIndex(w => w.id === editId);
      if (idx !== -1) state.weightLogs[idx] = { ...state.weightLogs[idx], weight, date, note };
      showToast(`Updated weigh-in: ${weight.toFixed(1)} kg`);
    } else {
      state.weightLogs.push({ id: uid('wt'), weight, date, note, createdAt: Date.now() });
      showToast(`Logged ${weight.toFixed(1)} kg`);
    }
    saveState();
    closeWeighModal();
    render();
  });

  // Settings Sheet/Dialog events
  document.getElementById('btn-close-settings').addEventListener('click', closeSettingsModal);
  document.getElementById('modal-settings').addEventListener('click', e => {
    if (e.target.id === 'modal-settings') closeSettingsModal();
  });

  document.getElementById('form-settings').addEventListener('submit', e => {
    e.preventDefault();
    const parseTarget = (id, fallback) => {
      const raw = document.getElementById(id).value;
      const n = raw === '' ? fallback : Number(raw);
      return Math.max(0, Math.min(7, isNaN(n) ? fallback : n));
    };
    state.settings.gymTarget = parseTarget('set-gym-target', 3);
    state.settings.badmintonTarget = parseTarget('set-badminton-target', 2);
    state.settings.treadmillTarget = parseTarget('set-treadmill-target', 2);
    const gw = document.getElementById('set-goal-weight').value.trim();
    state.settings.goalWeight = gw ? Math.round(Number(gw) * 10) / 10 : null;
    saveState();
    closeSettingsModal();
    render();
    showToast('Weekly targets updated');
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `court-and-iron-backup-${toLocalDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded');
  });

  document.getElementById('input-import-json').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.gymLogs) || !Array.isArray(parsed.badmintonSessions)) {
          throw new Error('Invalid backup file');
        }
        const def = getDefaultState();
        state = {
          ...def,
          ...parsed,
          settings: { ...def.settings, ...(parsed.settings || {}) },
          exercises: Array.isArray(parsed.exercises) && parsed.exercises.length ? parsed.exercises : def.exercises,
          treadmillSessions: Array.isArray(parsed.treadmillSessions) ? parsed.treadmillSessions : []
        };
        saveState();
        closeSettingsModal();
        clearErrorBanner();
        render();
        showToast('Backup restored successfully');
      } catch {
        closeSettingsModal();
        showErrorBanner('Could not import backup file — please choose a valid Court & Iron JSON export.', () => openSettingsModal());
      } finally {
        setLoading(false);
      }
    };
    reader.onerror = () => {
      setLoading(false);
      showErrorBanner('Failed to read the selected file.', () => openSettingsModal());
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('btn-settings-demo').addEventListener('click', () => {
    closeSettingsModal();
    loadSampleData();
  });

  document.getElementById('btn-reset-all').addEventListener('click', () => {
    closeSettingsModal();
    openConfirmClearDialog();
  });

  // Confirm Clear All Dialog events
  document.getElementById('btn-cancel-clear').addEventListener('click', closeConfirmClearDialog);
  document.getElementById('modal-confirm-clear').addEventListener('click', e => {
    if (e.target.id === 'modal-confirm-clear') closeConfirmClearDialog();
  });
  document.getElementById('btn-confirm-clear').addEventListener('click', () => {
    closeConfirmClearDialog();
    clearAllData();
  });

  // Badminton Sheet/Dialog events
  document.getElementById('btn-close-bad').addEventListener('click', closeBadmintonModal);
  document.getElementById('modal-badminton').addEventListener('click', e => {
    if (e.target.id === 'modal-badminton') closeBadmintonModal();
  });

  const adjustBadDuration = (delta) => {
    const inp = document.getElementById('bad-duration');
    inp.value = Math.max(10, Math.min(360, (Number(inp.value) || 60) + delta));
    syncBadmintonModalUI();
  };

  document.getElementById('bad-d-dec').addEventListener('click', () => adjustBadDuration(-15));
  document.getElementById('bad-d-inc').addEventListener('click', () => adjustBadDuration(15));
  document.getElementById('bad-duration').addEventListener('input', syncBadmintonModalUI);
  document.querySelectorAll('[data-quick-dur]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('bad-duration').value = Number(btn.dataset.quickDur);
      syncBadmintonModalUI();
    });
  });

  document.getElementById('form-record-bad').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('bad-edit-id').value;
    const duration = Math.max(10, Math.min(360, Number(document.getElementById('bad-duration').value) || 60));
    const date = document.getElementById('bad-date').value || toLocalDateStr();
    const note = document.getElementById('bad-note').value.trim();

    if (editId) {
      const idx = state.badmintonSessions.findIndex(b => b.id === editId);
      if (idx !== -1) state.badmintonSessions[idx] = { ...state.badmintonSessions[idx], duration, date, note };
      showToast(`Updated session: ${duration} mins`);
    } else {
      state.badmintonSessions.push({ id: uid('bad'), duration, date, note, createdAt: Date.now() });
      badmintonSelectedDate = date;
      badmintonWeekMonday = getMondayStr(date);
      showToast(`Recorded badminton: ${duration} mins (${(duration / 60).toFixed(1)} hrs)`);
    }
    saveState();
    closeBadmintonModal();
    render();
  });

  // Treadmill Sheet/Dialog events
  document.getElementById('btn-close-tm').addEventListener('click', closeTreadmillModal);
  document.getElementById('modal-treadmill').addEventListener('click', e => {
    if (e.target.id === 'modal-treadmill') closeTreadmillModal();
  });

  const adjustTmDuration = (delta) => {
    const inp = document.getElementById('tm-duration');
    inp.value = Math.max(5, Math.min(240, (Number(inp.value) || 30) + delta));
    syncTreadmillModalUI();
  };

  document.getElementById('tm-d-dec').addEventListener('click', () => adjustTmDuration(-5));
  document.getElementById('tm-d-inc').addEventListener('click', () => adjustTmDuration(5));
  document.getElementById('tm-duration').addEventListener('input', syncTreadmillModalUI);
  document.querySelectorAll('[data-tm-dur]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('tm-duration').value = Number(btn.dataset.tmDur);
      syncTreadmillModalUI();
    });
  });

  document.getElementById('form-record-tm').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('tm-edit-id').value;
    const duration = Math.max(5, Math.min(240, Number(document.getElementById('tm-duration').value) || 30));
    const date = document.getElementById('tm-date').value || toLocalDateStr();
    const note = document.getElementById('tm-note').value.trim();

    if (editId) {
      const idx = state.treadmillSessions.findIndex(t => t.id === editId);
      if (idx !== -1) state.treadmillSessions[idx] = { ...state.treadmillSessions[idx], duration, date, note };
      showToast(`Updated treadmill session: ${duration} mins`);
    } else {
      state.treadmillSessions.push({ id: uid('tm'), duration, date, note, createdAt: Date.now() });
      treadmillSelectedDate = date;
      treadmillWeekMonday = getMondayStr(date);
      showToast(`Recorded treadmill session (${duration} mins)`);
    }
    saveState();
    closeTreadmillModal();
    render();
  });

  // Escape key closes open sheets/dialogs
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeExerciseModal();
      closeAddExerciseModal();
      closeBadmintonModal();
      closeTreadmillModal();
      closeWeighModal();
      closeSettingsModal();
      closeConfirmClearDialog();
    }
  });

  // Boot
  if (storageErrorMessage) showErrorBanner(storageErrorMessage);
  render();
})();
