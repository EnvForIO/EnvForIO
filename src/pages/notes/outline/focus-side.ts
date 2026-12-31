/** The focus goes to where one is in the outline, or to the panel itself. */
export function focusSide(side: Element | null | undefined): void {
  const at = side?.querySelector<HTMLElement>('.outline-row[tabindex="0"]')
  const place = at ?? (side instanceof HTMLElement ? side : null)
  place?.focus({ preventScroll: true })
}
