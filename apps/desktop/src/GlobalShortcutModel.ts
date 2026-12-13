export const bindings = [
  'control_command_k',
  'option_shift_space',
  'control_shift_d',
  'off',
] as const;
export type Binding = (typeof bindings)[number];

export function savedBinding(value: string | null): Binding {
  return bindings.find((key) => key === value) ?? 'control_command_k';
}

// The native show event may precede the WebView visibility read. Only that
// transition can defer a request; never queue it behind a confirmation dialog.
export function launchDisposition({
  visible,
  blocked,
  launcherOpen,
  dialogOpen,
}: {
  visible: boolean;
  blocked: boolean;
  launcherOpen: boolean;
  dialogOpen: boolean;
}) {
  if (blocked || (dialogOpen && !launcherOpen)) return 'discard';
  if (!visible) return 'wait';
  return launcherOpen ? 'refocus' : 'open';
}
