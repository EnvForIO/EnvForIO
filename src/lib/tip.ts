/**
 * What a control says when the pointer rests on it or the keyboard reaches
 * it, instead of the browser's own `title` bubble. Spread it on the control;
 * `Button` and `IconButton` do so with their title and label. The one
 * tooltip of the window (`components/ui/tips.tsx`) reads it, so a list of
 * hundreds of buttons costs nothing until one is pointed at.
 */
export const tip = (label: string | undefined, keys?: string) => ({
  'data-tip': label,
  'data-tip-keys': label === undefined ? undefined : keys,
})
