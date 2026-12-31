/**
 * Runs something once a click is over. A field that closes makes its row lower,
 * and with the mouse button down what one clicks would move away from under
 * the pointer, so the click would be lost.
 */
let isPressed = false
let waiting: (() => void)[] = []

function release(): void {
  isPressed = false
  // The click itself comes behind this.
  setTimeout(() => {
    const now = waiting
    waiting = []
    now.forEach(run => run())
  })
}

window.addEventListener('pointerdown', () => (isPressed = true), true)
for (const end of ['pointerup', 'pointercancel', 'dragend'])
  window.addEventListener(end, () => isPressed && release(), true)
// Of the window itself: a field that loses the cursor says `blur`, too.
window.addEventListener('blur', () => isPressed && release())

export function afterClick(run: () => void): void {
  if (isPressed) waiting.push(run)
  else run()
}
