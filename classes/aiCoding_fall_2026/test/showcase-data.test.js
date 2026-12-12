// Unit tests for the showcase data module. Run: node --test website/test/
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCSV, toRecords, normalize, latestPerKey, projectNumber, groupByProject,
  studentsOf, matchesQuery, sectionsOf, allSections, matchesSection,
  safeHref, safeThumbUrl, shuffle, resolveSection,
} = require('../showcase-data.js');

test('parseCSV multi-line quoted field', () => {
  const rows = parseCSV('a,b\n"x, ""y""\nz",2\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, "y"\nz', '2']]);
});

test('parseCSV handles CRLF and no trailing newline', () => {
  assert.deepEqual(parseCSV('a,b\r\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('toRecords drops blank and hidden rows', () => {
  const r = toRecords([
    ['Project', 'Project Name', 'Full Name Student 1', 'Hide'],
    ['P1', 'App', 'Ana', ''],
    ['', '', '', ''],
    ['P1', 'Bad', 'Bo', 'x'],
  ]);
  assert.deepEqual(r.map((d) => d['Project Name']), ['App']);
});

test('normalize strips accents, case, spaces', () => {
  assert.equal(normalize('  José   GARCÍA '), 'jose garcia');
});

test('latestPerKey uses real date order', () => {
  const recs = [
    { Timestamp: '12/1/2026 10:00:00', Project: 'P2', 'Full Name Student 1': 'Ana Ruiz', 'Project Name': 'new' },
    { Timestamp: '9/1/2026 10:00:00', Project: 'P2', 'Full Name Student 1': 'ana  ruiz', 'Project Name': 'old' },
    { Timestamp: '9/2/2026 10:00:00', Project: 'P1', 'Full Name Student 1': 'Ana Ruiz', 'Project Name': 'p1' },
  ];
  assert.deepEqual(latestPerKey(recs).map((d) => d['Project Name']).sort(), ['new', 'p1']);
});

test('projectNumber', () => {
  assert.equal(projectNumber('Project 3: Team App'), 3);
  assert.equal(projectNumber('P1'), 1);
  assert.equal(projectNumber('Other'), null);
});

test('groupByProject orders P3, P2, P1, unknown last', () => {
  const g = groupByProject([{ Project: 'P1' }, { Project: 'Other' }, { Project: 'P3' }, { Project: 'P2' }, { Project: 'P3' }]);
  assert.deepEqual(g.map((x) => [x.project, x.items.length]), [['P3', 2], ['P2', 1], ['P1', 1], ['Other', 1]]);
});

test('studentsOf pairs names with homepages, skips blanks', () => {
  assert.deepEqual(
    studentsOf({
      'Full Name Student 1': 'Ana', 'Personal homepage URL 1': 'https://a.co',
      'Full Name Student 2': '', 'Full Name Student 3': 'Bo',
    }),
    [{ name: 'Ana', homepage: 'https://a.co' }, { name: 'Bo', homepage: '' }],
  );
});

test('matchesQuery is accent-insensitive across fields', () => {
  const rec = { 'Project Name': 'Budget Bot', 'Full Name Student 1': 'José Pérez', 'Project Description': 'tracks spending' };
  assert.ok(matchesQuery(rec, 'jose'));
  assert.ok(matchesQuery(rec, 'SPEND'));
  assert.ok(matchesQuery(rec, ''));
  assert.ok(!matchesQuery(rec, 'zzz'));
});

test('sectionsOf splits checkbox answers and tolerates a missing column', () => {
  assert.deepEqual(sectionsOf({ Section: 'Oakland / Hybrid, San Jose' }), ['Oakland / Hybrid', 'San Jose']);
  assert.deepEqual(sectionsOf({ 'Your section': ' San Jose ' }), ['San Jose']);
  assert.deepEqual(sectionsOf({ Section: '' }), []);
  assert.deepEqual(sectionsOf({ Project: 'P1' }), []);
});

test('allSections and matchesSection', () => {
  const recs = [{ Section: 'San Jose' }, { Section: 'Oakland / Hybrid, San Jose' }, { Section: '' }];
  assert.deepEqual(allSections(recs), ['Oakland / Hybrid', 'San Jose']);
  assert.ok(matchesSection(recs[1], 'san jose'));
  assert.ok(!matchesSection(recs[2], 'San Jose'));
  assert.ok(matchesSection(recs[2], ''));
});

test('resolveSection drops a URL section that is not in the data', () => {
  assert.equal(resolveSection('san jose', ['Oakland / Hybrid', 'San Jose']), 'san jose');
  assert.equal(resolveSection('boston', ['San Jose']), '');
  assert.equal(resolveSection('san jose', []), '');
  assert.equal(resolveSection('', ['San Jose']), '');
});

test('safeHref / safeThumbUrl reject unsafe values', () => {
  assert.equal(safeHref('javascript:alert(1)'), '');
  assert.equal(safeHref('https://x.dev/a'), 'https://x.dev/a');
  assert.equal(safeHref(''), '');
  assert.equal(safeThumbUrl('https://x.dev/a.png'), 'https://x.dev/a.png');
  assert.equal(safeThumbUrl('https://x.dev/a.png) ; background:red'), '');
});

test('shuffle returns a permutation without mutating', () => {
  const a = [1, 2, 3, 4];
  const s = shuffle(a, () => 0);
  assert.deepEqual([...s].sort(), [1, 2, 3, 4]);
  assert.deepEqual(a, [1, 2, 3, 4]);
});
