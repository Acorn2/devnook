import type { CustomLink, DetectedProjectLinks } from './types';

export const linkFields = ['repo_url', 'homepage_url'] as const;

type EditableLinks = DetectedProjectLinks & { custom_links?: CustomLink[] };

export function changedLinks(before: EditableLinks, after: EditableLinks) {
  const patch: EditableLinks = {};
  const original = before.custom_links ?? [];
  const links = (after.custom_links ?? []).map(({ id, name, url }) => ({
    id,
    name: name.trim(),
    url: url.trim(),
  }));
  if (
    links.length !== original.length ||
    links.some(
      ({ id, name, url }, i) =>
        id !== original[i].id || name !== original[i].name || url !== original[i].url,
    )
  )
    patch.custom_links = links;
  for (const key of linkFields) {
    const value = after[key]?.trim() ?? '';
    if (value !== (before[key] ?? '')) patch[key] = value;
  }
  return patch;
}

export function linkSuggestions(current: DetectedProjectLinks, detected: DetectedProjectLinks) {
  const fill: DetectedProjectLinks = {};
  const alternatives: DetectedProjectLinks = {};
  for (const key of linkFields) {
    const value = detected[key];
    if (!value || value === current[key]?.trim()) continue;
    if (current[key]?.trim()) alternatives[key] = value;
    else fill[key] = value;
  }
  return { fill, alternatives };
}
