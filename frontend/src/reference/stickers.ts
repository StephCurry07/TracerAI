export const GL: Record<string, (color: string) => string> = {
  circle: (c) =>
    `<circle r="5.600" fill="none" stroke="${c}" stroke-width="3.200"/>`,
  stripes: (c) =>
    `<path d="M-5-6v12M0-6v12M5-6v12" stroke="${c}" stroke-width="3"/>`,
  star: (c) =>
    `<path d="M0-8.5 2.4-3l6 .6-4.5 4L5.2 7.6 0 4.5-5.2 7.6l1.3-6-4.5-4 6-.6z" fill="${c}"/>`,
  triangle: (c) => `<path d="M0-7 7.5 6h-15z" fill="${c}"/>`,
}

export function glMarkup(marking: string, color: string): string {
  const draw = GL[marking]
  if (draw) return draw(color)
  return `<circle r="5.600" fill="none" stroke="${color}" stroke-width="3.200"/>`
}
