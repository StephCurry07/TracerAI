/**
 * Explicit sample replay over the seven shared fixtures.
 *
 * One canonical copy lives at the repository root: `fixtures/*.json`. They are
 * imported with explicit paths, never copied, so sample mode can never drift
 * from the contract. Sample mode is stored beside each upload and is clearly
 * labelled as a replay in the header.
 */
import ambiguous from '../../../fixtures/ambiguous.json'
import blurred from '../../../fixtures/blurred.json'
import exact from '../../../fixtures/exact.json'
import five from '../../../fixtures/five.json'
import inconsistent from '../../../fixtures/inconsistent.json'
import venue2 from '../../../fixtures/venue2.json'
import witness from '../../../fixtures/witness.json'
import type { SolveRequest, SolveResult } from './contracts'

export type VenueId = 'venue1' | 'venue2'

/** A fixture pair: the reviewed request plus Dev A's expected response. */
export interface FixtureCase {
  id: FixtureId
  label: string
  venue: VenueId
  /** What the operator should see, in one line. */
  expectation: string
  request: SolveRequest
  response: SolveResult
}

interface RawPair {
  request: SolveRequest
  response: SolveResult
}

// JSON imports widen string literals; the pair is asserted once here so every
// consumer downstream is fully typed.
const raw = {
  ambiguous: ambiguous as unknown as RawPair,
  witness: witness as unknown as RawPair,
  five: five as unknown as RawPair,
  blurred: blurred as unknown as RawPair,
  exact: exact as unknown as RawPair,
  inconsistent: inconsistent as unknown as RawPair,
  venue2: venue2 as unknown as RawPair,
}

export const FIXTURE_IDS = [
  'ambiguous',
  'witness',
  'five',
  'blurred',
  'exact',
  'inconsistent',
  'venue2',
] as const

export type FixtureId = (typeof FIXTURE_IDS)[number]

const META: Record<
  FixtureId,
  { label: string; venue: VenueId; expectation: string }
> = {
  ambiguous: {
    label: 'Ambiguous · base clock range',
    venue: 'venue1',
    expectation: '4 scenarios / 2 assignments · inconclusive',
  },
  witness: {
    label: 'Witness added',
    venue: 'venue1',
    expectation: '4 scenarios / 2 assignments · one matching route',
  },
  five: {
    label: 'Exactly +5 s',
    venue: 'venue1',
    expectation: '2 scenarios / 2 assignments · inconclusive',
  },
  blurred: {
    label: 'Blurred calibration +6 to +7',
    venue: 'venue1',
    expectation: '2 scenarios / 1 assignment · verified',
  },
  exact: {
    label: 'Exact flash +7 s',
    venue: 'venue1',
    expectation: '1 scenario / 1 assignment · verified',
  },
  inconsistent: {
    label: 'Contradictory travel bound',
    venue: 'venue1',
    expectation: '0 scenarios · inconsistent',
  },
  venue2: {
    label: 'Second venue · exact flash',
    venue: 'venue2',
    expectation: '1 scenario / 1 assignment · misrouted',
  },
}

/** Ordered as the walkthrough runs: ambiguity, then evidence, then venue two. */
export const FIXTURES: readonly FixtureCase[] = FIXTURE_IDS.map((id) => ({
  id,
  ...META[id],
  request: raw[id].request,
  response: raw[id].response,
}))

/** The sample each venue starts from. */
export const DEFAULT_FIXTURE_BY_VENUE: Record<VenueId, FixtureId> = {
  venue1: 'ambiguous',
  venue2: 'venue2',
}

export function fixtureById(id: FixtureId): FixtureCase {
  const found = FIXTURES.find((fixture) => fixture.id === id)
  if (!found) throw new Error(`Unknown fixture: ${id}`)
  return found
}

export function fixturesForVenue(venue: VenueId): readonly FixtureCase[] {
  return FIXTURES.filter((fixture) => fixture.venue === venue)
}

/** Structural clone so edits never mutate the imported fixture. */
export function cloneRequest(request: SolveRequest): SolveRequest {
  return structuredClone(request)
}
