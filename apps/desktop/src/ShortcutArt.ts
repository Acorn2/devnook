import { Code2, Database, Folder, Globe, Layers3, SquareTerminal } from 'lucide-react';
import { projectColor } from './ColorLabels';
import type { Pin, Shortcut } from './WorkbenchModel';

export const symbolIcons = {
  auto: Folder,
  code: Code2,
  globe: Globe,
  database: Database,
  terminal: SquareTerminal,
  layers: Layers3,
};

export function shortcutArt(item: Shortcut, pin?: Pin) {
  const Icon =
    pin?.symbol && pin.symbol !== 'auto'
      ? symbolIcons[pin.symbol]
      : item.kind === 'service'
        ? SquareTerminal
        : item.kind === 'plan'
          ? Layers3
          : Folder;
  const color =
    pin?.cover && pin.cover !== 'auto'
      ? pin.cover
      : projectColor(item.kind === 'plan' ? item.key : item.project.id);
  return { Icon, color };
}
