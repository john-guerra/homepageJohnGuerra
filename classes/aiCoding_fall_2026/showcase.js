/*
 * CS 6983 Vibe Coding — project showcase page.
 * Loads the published Google Form CSV on every visit (no rebuild needed),
 * keeps each team's latest submission, groups by project, and renders a
 * searchable, section-filterable grid or list. Data helpers: showcase-data.js.
 */
(function () {
  'use strict';

  const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTwNcFS88jYRjwOskmLBdCiWCDbmIK1NdpwqtVgOaahXhbK81HpsdYhE0XPlpeSTw65rJciNwZ9WW_p/pub?gid=709220151&single=true&output=csv';
  const D = window.ShowcaseData;

  const $sections = document.getElementById('showcase-sections');
  const $search = document.getElementById('showcase-search');
  const $chips = document.getElementById('showcase-sections-filter');
  const $count = document.getElementById('showcase-count');
  const $status = document.getElementById('showcase-status');
  const $viewButtons = document.querySelectorAll('.btn-view');

  const state = {
    ready: false, // true once there are projects to show; until then a status message stays up
    groups: [], // [{project, number, items}]
    sections: [], // distinct class sections found in the data
    query: '',
    view: 'grid',
    section: '', // normalized; '' = all
    collapsed: new Set(),
  };

  // ---- tiny DOM helper: all student text goes through textContent ----
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    });
    (children || []).forEach((c) => c && node.appendChild(c));
    return node;
  }

  function externalLink(href, text, className) {
    return el('a', { href, class: className, target: '_blank', rel: 'noopener noreferrer', text });
  }

  function message(text) {
    $sections.textContent = '';
    $sections.appendChild(el('p', { class: 'showcase-placeholder', text }));
  }

  // ---- URL state ----
  function readURL() {
    const p = new URLSearchParams(window.location.search);
    state.query = p.get('q') || '';
    state.view = p.get('view') === 'list' ? 'list' : 'grid';
    state.section = D.normalize(p.get('section') || '');
  }

  function writeURL() {
    const p = new URLSearchParams();
    if (state.query) p.set('q', state.query);
    if (state.view !== 'grid') p.set('view', state.view);
    if (state.section) p.set('section', state.section);
    const qs = p.toString();
    history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }

  // ---- pieces of a project ----
  function linksOf(d) {
    return [
      ['Demo', d['Project URL'], 'btn-primary'],
      ['Code', d['Github repo URL'], 'btn-outline-secondary'],
      ['Video', d['Public video URL'], 'btn-outline-secondary'],
      ['Slides', d['Google Slides URL'], 'btn-outline-secondary'],
    ]
      .map(([label, url, cls]) => ({ label, href: D.safeHref(url), cls }))
      .filter((l) => l.href);
  }

  function studentsNode(d) {
    const wrap = el('p', { class: 'showcase-students' });
    D.studentsOf(d).forEach((s, i) => {
      if (i) wrap.appendChild(document.createTextNode(', '));
      const href = D.safeHref(s.homepage);
      wrap.appendChild(href ? externalLink(href, s.name) : el('span', { text: s.name }));
    });
    return wrap;
  }

  function sectionLabel(d) {
    const s = D.sectionsOf(d);
    return s.length ? el('span', { class: 'showcase-section-label', text: s.join(' · ') }) : null;
  }

  function thumbNode(d) {
    const name = d['Project Name'] || 'Untitled project';
    const placeholder = () => el('div', { class: 'showcase-thumb showcase-thumb-placeholder', 'aria-hidden': 'true' }, [
      el('span', { text: name }),
    ]);
    const src = D.safeHref(d['Project Thumbnail URL']);
    if (!src) return placeholder();
    const img = el('img', { class: 'showcase-thumb', src, alt: `Screenshot of ${name}`, loading: 'lazy' });
    img.addEventListener('error', () => img.replaceWith(placeholder()), { once: true });
    return img;
  }

  function cardNode(d) {
    const desc = d['Project Description'];
    const descNode = desc ? el('p', { class: 'showcase-desc clamp-3', text: desc }) : null;
    const more = desc ? el('button', { type: 'button', class: 'btn btn-link btn-sm p-0 showcase-more', text: 'more', 'aria-expanded': 'false' }) : null;
    if (more) {
      more.addEventListener('click', () => {
        const open = descNode.classList.toggle('clamp-3') === false;
        more.textContent = open ? 'less' : 'more';
        more.setAttribute('aria-expanded', String(open));
      });
    }
    const links = linksOf(d).map((l) => externalLink(l.href, l.label, `btn btn-sm ${l.cls}`));
    return el('div', { class: 'col-sm-6 col-lg-4' }, [
      el('article', { class: 'card showcase-card' }, [
        thumbNode(d),
        el('div', { class: 'card-body' }, [
          sectionLabel(d),
          el('h3', { class: 'card-title', text: d['Project Name'] || 'Untitled project' }),
          studentsNode(d),
          descNode,
          more,
        ]),
        links.length ? el('div', { class: 'card-footer showcase-links' }, links) : null,
      ]),
    ]);
  }

  function rowNode(d) {
    const links = linksOf(d).map((l) => externalLink(l.href, l.label, 'showcase-row-link'));
    return el('li', { class: 'showcase-row' }, [
      el('div', { class: 'showcase-row-main' }, [
        el('strong', { text: d['Project Name'] || 'Untitled project' }),
        studentsNode(d),
      ]),
      sectionLabel(d),
      el('div', { class: 'showcase-row-links' }, links),
    ]);
  }

  // Show "more" only on descriptions actually cut off by the 3-line clamp.
  function updateMoreButtons() {
    $sections.querySelectorAll('.showcase-desc.clamp-3').forEach((p) => {
      if (!p.clientHeight) return; // inside a collapsed group: measured when it opens
      p.nextElementSibling.hidden = p.scrollHeight <= p.clientHeight + 1;
    });
  }

  // ---- render ----
  // Updated in place so keyboard focus stays on the clicked chip.
  function updateChips() {
    $chips.querySelectorAll('.showcase-chip').forEach((b) => {
      const on = b.dataset.section === state.section;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function renderChips() {
    $chips.textContent = '';
    state.section = D.resolveSection(state.section, state.sections);
    if (!state.sections.length) return;
    [['All', ''], ...state.sections.map((s) => [s, D.normalize(s)])].forEach(([label, value]) => {
      $chips.appendChild(el('button', {
        type: 'button',
        class: 'btn btn-sm showcase-chip',
        'data-section': value,
        text: label,
        onclick: () => { state.section = value; writeURL(); updateChips(); render(); },
      }));
    });
    updateChips();
  }

  function render() {
    $viewButtons.forEach((b) => {
      const on = b.dataset.view === state.view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });

    if (!state.ready) return; // keep the loading, empty or error message

    const total = state.groups.reduce((n, g) => n + g.items.length, 0);
    let shown = 0;
    $sections.textContent = '';

    state.groups.forEach((g) => {
      const items = g.items.filter((d) => D.matchesQuery(d, state.query) && D.matchesSection(d, state.section));
      if (!items.length) return;
      shown += items.length;

      const id = `group-${D.normalize(g.project).replace(/[^a-z0-9]+/g, '-')}`;
      const open = !state.collapsed.has(g.project);
      const chevron = el('span', { class: 'showcase-chevron', 'aria-hidden': 'true', text: open ? '▾' : '▸' });
      const header = el('button', {
        type: 'button', class: 'showcase-group-header', 'aria-expanded': String(open), 'aria-controls': id,
        onclick: () => {
          // Toggled in place: re-rendering would lose keyboard focus and expanded descriptions.
          const nowOpen = body.hidden;
          if (nowOpen) state.collapsed.delete(g.project);
          else state.collapsed.add(g.project);
          body.hidden = !nowOpen;
          header.setAttribute('aria-expanded', String(nowOpen));
          chevron.textContent = nowOpen ? '▾' : '▸';
          if (nowOpen) updateMoreButtons();
        },
      }, [
        chevron,
        el('span', { class: 'showcase-group-title', text: g.project }),
        el('span', { class: 'badge rounded-pill showcase-group-count', text: String(items.length) }),
      ]);
      const body = state.view === 'grid'
        ? el('div', { class: 'row g-3', id }, items.map(cardNode))
        : el('ul', { class: 'showcase-list', id }, items.map(rowNode));
      body.hidden = !open;

      const cls = g.number ? `project-p${g.number}` : 'project-unknown';
      $sections.appendChild(el('section', { class: `showcase-group ${cls}` }, [el('h2', {}, [header]), body]));
    });

    if (!shown) {
      const filters = [state.query && `“${state.query}”`, state.section && 'this section'].filter(Boolean).join(' in ');
      message(`No projects match ${filters}.`);
    }
    $count.textContent = shown === total ? `${total} project${total === 1 ? '' : 's'}` : `${shown} of ${total} projects`;
    $status.textContent = $count.textContent;
    updateMoreButtons();
  }

  // ---- data ----
  function loadCSVText(text) {
    const rows = D.parseCSV(text);
    const missing = D.missingColumns(rows);
    if (missing.length) console.error(`Showcase: the sheet is missing these columns: ${missing.join(', ')}`);
    const records = D.visibleProjects(D.toRecords(rows));
    state.groups = D.groupByProject(records).map((g) => ({ ...g, items: D.shuffle(g.items) }));
    state.sections = D.allSections(records);
    state.ready = records.length > 0;
    if (!state.ready) {
      $chips.textContent = '';
      $count.textContent = '';
      message(missing.length
        ? 'Couldn’t load projects. Please try again later.'
        : 'Projects will appear here once students submit them.');
      return;
    }
    renderChips();
    writeURL(); // drops a stale ?section=
    render();
  }

  // ---- wire up ----
  readURL();
  $search.value = state.query;
  let timer;
  $search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.query = $search.value.trim(); writeURL(); render(); }, 150);
  });
  $viewButtons.forEach((b) => b.addEventListener('click', () => {
    state.view = b.dataset.view;
    writeURL();
    render();
  }));

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(updateMoreButtons, 150);
  });

  // Exposed for manual checks with fixture data (same pipeline as the live fetch).
  window.ShowcaseApp = { loadCSVText };

  fetch(CSV_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    })
    .then(loadCSVText)
    .catch(() => message('Couldn’t load projects. Please try again later.'));
})();
