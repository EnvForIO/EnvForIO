import { expect, it } from 'vitest'
import { fit, glide, wheel, zoomAt } from './viewport'

const placed = [
  { id: 'a', x: -300, y: -200, r: 10 },
  { id: 'b', x: 300, y: 400, r: 10 },
]
const size = { width: 1000, height: 700, covered: 300, bottom: 64 }
const turn = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false }

it('fits every paper in view', () => {
  const view = fit(placed, size)
  for (const p of placed) {
    expect(p.x * view.k + view.x).toBeGreaterThan(40)
    expect(p.x * view.k + view.x).toBeLessThan(660)
    expect(p.y * view.k + view.y).toBeGreaterThan(39)
    expect(p.y * view.k + view.y).toBeLessThan(600)
  }
  expect(fit(placed.slice(0, 1), size).k).toBe(1.35)
})

it('zooms around the pointer, within limits', () => {
  const view = { k: 1, x: 50, y: 20 }
  const near = zoomAt(view, 2, 150, 120)
  expect(near).toEqual({ k: 2, x: -50, y: -80 })
  expect(zoomAt(view, 100, 0, 0).k).toBe(4)
  expect(zoomAt(view, 0.001, 0, 0).k).toBe(0.2)
})

it('zooms with a wheel or a pinch and moves with two fingers', () => {
  const view = { k: 1, x: 0, y: 0 }
  expect(wheel(view, { ...turn, deltaY: -100 }, 0, 0).k).toBeCloseTo(1.25)
  expect(
    wheel(view, { ...turn, deltaY: 100, ctrlKey: true }, 0, 0).k
  ).toBeLessThan(1)
  expect(
    wheel(view, { ...turn, deltaY: -4, ctrlKey: true }, 0, 0).k
  ).toBeGreaterThan(1)
  expect(wheel(view, { ...turn, deltaX: 3, deltaY: 12.5 }, 0, 0)).toEqual({
    k: 1,
    x: -3,
    y: -12.5,
  })
})

it('glides with the point zoomed at under the pointer all the way', () => {
  const from = { k: 1, x: 50, y: 20 }
  const to = zoomAt(from, 2, 150, 120)
  for (const share of [0.2, 0.5, 0.9]) {
    const view = glide(from, to, share)
    expect(100 * view.k + view.x).toBeCloseTo(150)
    expect(100 * view.k + view.y).toBeCloseTo(120)
  }
  expect(glide(from, { ...from, x: 90 }, 0.5).x).toBe(70)
})
