// Presentation only: a project's color survives sorting, filtering and language changes.
// It never represents process identity, ownership, readiness or control permission.
const projectColors = ['blue', 'violet', 'teal', 'amber', 'rose', 'orange'] as const;
export type LabelColor = (typeof projectColors)[number] | 'neutral';

export function projectColor(id?: string | null): LabelColor {
  if (!id) return 'neutral';
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return projectColors[(hash >>> 0) % projectColors.length];
}
