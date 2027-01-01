import { SAMPLE_SCENES, type SampleScene } from '@/reference/samples'

/**
 * Scenarios: every data/Scene-XX already extracted and reviewed, so a demo can
 * jump straight to it. Loading one behaves exactly like a saved review: solve,
 * explain, timeline, what-ifs, Review, Undo and Reset all stay live.
 */
export function SamplePicker({
  onPick,
}: {
  onPick: (scene: SampleScene) => void
}) {
  return (
    <div className="sample-picker">
      <p className="m sample-intro">
        Reviewed scenarios from the test pack. Each loads its stills and
        confirmed evidence instantly, then solves live. Every field stays
        editable in Review stills.
      </p>
      <ul className="sample-list">
        {SAMPLE_SCENES.map((scene) => (
          <li key={scene.id}>
            <button
              type="button"
              className="sample-row"
              onClick={() => onPick(scene)}
            >
              <span className="sample-thumb" aria-hidden="true">
                <img src={scene.images.E01} alt="" loading="lazy" />
                <img src={scene.images.E03} alt="" loading="lazy" />
              </span>
              <span className="sample-text">
                <span className="sample-title">
                  <span className="sample-n">{scene.number}</span>
                  {scene.title}
                </span>
                <span className="sample-story">{scene.story}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
