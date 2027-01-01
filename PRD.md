# TracerAI • Product requirements

HackOrbit 04 · 1–2 January 2027 · 24-hour build · v1

## The decision

A manager must decide whether to recall the north van. The desk camera sees a circle on the projector case and stripes on the mixer case. The loading camera sees plain backs. A volunteer thinks stripes went north. The porters could have overtaken each other.

**Success means the manager can see which case could be in the van, why a route was rejected, and what observation would change the decision.** The application advises the manager. It never contacts a driver.

## Walkthrough and acceptance criteria

| Step | What the operator does | What the application must show |
|---|---|---|
| 1. Inspect | Load the desk stills at 16:02:10 and 16:02:14 | Circle then stripes. With no dock observations, request the missing frames and withhold a verdict. |
| 2. Reconstruct | Add north at 16:02:23 and south at 16:02:26 | Both backs have unknown markings. Four of six timing scenarios survive across two assignments. Show both routes. |
| 3. Compare | Add “I think the stripes went north.” | Highlight the compatible route at +5 s. Keep all four feasible scenarios. Show no probability. |
| 4. Investigate | Ask which observation would help | Stripes can reach north only at +5 s. Test whether B is at least six seconds ahead. If exactly +5 s, seek a clear view of a loaded case marking. |
| 5. Resolve | Try a blurred calibration of +6 or +7 s | Two scenarios remain. Both put the projector north. Advise against recall. The precise travel times are still unknown. |
| 6. Verify | Use the same flash at 16:03:00 on A and 16:03:07 on B | One scenario remains. Projector to north took 6 s and mixer to south took 5 s. Stripes to north would take 2 s, below the 4 s minimum. |
| 7. Challenge | Remove calibration, then remove the witness | Restore the initial clock range and ambiguity. Removing testimony changes no feasible route. Reset restores the original observations. |
| 8. Transfer | Load the synthetic second venue | Different markings and reversed object order produce a recall decision without code changes. |

## What the operator sees

Use one investigation screen. Keep the current decision, target destination and reason visible above the fold. Show the original images and editable extraction results alongside a synchronized timeline. Each route opens its calculations and clickable evidence references. Label rejected routes with the specific violated bound. Use text and icons as well as color.

Show **distinct assignments** separately from **assignment and offset scenarios**. Two scenarios can support the same delivery. Preserve the recorded camera times alongside corrected times. Label route animations as possible reconstructions. Do not imply that the corridor was filmed.

| State | Meaning | Display |
|---|---|---|
| Incomplete | Required observations missing or unreviewed | Request review or missing input |
| Inconclusive | Feasible scenarios disagree about the target | Explain the uncertainty and suggest an observation if time allows |
| Verified | All feasible scenarios deliver the required item | Do not recall |
| Misrouted | Every feasible scenario delivers the wrong item | Recall |
| Inconsistent | Complete inputs yield zero feasible scenarios | Check timestamps, clock calibration and bounds |

No costs, deadlines or priors are given. The app can explain what would settle the question. It cannot claim that waiting is economically optimal.

## Scope and release order

1. **First working demo** — reviewed image or text input, evidence ledger, solver, stage controls, explanations with sources, next observation and two venues.
2. **Complete demo** — live vision extraction, animated timeline, what-if controls, evidence removal, validated AI explanations and labeled offline replay. Keep simulations separate from observed data.
3. **Optional** — compare an LLM baseline with independently labeled cases. Report measured results only.

Exclude production infrastructure, user accounts, operational cost optimization, automated dispatch and multi-camera tracking beyond this two-camera handoff.

## Ready to present

Run the walkthrough from a clean start. Confirm that a wrong extracted timestamp can be corrected, a hidden marking stays unknown and unplugging the model API still permits a full replay. Demonstrate a contradictory input, recovery by reset and the second venue. Every decision must be reproducible from visible evidence.

The organizer brief is the source for venue one. Venue two and the altered constraints are team-designed tests. See [technical architecture](TECHNICAL_ARCHITECTURE.md) for contracts and [team instructions](AGENTS.md) for ownership.

## Manager sign-off at CP3 and CP5

Use [the merge checklist](AGENTS.md). One teammate drives while the other predicts the outcome before each click. Record a screenshot or test result and the tested commit for each gate.

- [ ] With only desk evidence, the product asks for dock observations. No recall advice appears.
- [ ] With four stills, explain why the 4 s and 11 s trips are both legal. Adding testimony leaves four scenarios and two assignments.
- [ ] Ask what would settle the decision. The operator can explain why +5 s alone leaves ambiguity and why +6 to +7 s guarantees projector north.
- [ ] Read the exact flash result aloud. The identity stays the same and the two travel times become 6 s and 5 s.
- [ ] Explain the second venue’s recall using its actual item and destination. Reset to venue one and confirm no old evidence remains.

A teammate should be able to explain the result using a recorded observation, a calculation and the resulting action without reading the source code.
