export function seconds(time: string): number {
  const [hours, minutes, secs] = time.split(":").map(Number)
  return hours * 3600 + minutes * 60 + secs
}

export function formatSeconds(total: number): string {
  const hours = Math.floor(total / 3600) % 24
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return [hours, minutes, secs].map((part) => String(part).padStart(2, "0")).join(":")
}

export function xAt(t: number, start: number, end: number, width: number): number {
  return 48 + ((width - 96) * (t - start)) / Math.max(1, end - start)
}
