import './search';

const normalize = (value: string) => value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');

for (const area of document.querySelectorAll<HTMLElement>('[data-filter]')) {
  const panel = area.querySelector<HTMLElement>('[data-controls]');
  if (panel) panel.hidden = false;
  const select = area.querySelector<HTMLSelectElement>('[data-group-select]');
  const query = area.querySelector<HTMLInputElement>('[data-query]');
  const status = area.querySelector<HTMLElement>('[data-filter-status]');
  const groups = [...area.querySelectorAll<HTMLElement>('[data-group]')];
  const entries = [...area.querySelectorAll<HTMLElement>('[data-entry]')];
  const letters = [...area.querySelectorAll<HTMLButtonElement>('[data-letter]')];
  const companies = [...area.querySelectorAll<HTMLInputElement>('[data-company-toggle]')];
  const companyFields = [...area.querySelectorAll<HTMLElement>('[data-company]')];
  const compareStatus = area.querySelector<HTMLElement>('[data-comparison-status]');
  const expand = area.querySelector<HTMLButtonElement>('[data-expand]');
  const events = [...area.querySelectorAll<HTMLDetailsElement>('.event')];
  let letter = '';

  function update() {
    const group = select?.value || '';
    const words = normalize(query?.value || '').split(/\s+/).filter(Boolean);
    let count = 0;
    for (const entry of entries) {
      const term = entry.dataset.entry || '';
      const haystack = normalize(area.dataset.filter === 'resolutions' ? term : `${term} ${entry.textContent}`);
      entry.hidden = !words.every(word => haystack.includes(word)) ||
        (letter !== '' && normalize(term.match(/\p{L}/u)?.[0] || '') !== normalize(letter));
      if (!entry.hidden && (!group || entry.closest<HTMLElement>('[data-group]')?.dataset.group === group)) count += 1;
    }
    for (const item of groups) {
      const entryHidden = item.matches('[data-entry]') && item.hidden;
      const noGlossaryMatches = area.dataset.filter === 'glossary' && !item.querySelector('[data-entry]:not([hidden])');
      item.hidden = (group !== '' && item.dataset.group !== group) || entryHidden || noGlossaryMatches;
    }
    if (status) {
      status.hidden = !group && !words.length && !letter;
      status.textContent = count ? `Найдено: ${count}` : 'По вашему запросу ничего не найдено.';
    }
    const selected = companies.filter(company => company.checked);
    for (const field of companyFields) {
      const label = field.dataset.company || '';
      field.hidden = selected.length !== companies.length &&
        !selected.some(company => label.includes(company.value));
    }
    if (compareStatus) {
      compareStatus.textContent = selected.length ? `Выбрано организаций: ${selected.length} из ${companies.length}` : 'Выберите хотя бы одну организацию.';
    }
    const visible = events.filter(event => !event.closest('[hidden]'));
    if (expand) {
      expand.disabled = visible.length === 0;
      expand.textContent = visible.length && visible.every(event => event.open) ? 'Свернуть события' : 'Раскрыть события';
    }
  }

  select?.addEventListener('change', update);
  query?.addEventListener('input', update);
  for (const company of companies) company.addEventListener('change', update);
  for (const button of letters) {
    button.addEventListener('click', () => {
      letter = button.dataset.letter || '';
      for (const option of letters) option.setAttribute('aria-pressed', String(option === button));
      update();
    });
  }
  expand?.addEventListener('click', () => {
    const visible = events.filter(event => !event.closest('[hidden]'));
    const open = visible.some(event => !event.open);
    for (const event of visible) event.open = open;
    update();
  });
  for (const event of events) event.addEventListener('toggle', update);
  area.addEventListener('show-anchor', () => {
    if (select) select.value = '';
    if (query) query.value = '';
    letter = '';
    for (const button of letters) button.setAttribute('aria-pressed', String(!button.dataset.letter));
    for (const company of companies) company.checked = true;
    update();
  });
  update();
}

function findAnchor(hash: string) {
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

function showAnchor() {
  const anchor = findAnchor(location.hash);
  if (!anchor) return;
  if (anchor.closest('[hidden]')) anchor.closest('[data-filter]')?.dispatchEvent(new Event('show-anchor'));
  for (let parent = anchor.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  requestAnimationFrame(() => anchor.scrollIntoView());
}

const mobile = matchMedia('(max-width: 880px)');
const toc = document.querySelector<HTMLDetailsElement>('.toc');
if (toc && mobile.matches) toc.open = false;
toc?.addEventListener('click', event => {
  if (mobile.matches && event.target instanceof Element && event.target.closest('a')) toc.open = false;
});
document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
  if (link?.hash && link.hash === location.hash) showAnchor();
  const menu = document.querySelector<HTMLDetailsElement>('.mobile-menu[open]');
  if (menu && (!menu.contains(event.target) || event.target.closest('a'))) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = document.querySelector<HTMLDetailsElement>('.mobile-menu[open]');
  if (menu) {
    menu.open = false;
    menu.querySelector('summary')?.focus();
  }
});
window.addEventListener('hashchange', showAnchor);
if (location.hash) showAnchor();

const definition = document.querySelector<HTMLDialogElement>('#definition');
if (definition) {
  const title = definition.querySelector<HTMLElement>('#definition-title')!;
  const text = definition.querySelector<HTMLElement>('[data-definition-text]')!;
  const source = definition.querySelector<HTMLAnchorElement>('[data-definition-link]')!;
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-meaning]');
    if (!link || definition.open) return;
    event.preventDefault();
    title.textContent = link.dataset.term || '';
    text.textContent = link.dataset.meaning || '';
    source.href = link.href;
    definition.showModal();
  });
}

const progress = document.querySelector<HTMLElement>('.reading-progress');
if (progress) {
  let pending = false;
  function updateProgress() {
    pending = false;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    progress!.style.scale = `${scrollable > 0 ? Math.min(1, window.scrollY / scrollable) : 0} 1`;
  }
  window.addEventListener('scroll', () => {
    if (!pending) requestAnimationFrame(updateProgress);
    pending = true;
  }, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();
}
