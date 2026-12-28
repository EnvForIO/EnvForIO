/**
 * The one look of all menus: right-click (`context-menu.tsx`), drop-down
 * (`dropdown-menu.tsx`), the lists of `select.tsx`, the text edit menu and
 * the tray's. A menu is as wide as its longest row, within limits: give it no
 * width of its own, or a row may break. One that must break grows with it.
 */
export const menuSurfaceClass =
  'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 z-50 min-w-52 max-w-80 overflow-x-hidden overflow-y-auto rounded-xl p-1.5 shadow-md'

export const menuItemClass =
  "focus:bg-accent focus:text-accent-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive data-[variant=destructive]:[&_svg]:!text-destructive [&_svg:not([class*='text-'])]:text-muted-foreground relative flex min-h-9 cursor-default items-center gap-3 rounded-md px-3 py-2 text-ui outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

/** Of a row with a mark in front, such as a check. */
export const menuMarkedClass = 'ps-9'

export const menuSeparatorClass = 'bg-border mx-3 my-1.5 h-px'
