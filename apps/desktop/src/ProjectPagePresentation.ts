import type { ProjectPage, ServiceDefinition } from './types';

export function relativeHtmlSelection(projectRoot: string, selected: string): string | null {
  if (!projectRoot.startsWith('/')) return null;
  const prefix = projectRoot.endsWith('/') ? projectRoot : `${projectRoot}/`;
  if (!selected.startsWith(prefix)) return null;
  const relative = selected.slice(prefix.length);
  if (relative.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  return relative;
}

export function projectPageService(
  projectId: string,
  page: ProjectPage,
  services: readonly ServiceDefinition[],
): string | undefined {
  return services.find(
    (service) => service.project_id === projectId && service.id === page.service_id,
  )?.name;
}
