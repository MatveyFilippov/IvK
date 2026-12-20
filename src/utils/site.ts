import { BookOpen, Building, CalendarDays, FileText, Images, LibraryBig, Scale, WavesHorizontal } from '@lucide/astro';

export const title = 'Агрессия Ирака против Кувейта (1990-1991 гг.) и ее международные последствия';

export const sections = [
  { slug: 'timeline', title: 'Хронология событий', short: 'Хронология', icon: CalendarDays },
  { slug: 'resolutions', title: 'Резолюции Совета Безопасности ООН', short: 'Резолюции ООН', icon: FileText },
  { slug: 'international-law', title: 'Международно-правовые документы', short: 'Международное право', icon: Scale },
  { slug: 'organizations', title: 'Международные организации', short: 'Организации', icon: Building },
  { slug: 'consequences', title: 'Гуманитарные и экологические последствия', short: 'Последствия', icon: WavesHorizontal },
  { slug: 'glossary', title: 'Словарь терминов и аббревиатур', short: 'Словарь', icon: BookOpen },
  { slug: 'sources', title: 'Источники и литература', short: 'Источники', icon: LibraryBig },
] as const;

export const gallery = { slug: 'gallery', title: 'Фототека', short: 'Фототека', icon: Images } as const;
export const navigation = [...sections, gallery];
