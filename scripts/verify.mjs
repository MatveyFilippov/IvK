import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';

const manifest = {
  consequences: [52, '37f34348e100c8b2724c9e01279f5e8f826c093ce82e5b7eae44fea2df0ec580'],
  glossary: [80, 'e2dabd330908c3c13adad3c1e2649d9378073aca8c66be0cc6de9e706efa494e'],
  'international-law': [77, 'a5e1c61365cbf0b3797f1223cceef9d348668d12281e2af660faf7ba76f7f7df'],
  organizations: [9, 'cadcd0446565948bbc87002102fbf65b57652327f4f9c967af0e0aef972aa494'],
  resolutions: [168, 'a60efae662b999b4aef3e1160bed8fb38a9e23fc066de6fea1648b59ba486a61'],
  sources: [30, 'dfb5845c0a2b3ac47553c7e0349a2d21789dfffc89419e661779adb0c14ded97'],
  timeline: [112, '08fed0b513e7d2e0fecb182503d57ae20a488764ce39edad9c939cc5eb7abf8b'],
};

const originalTables = {
  glossary: [[15, 3], [15, 3]],
  organizations: [[20, 6], [22, 4], [10, 6], [6, 5]],
  timeline: [[6, 3]],
};
const normalize = value => value.replace(/\s+/gu, ' ').trim();

const documents = new Map(Object.entries(manifest).map(([name, [count, digest]]) => {
  const snapshot = readFileSync(`src/content/${name}.json`);
  assert.equal(createHash('sha256').update(snapshot).digest('hex'), digest, `Source snapshot: ${name}`);
  const data = JSON.parse(snapshot);
  assert.match(data.sha256, /^[0-9a-f]{64}$/);
  assert.equal(data.blocks.length, count, `Source blocks: ${name}`);
  const tables = data.blocks.filter(block => block.rows);
  const sizes = tables.map(({ rows }) => {
    const width = rows[0].length;
    assert.ok(rows.every(row => row.length === width), `Cell count: ${name}`);
    return [rows.length, width];
  });
  assert.deepEqual(sizes, originalTables[name] || [], `Table geometry: ${name}`);
  return [name, data];
}));
console.log('7 source snapshots, 528 blocks and 7 tables match the reviewed manifest.');

if (process.argv[2] === 'dist') {
  const origin = 'https://ivk.invalid';
  const pages = new Map();
  const files = readdirSync('dist', { recursive: true });
  for (const file of files) {
    assert.doesNotMatch(file, /\.(?:docx?|odt|zip)$/i, `Source file in dist: ${file}`);
    assert.ok(!lstatSync(join('dist', file)).isSymbolicLink(), `Unexpected symlink: ${file}`);
    if (file.endsWith('.html')) pages.set('/' + file, load(readFileSync(join('dist', file), 'utf8')));
  }
  assert.equal(pages.size, 10);
  for (const path of ['pagefind.js', 'pagefind-entry.json']) assert.ok(existsSync(`dist/pagefind/${path}`), path);
  for (const [file, $] of pages) {
    const ids = $('[id]').toArray().map(element => $(element).attr('id'));
    assert.equal(new Set(ids).size, ids.length, `Duplicate IDs: ${file}`);
    assert.equal($('html').attr('lang'), 'ru', file);
    assert.equal($('main h1').length, 1, file);
    for (const element of $('a[href], img[src], link[href], script[src], source[srcset]').toArray()) {
      const attr = $(element).attr('href') ?? $(element).attr('src') ?? $(element).attr('srcset');
      const url = new URL(attr, origin + file);
      if (url.origin !== origin) continue;
      const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      assert.ok(existsSync(`dist${path}`), `${file}: ${attr}`);
      if (url.hash) {
        const target = pages.get(path);
        assert.ok(target?.('[id]').toArray().some(element => target(element).attr('id') === decodeURIComponent(url.hash.slice(1))), `${file}: ${attr}`);
      }
    }
  }

  for (const [name, { blocks }] of documents) {
    const $ = pages.get(`/${name}/index.html`);
    assert.ok($, `Page for ${name}`);
    const main = $(`[data-document="${name}"]`);
    const rendered = main.find('[data-source]').toArray();
    assert.equal(rendered.length, blocks.length, `Rendered block count: ${name}`);
    for (const [index, block] of blocks.entries()) {
      const element = $(rendered[index]);
      assert.equal(element.attr('data-source'), String(block.i), `${name} order #${index}`);
      if (block.rows) {
        const rows = element.find('tr').toArray().map(row => $(row).children('th, td').toArray()
          .map(cell => $(cell).children('p').toArray().map(p => normalize($(p).text()))));
        assert.deepEqual(rows, block.rows, `${name} table #${block.i}`);
      } else {
        assert.equal(normalize(element.text()), block.text, `${name} paragraph #${block.i}`);
      }
    }
    const originalUrls = blocks.flatMap(block => block.text?.match(/https?:\/\/[^\s]+/g) ?? [])
      .map(url => url.replace(/[.,;:!?]+$/, ''));
    const pageUrls = main.find('[data-source] a[href^="http"]').toArray().map(link => $(link).attr('href'));
    assert.deepEqual(pageUrls, originalUrls, `${name}: original URLs`);
    const untracked = main.clone();
    untracked.find('[data-source], [data-pagefind-ignore]').remove();
    assert.equal(normalize(untracked.text()), '', `Unaccounted text: ${name}`);
  }

  const gallery = pages.get('/gallery/index.html');
  const { items } = JSON.parse(readFileSync('src/content/gallery.json'));
  assert.equal(items.length, 28);
  assert.equal(gallery('[data-entry]').length, items.length);
  for (const [index, item] of items.entries()) {
    const card = gallery(`#photo-${index + 1}`);
    assert.equal(card.attr('data-group'), item.kind);
    assert.equal(normalize(card.text()), item.caption);
    assert.match(card.find('img').attr('src'), /\.webp$/);
    assert.ok(readFileSync(`dist${card.find('a').attr('href')}`).equals(readFileSync(`src/assets/gallery/${item.file}`)), item.file);
  }
  const consequences = pages.get('/consequences/index.html');
  const headings = consequences('.reading-section > h2').toArray().map(el => consequences(el).text());
  assert.equal(headings[0], '1. Количественные оценки человеческих потерь');
  assert.deepEqual(headings.map(text => text.split('.')[0]), ['1', '2', '3', '4']);

  const glossary = pages.get('/glossary/index.html');
  assert.equal(glossary('[data-entry]').length, 97, 'Glossary entries');
  assert.equal(glossary('[data-group]').length, 5, 'Glossary categories');
  assert.equal(pages.get('/sources/index.html')('[id^="source-"]').length, 25, 'Bibliography numbering');
  assert.equal(pages.get('/timeline/index.html')('.event').length, 33, 'Timeline events');
  assert.equal(pages.get('/resolutions/index.html')('.resolution-title').length, 10, 'Resolution headings');
  assert.equal(normalize(pages.get('/index.html')('h1').text()),
    'Агрессия Ирака против Кувейта (1990-1991 гг.) и ее международные последствия');
  console.log('10 pages, 28 gallery images, source order, each paragraph and cell, 97 glossary entries, 25 references, internal links and Pagefind are intact.');
}
