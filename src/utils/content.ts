import timeline from '../content/timeline.json';
import resolutions from '../content/resolutions.json';
import law from '../content/international-law.json';
import organizations from '../content/organizations.json';
import consequences from '../content/consequences.json';
import glossary from '../content/glossary.json';
import sources from '../content/sources.json';

export type Paragraph = { i: number; text: string };
export type Table = { i: number; rows: string[][][] };
export type Block = Paragraph | Table;
export type Document = { file: string; sha256: string; blocks: Block[] };
export const documents = {
  timeline,
  resolutions,
  'international-law': law,
  organizations,
  consequences,
  glossary,
  sources,
} as Record<'timeline' | 'resolutions' | 'international-law' | 'organizations' | 'consequences' | 'glossary' | 'sources', Document>;

export const isParagraph = (block: Block): block is Paragraph => 'text' in block;

export const paragraphAt = (blocks: Block[], i: number) => {
  const block = blocks.find(block => block.i === i);
  if (!block || !isParagraph(block)) throw new Error(`Missing paragraph ${i}`);
  return block;
};

export function splitSections(blocks: Block[], isHeading: (block: Paragraph) => boolean) {
  const lead: Block[] = [];
  const groups: { heading: Paragraph; body: Block[] }[] = [];
  let body = lead;
  for (const block of blocks) {
    if (isParagraph(block) && isHeading(block)) {
      body = [];
      groups.push({ heading: block, body });
    } else {
      body.push(block);
    }
  }
  return { lead, groups };
}

const periodHeading = /^[IVX]+\. /;
const eventHeading = /^(?:\d{1,2}(?:[–-]\d{1,2})? [а-яё]+|Декабрь) 19\d{2} г\. — /u;
const resolutionHeading = /^\d+\. Резолюция (\d+) \((\d{4})\)/;

export const chronology = splitSections(documents.timeline.blocks.slice(1), block => periodHeading.test(block.text));
export const periods = chronology.groups.map((group, index) => ({
  ...group,
  id: `period-${index + 1}`,
  events: splitSections(group.body, block => eventHeading.test(block.text)),
}));
export const resolutionsData = splitSections(documents.resolutions.blocks.slice(1), block => resolutionHeading.test(block.text));
export const catalog = resolutionsData.groups.map(group => {
  const [, number, year] = group.heading.text.match(resolutionHeading)!;
  return { ...group, number, year, id: `resolution-${number}` };
});

export function mentionedResolutions(text: string) {
  return catalog.filter(item => new RegExp(`резолюци[а-яё]+ (?:№ ?)?${item.number}\\b`, 'iu').test(text));
}

export const resolutionLinks = new Map(
  sources.blocks.filter(isParagraph).flatMap(block => {
    const number = block.text.match(resolutionHeading)?.[1];
    const url = block.text.match(/https?:\/\/[^\s]+/)?.[0];
    return number && url ? [[number, url] as const] : [];
  }),
);

const glossaryIds = ['terms', 'institutions', 'states', 'military', 'documents'];
const entryIds = ['term', 'institution', 'state', 'military-abbr', 'document-abbr'];
const glossaryGroups = splitSections(documents.glossary.blocks.slice(1), block => periodHeading.test(block.text));

export type Entry = { id: string; term: string; definition: string; prefix?: string; separator?: string };

export const dictionary = glossaryGroups.groups.map((group, index) => {
  const entries = new Map<number, Entry>();
  const rowEntries = new Map<number, Map<number, Entry>>();
  for (const block of group.body) {
    if (isParagraph(block)) {
      const match = block.text.match(/^(\d+\.? )(.+?)(\s-\s*|-\s+)(.+)$/u);
      if (match) {
        const [, prefix, term, separator, definition] = match;
        entries.set(block.i, { id: `${entryIds[index]}-${parseInt(prefix, 10)}`, term, definition, prefix, separator });
      }
    } else {
      rowEntries.set(block.i, new Map(block.rows.slice(1).map((cells, row) => [
        row + 1,
        { id: `${entryIds[index]}-${row + 1}`, term: cells[1].join(' '), definition: cells[2].join(' ') },
      ])));
    }
  }
  return { ...group, id: glossaryIds[index], entries, rowEntries };
});

export const glossaryLead = glossaryGroups.lead;
const definitions = new Map(
  dictionary.slice(0, 3).flatMap(group => [...group.entries.values()])
    .filter(entry => entry.term.length > 2)
    .map(entry => [entry.term.toLocaleLowerCase('ru'), entry]),
);
const definitionPattern = [...definitions.keys()].sort((a, b) => b.length - a.length)
  .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const inlinePattern = new RegExp(`https?://[^\\s<>"«»]+|(?<![\\p{L}\\p{N}])(?:${definitionPattern})(?![\\p{L}\\p{N}])`, 'giu');

export function inlineParts(text: string, annotate: boolean) {
  const parts: { text: string; href?: string; entry?: Entry }[] = [];
  let previous = 0;
  let annotationCount = 0;
  for (const match of text.matchAll(inlinePattern)) {
    const [value] = match;
    const url = /^https?:/.test(value) ? value.replace(/[.,;:!?]+$/, '') : undefined;
    const entry = annotate && annotationCount < 1 ? definitions.get(value.toLocaleLowerCase('ru')) : undefined;
    if (!url && !entry) continue;
    if (entry) annotationCount += 1;
    parts.push({ text: text.slice(previous, match.index) });
    parts.push({ text: url ?? value, href: url, entry });
    previous = match.index + (url ?? value).length;
  }
  parts.push({ text: text.slice(previous) });
  return parts;
}
