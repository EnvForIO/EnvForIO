/** A mark as it stands in the text, for where there is no document behind it:
 *  a cell of a drawn table. */
export function drawMark(source: string): HTMLElement {
  const mark = document.createElement('span')
  mark.className = 'note-foot'
  if (source.startsWith('[^')) {
    mark.dataset['foot'] = source.slice(2, -1)
    mark.textContent = source.slice(2, -1)
  } else {
    mark.dataset['said'] = source.slice(2, -1)
    mark.textContent = '*'
  }
  return mark
}
