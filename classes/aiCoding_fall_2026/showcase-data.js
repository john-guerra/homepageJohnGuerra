/*
 * CS 6983 Vibe Coding — project showcase data helpers.
 * Pure functions (no DOM): parse the published Google Form CSV, keep each
 * team's latest submission per project, group, search and filter.
 * Loaded as window.ShowcaseData in the browser; module.exports in Node tests.
 */
(function () {
  'use strict';

  const NAME_COLS = [1, 2, 3].map((n) => `Full Name Student ${n}`);
  const HOMEPAGE_COLS = [1, 2, 3].map((n) => `Personal homepage URL ${n}`);

  // Longest first, so "Project Name (…)" is matched before the bare "Project".
  const FIELDS = [
    'Timestamp', 'Project', 'Project Name', ...NAME_COLS, 'Github repo URL', 'Project URL',
    'Project Thumbnail URL', 'Public video URL', ...HOMEPAGE_COLS, 'Google Slides URL', 'Project Description',
  ].sort((a, b) => b.length - a.length);
  const REQUIRED = ['Project', 'Project Name', 'Full Name Student 1'];

  /** RFC-4180-ish parser: quoted fields may contain commas, quotes ("") and newlines. */
  function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else field += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else {
        field += c;
      }
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  /**
   * Map sheet headers to the field names used here, so adding a hint to a form
   * question ("Project Name (as in your README)") doesn't drop that column.
   * Exact matches win; unknown headers are kept as they are.
   */
  function canonicalHeaders(headerRow) {
    const result = headerRow.map((h) => h.trim());
    const claimed = new Set();
    const pending = [];
    FIELDS.forEach((field) => {
      const i = result.findIndex((h) => normalize(h) === normalize(field));
      if (i < 0) { pending.push(field); return; }
      claimed.add(i);
      result[i] = field;
    });
    pending.forEach((field) => {
      const target = normalize(field);
      const i = result.findIndex((h, j) => !claimed.has(j)
        && (field === 'Project' ? normalize(h).startsWith(target) : normalize(h).includes(target)));
      if (i < 0) return;
      claimed.add(i);
      result[i] = field;
    });
    return result;
  }

  /** Required columns that can't be found in the sheet's header row. */
  function missingColumns(rows) {
    const headers = rows.length ? canonicalHeaders(rows[0]) : [];
    return REQUIRED.filter((f) => !headers.includes(f));
  }

  /** Header row → objects. Drops empty rows. */
  function toRecords(rows) {
    if (!rows.length) return [];
    const headers = canonicalHeaders(rows[0]);
    return rows.slice(1)
      .map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] || '').trim()])))
      .filter((d) => d['Project Name'] || d['Full Name Student 1']);
  }

  /** Optional "Hide" column: any mark hides the row, except the values that mean "unchecked". */
  function isHidden(record) {
    const key = Object.keys(record).find((k) => normalize(k) === 'hide');
    return Boolean(key) && !['', 'false', 'no', '0'].includes(normalize(record[key]));
  }

  /** Lowercase, strip accents, collapse whitespace — used for keys, search and filters. */
  function normalize(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /** Google Forms exports "M/D/YYYY H:MM:SS"; anything else falls back to Date.parse. */
  function parseTimestamp(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || '').trim());
    if (m) {
      const [, mo, d, y, h = 0, mi = 0, sec = 0] = m;
      return new Date(+y, +mo - 1, +d, +h, +mi, +sec).getTime();
    }
    const t = Date.parse(s);
    return Number.isNaN(t) ? 0 : t;
  }

  /** Same project + same team, in any order and spelling case. Falls back to the project name if no names. */
  function teamKey(record) {
    const names = NAME_COLS.map((c) => normalize(record[c])).filter(Boolean).sort();
    const who = names.length ? `team:${names.join('|')}` : `project:${normalize(record['Project Name'])}`;
    return `${normalize(record.Project)}|${who}`;
  }

  /** Keep only the newest submission per project and team. */
  function latestPerKey(records) {
    const byKey = new Map();
    records
      .map((d, i) => ({ d, i, t: parseTimestamp(d.Timestamp) }))
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .forEach(({ d }) => byKey.set(teamKey(d), d));
    return [...byKey.values()];
  }

  /** Hiding any of a team's entries hides that project until the mark is cleared, even if they resubmit. */
  function visibleProjects(records) {
    const hidden = new Set(records.filter(isHidden).map(teamKey));
    return latestPerKey(records).filter((d) => !hidden.has(teamKey(d)));
  }

  function projectNumber(label) {
    const m = /\d+/.exec(String(label || ''));
    return m ? Number(m[0]) : null;
  }

  /** Group by the Project column; highest project number first, unnumbered last. */
  function groupByProject(records) {
    const groups = new Map();
    records.forEach((d) => {
      const key = d.Project || 'Other';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    });
    return [...groups.entries()]
      .map(([project, items]) => ({ project, number: projectNumber(project), items }))
      .sort((a, b) => {
        if (a.number === null && b.number === null) return a.project.localeCompare(b.project);
        if (a.number === null) return 1;
        if (b.number === null) return -1;
        return b.number - a.number || a.project.localeCompare(b.project);
      });
  }

  function studentsOf(record) {
    return NAME_COLS
      .map((col, i) => ({ name: (record[col] || '').trim(), homepage: (record[HOMEPAGE_COLS[i]] || '').trim() }))
      .filter((s) => s.name);
  }

  function matchesQuery(record, query) {
    const q = normalize(query);
    if (!q) return true;
    const haystack = [record['Project Name'], record['Project Description'], ...NAME_COLS.map((c) => record[c])]
      .map(normalize).join(' ');
    return haystack.includes(q);
  }

  /** Values of the first column whose header mentions "section"; comma-split for checkbox answers. */
  function sectionsOf(record) {
    const key = Object.keys(record).find((k) => normalize(k).includes('section'));
    if (!key) return [];
    return String(record[key] || '').split(',').map((s) => s.trim()).filter(Boolean);
  }

  function allSections(records) {
    const seen = new Map();
    records.forEach((d) => sectionsOf(d).forEach((s) => {
      if (!seen.has(normalize(s))) seen.set(normalize(s), s);
    }));
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }

  function matchesSection(record, section) {
    const target = normalize(section);
    if (!target) return true;
    return sectionsOf(record).some((s) => normalize(s) === target);
  }

  /** The active section filter, or '' if it isn't one of the sections in the data (e.g. stale ?section=). */
  function resolveSection(section, sections) {
    const target = normalize(section);
    return sections.some((s) => normalize(s) === target) ? target : '';
  }

  /** Students often type "myapp.vercel.app"; add https:// when the value looks like a bare domain. */
  function withScheme(url) {
    const s = String(url || '').trim();
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+(?:[/:?#]|$)/i.test(s) ? `https://${s}` : s;
  }

  /** Student-submitted URLs: only http(s) may become an href. */
  function safeHref(url) {
    try {
      const u = new URL(withScheme(url));
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
    } catch (e) {
      return '';
    }
  }

  function shuffle(arr, rng = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const api = {
    parseCSV, toRecords, normalize, parseTimestamp, isHidden, latestPerKey,
    visibleProjects, projectNumber,
    groupByProject, studentsOf, matchesQuery, sectionsOf, allSections, matchesSection, resolveSection,
    safeHref, missingColumns, shuffle,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.ShowcaseData = api;
})();
