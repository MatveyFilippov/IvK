type SearchFragment = { url: string; title: string; excerpt: string };
type SearchPage = { url: string; meta: { title: string }; excerpt: string; sub_results: SearchFragment[] };
type SearchResult = { data: () => Promise<SearchPage> };
type Pagefind = {
  search: (query: string) => Promise<{ results: SearchResult[] }>;
};

const dialog = document.querySelector<HTMLDialogElement>('#search');
if (dialog) setup(dialog);

function setup(dialog: HTMLDialogElement) {
  const input = dialog.querySelector<HTMLInputElement>('#site-query')!;
  const status = dialog.querySelector<HTMLElement>('[data-search-status]')!;
  const list = dialog.querySelector<HTMLOListElement>('[data-search-results]')!;
  const more = dialog.querySelector<HTMLButtonElement>('[data-search-more]')!;
  const trigger = document.querySelector<HTMLButtonElement>('[data-search-open]');
  const initial = 'Введите слово, дату или номер резолюции.';
  let pagefind: Promise<Pagefind> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let generation = 0;
  let results: SearchResult[] = [];
  let offset = 0;

  function open() {
    if (dialog.open || document.querySelector('dialog[open]')) return;
    dialog.showModal();
    input.focus();
  }

  if (trigger) {
    trigger.hidden = false;
    trigger.addEventListener('click', open);
  }
  document.addEventListener('keydown', event => {
    const target = event.target;
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && target instanceof HTMLElement &&
        !target.closest('input, textarea, select, [contenteditable], dialog')) {
      event.preventDefault();
      open();
    }
  });
  for (const modal of document.querySelectorAll('dialog')) {
    modal.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        modal.close();
      }
    });
    modal.addEventListener('click', event => {
      if (event.target !== modal) return;
      const rect = modal.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        modal.close();
      }
    });
  }

  function resultItem(result: SearchFragment, pageTitle: string) {
    const url = new URL(result.url, location.origin);
    if (url.origin !== location.origin) return;
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = url.href;
    link.addEventListener('click', () => dialog.close());
    const title = document.createElement('strong');
    title.textContent = result.title;
    const excerpt = document.createElement('p');
    // Keep only Pagefind's text and emphasis. Never insert an HTML result into the page.
    const parsed = new DOMParser().parseFromString(result.excerpt, 'text/html');
    for (const child of parsed.body.childNodes) {
      if (child instanceof HTMLElement && child.localName === 'mark') {
        const mark = document.createElement('mark');
        mark.textContent = child.textContent;
        excerpt.append(mark);
      } else {
        excerpt.append(child.textContent ?? '');
      }
    }
    if (pageTitle !== result.title) {
      const section = document.createElement('small');
      section.textContent = pageTitle;
      link.append(section);
    }
    link.append(title, excerpt);
    li.append(link);
    return li;
  }

  async function showMore(searchGeneration: number) {
    more.disabled = true;
    const pages = await Promise.all(results.slice(offset, offset + 5).map(result => result.data()));
    if (searchGeneration !== generation) return;
    for (const page of pages) {
      const title = page.meta.title;
      const items = page.sub_results.filter(item => item.url.includes('#') && item.excerpt.includes('<mark>')).slice(0, 3);
      if (!items.length) items.push({ url: page.url, title, excerpt: page.excerpt });
      for (const item of items) {
        const element = resultItem(item, title);
        if (element) list.append(element);
      }
    }
    offset += pages.length;
    more.hidden = offset >= results.length;
    more.disabled = false;
  }

  function fail(searchGeneration: number) {
    if (searchGeneration !== generation) return;
    pagefind = undefined;
    more.hidden = true;
    status.textContent = 'Поиск недоступен. Попробуйте обновить страницу.';
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const searchGeneration = ++generation;
    const value = input.value.trim();
    list.replaceChildren();
    more.hidden = true;
    if (!value) {
      status.textContent = initial;
      return;
    }
    status.textContent = 'Поиск…';
    timer = setTimeout(async () => {
      try {
        const moduleUrl = new URL('/pagefind/pagefind.js', location.origin).href;
        pagefind ??= import(/* @vite-ignore */ moduleUrl) as Promise<Pagefind>;
        const index = await pagefind;
        const response = await index.search(value);
        if (searchGeneration !== generation) return;
        results = response.results;
        offset = 0;
        status.textContent = results.length ? `Найдено разделов: ${results.length}` : 'По вашему запросу ничего не найдено.';
        if (results.length) await showMore(searchGeneration);
      } catch {
        fail(searchGeneration);
      }
    }, 140);
  });
  more.addEventListener('click', () => {
    const searchGeneration = generation;
    void showMore(searchGeneration).catch(() => fail(searchGeneration));
  });
}
