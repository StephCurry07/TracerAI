import type { Arrival, Departure, Scenario, SolveRequest } from '@/api/contracts'
import {
  currentScenario,
  findAt,
  goodTime,
  hms,
  isExcluded,
  nv,
  sec,
  type FullSolveResult,
  type ViewState,
} from './model'
import { glMarkup } from './stickers'

export const YD = 134
export const YK = 314

export interface TimelineLayout {
  W: number
  lo: number
  hi: number
  kx: number
  X: (t: number) => number
  xRec: (r: Departure | Arrival) => number
}

export function computeLayout(
  base: ViewState['base'],
  offsets: readonly number[],
  shown: number,
  stageWidth: number,
): TimelineLayout {
  const times = [
    ...base.departures
      .filter((record) => goodTime(record.time))
      .map((record) => sec(record.time)),
    ...base.arrivals
      .filter((record) => goodTime(record.time))
      .flatMap((record) => offsets.map((offset) => sec(record.time) - offset)),
  ]
  const lo = times.length ? Math.min(...times) - 1 : 0
  const hi = times.length ? Math.max(...times) + 1 : 13
  const W = stageWidth
  const span = Math.max(1, hi - lo)
  const kx = (W - 180) / span
  const X = (t: number) => 28 + ((W - 180) * (t - lo)) / span
  const xRec = (record: Departure | Arrival) => {
    if (goodTime(record.time)) {
      const isArrival = 'destination' in record
      return X(sec(record.time) - (isArrival ? shown : 0))
    }
    const isArrival = 'destination' in record
    return X(
      lo +
        (isArrival
          ? 8 + base.arrivals.indexOf(record as Arrival) * 3
          : 1 + base.departures.indexOf(record as Departure) * 4),
    )
  }
  return { W, lo, hi, kx, X, xRec }
}

export function buildTimelineSvg({
  S,
  R,
  Q,
  shown,
  hov,
  playT,
  layout,
}: {
  S: ViewState
  R: FullSolveResult | null
  Q: SolveRequest
  shown: number
  hov: string | null
  playT: number | null
  layout: TimelineLayout
}): string {
  const b = S.base
  const O = b.clock.offsets
  const { W, lo, hi, kx, X, xRec } = layout
  const records: (Departure | Arrival)[] = [...b.departures, ...b.arrivals]
  const dep = (id: string) => b.departures.find((d) => d.id === id)
  const arr = (id: string) => b.arrivals.find((a) => a.id === id)
  const di = (id: string) => (dep(id)?.item === 'projector' ? 0 : 1)

  let g =
    '<defs><clipPath id="cp"><rect y="' +
    YD +
    '" width="' +
    W +
    '" height="' +
    (YK - YD) +
    '"/></clipPath></defs>'

  if (hi - lo < 90) {
    const end = lo + Math.ceil(W / Math.max(0.0001, kx))
    for (let t = lo; t <= end; t++) {
      g += `<path d="M${X(t)} ${YD - 7}v7" stroke="var(--ctl)"/>`
      if ((t - lo) % 2 === 1) {
        g += `<text x="${X(t)}" y="${YD - 12}" text-anchor="middle">${
          t === lo + 1 ? hms(t) : ':' + hms(t).slice(6)
        }</text>`
      }
    }
    if (O.length > 0) {
      for (
        let t = lo + O[0] - 2;
        t <= end + O[O.length - 1] + 2;
        t++
      ) {
        const p = X(t - shown)
        if (p < -20 || p > W + 20) continue
        g += `<path d="M${p} ${YK}v7" stroke="var(--ctl)"/>`
        if ((t - lo) % 2 === 0 && p > 250) {
          g += `<text x="${p}" y="${YK + 21}" text-anchor="middle">:${hms(t).slice(6)}</text>`
        }
      }
    }
  }

  const nodes = () => {
    for (const r of records) {
      const isArrival = 'destination' in r
      g += `<circle cx="${xRec(r)}" cy="${isArrival ? YK : YD}" r="6" fill="${
        isArrival ? 'var(--ink)' : `var(--i${di(r.id)})`
      }" stroke="var(--bg)" stroke-width="2"/>`
    }
  }

  const s: Scenario | undefined =
    R && R.scenarios.length
      ? findAt(R, S.k, Math.round(shown)) ?? currentScenario(S, R)
      : undefined

  if (s) {
    const m = Q.travel
    const fan = b.departures
      .map((d) => {
        if (!goodTime(d.time)) return ''
        const a = X(sec(d.time))
        const on = !hov || hov === d.id
        const color = `var(--i${di(d.id)})`
        const l = X(sec(d.time) + m.min)
        const r = X(sec(d.time) + m.max)
        return `<path d="M${a} ${YD}L${l} ${YK}H${r}z" fill="${color}" opacity="${
          on ? 0.13 : 0.03
        }"/><path d="M${a} ${YD}L${l} ${YK}M${a} ${YD}L${r} ${YK}" stroke="${color}" stroke-opacity="${
          on ? 0.5 : 0.1
        }"/>`
      })
      .join('')
    g += `<g clip-path="url(#cp)">${fan}</g>`

    const ln = (
      l: Scenario['legs'][number],
      sc: Scenario,
      main: boolean,
      pairIndex: number,
    ) => {
      const d = dep(l.departureId)
      const a = arr(l.arrivalId)
      if (!d || !a || !goodTime(d.time) || !goodTime(a.time)) return ''
      const x1 = xRec(d)
      const x2 = xRec(a)
      const seconds = sec(a.time) - shown - sec(d.time)
      const no =
        seconds < m.min - 1e-6 || seconds > m.max + 1e-6
      const ex = isExcluded(S, Q, sc.offset)
      const dim = Boolean(hov && hov !== d.id && hov !== l.arrivalId)
      const color = no
        ? 'var(--red)'
        : ex
          ? 'var(--ctl)'
          : `var(--i${di(d.id)})`
      const dx = x2 - x1
      const dy = YK - YD
      const playing = playT !== null
      const q =
        playing && main && playT !== null
          ? Math.max(0, Math.min(1, dx === 0 ? 1 : (X(playT) - x1) / dx))
          : 1
      const dimOpacity = dim ? 0.25 : 1
      let o = `<path class="h" data-pair="${pairIndex}" d="M${x1} ${YD}L${x2} ${YK}"/>`
      if (playing && main) {
        o += `<path d="M${x1} ${YD}L${x2} ${YK}" fill="none" stroke="${color}" stroke-width="1.4" opacity="${
          dim ? 0.08 : 0.16
        }"/>`
        if (q > 0) {
          const px = x1 + dx * q
          const py = YD + dy * q
          const seg = `M${x1} ${YD}L${px} ${py}`
          if (!no) {
            o += `<path d="${seg}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" opacity="${
              dim ? 0.05 : 0.16
            }"/>`
          }
          o += `<path d="${seg}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linecap="round" ${
            no ? 'stroke-dasharray="9 7"' : ''
          } opacity="${dimOpacity}"/>`
        }
      } else {
        o += `<path d="M${x1} ${YD}L${x2} ${YK}" fill="none" stroke="${
          main ? color : 'var(--ctl)'
        }" stroke-width="${main ? 3.5 : 1.2}" ${
          no || !main
            ? `stroke-dasharray="${main ? '9 7' : '3 5'}"`
            : ''
        } opacity="${dimOpacity}"/>`
      }
      if (main) {
        const t =
          s.legs[0].arrivalId > s.legs[1].arrivalId ? 0.3 : 0.62
        if (!playing || q >= t) {
          const px = x1 + dx * t
          const py = YD + dy * t
          const tt =
            nv(`${Math.round(seconds)} s`) +
            (no
              ? `, ${seconds < m.min ? 'needs ' + m.min : 'limit ' + m.max}`
              : '')
          const w = tt.length * 8.4 + 10
          o += `<g transform="translate(${px} ${py})" opacity="${dimOpacity}"><rect x="${-w / 2}" y="-13" width="${w}" height="26" fill="var(--bg)"/><text y="5.500" text-anchor="middle" style="font-size:16px;font-weight:600;fill:${color}">${tt}</text></g>`
          if (no) {
            o += `<path d="M${x2 - 9} ${YK - 20}l18 18m1-19-20 20" stroke="var(--red)" stroke-width="3.500" stroke-linecap="round"/>`
          }
        }
      }
      return o
    }

    const ot = findAt(R, 1 - S.k, s.offset)
    if (ot) {
      g += ot.legs
        .map((leg) => ln(leg, ot, false, 1 - S.k))
        .join('')
    }
    g += s.legs.map((leg) => ln(leg, s, true, S.k)).join('')
    nodes()

    if (playT !== null) {
      const nowX = X(playT)
      g += `<path d="M${nowX} 0V454" stroke="var(--i0)" stroke-width="8" opacity="0.12"/>`
      g += `<path d="M${nowX} 0V454" stroke="var(--ink)" stroke-width="1.500"/>`
      for (const l of s.legs) {
        const d = dep(l.departureId)
        const a = arr(l.arrivalId)
        if (!d || !a) continue
        const x1 = xRec(d)
        const x2 = xRec(a)
        const denom = x2 - x1
        const q = denom === 0 ? 1 : Math.min(1, (X(playT) - x1) / denom)
        if (q < 0) continue
        const tx = x1 + denom * q
        const ty = YD + (YK - YD) * q
        g += `<circle cx="${tx}" cy="${ty}" r="21" fill="var(--i${di(
          d.id,
        )})" opacity="0.16"/>`
        g += `<g transform="translate(${tx} ${ty})"><rect x="-17" y="-15" width="34" height="30" fill="var(--i${di(
          d.id,
        )})" stroke="var(--bg)" stroke-width="2"/>${glMarkup(
          d.marking,
          'var(--bg)',
        )}</g>`
      }
    }
  }

  if (!s) nodes()
  return g
}
