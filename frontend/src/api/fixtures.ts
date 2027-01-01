import ambiguous from "../../../fixtures/ambiguous.json"
import blurred from "../../../fixtures/blurred.json"
import exact from "../../../fixtures/exact.json"
import five from "../../../fixtures/five.json"
import inconsistent from "../../../fixtures/inconsistent.json"
import venue2 from "../../../fixtures/venue2.json"
import witness from "../../../fixtures/witness.json"

import type { FixturePair } from "./contracts"

export const FIXTURE_NAMES = [
  "ambiguous",
  "witness",
  "five",
  "blurred",
  "exact",
  "inconsistent",
  "venue2",
] as const

export type FixtureName = (typeof FIXTURE_NAMES)[number]

export const FIXTURES: Record<FixtureName, FixturePair> = {
  ambiguous: ambiguous as FixturePair,
  witness: witness as FixturePair,
  five: five as FixturePair,
  blurred: blurred as FixturePair,
  exact: exact as FixturePair,
  inconsistent: inconsistent as FixturePair,
  venue2: venue2 as FixturePair,
}

export function getFixture(name: FixtureName): FixturePair {
  return FIXTURES[name]
}

export function isFixtureName(value: string): value is FixtureName {
  return (FIXTURE_NAMES as readonly string[]).includes(value)
}
