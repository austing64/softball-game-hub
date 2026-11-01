import { useEffect, type ReactNode } from 'react'
import type { OutcomeKind, Pitch, PitchKind } from '@shared/types'
import { POSITIONS } from '@shared/types'
import type { ScoreCell, Segment } from '@shared/engine/scorecard'
import { ScoreBox } from './Scorecard'

/**
 * The how-to sheet behind the scorebook's "i" button: how to score a game on the scoring
 * panel, and how to read every mark the sheet makes. The example boxes are drawn by the same
 * component as the real sheet, so the legend can never disagree with it.
 */

function pitches(kinds: string): Pitch[] {
  const map: Record<string, PitchKind> = { b: 'ball', s: 'strike', f: 'foul', x: 'in_play' }
  return [...kinds].map((k, i) => ({ seq: i + 1, kind: map[k] }))
}

function cell(
  outcome: OutcomeKind,
  notation: string,
  patch: Partial<ScoreCell> & { segments?: Segment[] } = {}
): ScoreCell {
  return {
    atBatId: 0,
    inning: 1,
    outcome,
    notation,
    pitches: [],
    balls: 0,
    strikes: 0,
    rbi: 0,
    segments: [],
    reached: 0,
    scored: false,
    outNo: null,
    outFrom: null,
    stranded: false,
    endsHalf: false,
    ...patch
  }
}

const EXAMPLES: { cell: ScoreCell; title: string; text: string }[] = [
  {
    cell: cell('single', '1B', {
      pitches: pitches('bsx'),
      segments: [
        { from: 0, to: 1, by: null },
        { from: 1, to: 2, by: 4 }
      ],
      stranded: true
    }),
    title: 'Single, moved up, stranded',
    text: '1B is circled. The line runs home → first, then on to second; the little 4 says the #4 hitter moved them there. No fill — they never scored.'
  },
  {
    cell: cell('walk', 'BB', {
      pitches: pitches('bbsbb'),
      segments: [
        { from: 0, to: 1, by: null },
        { from: 1, to: 2, by: 5 },
        { from: 2, to: 4, by: 6 }
      ],
      scored: true
    }),
    title: 'Walk that came around to score',
    text: 'BB circled; all three ball boxes slashed (ball four is the walk itself). The diamond is shaded in: a run. The #6 hitter drove them home.'
  },
  {
    cell: cell('homerun', 'HR', {
      pitches: pitches('fbx'),
      segments: [{ from: 0, to: 4, by: null }],
      scored: true,
      rbi: 2
    }),
    title: 'Two-run homer',
    text: 'HR circled, the whole diamond run and shaded. The two dots bottom-left are RBIs.'
  },
  {
    cell: cell('groundout', '6-3', { pitches: pitches('sx'), outNo: 1, outFrom: 0 }),
    title: 'Groundout, short to first',
    text: 'The play is written across the diamond: shortstop (6) threw to first (3). The red ① means it was the first out.'
  },
  {
    cell: cell('strikeout', 'K', { pitches: pitches('sbffs'), outNo: 2, outFrom: 0 }),
    title: 'Strikeout',
    text: 'K for a strikeout. Two strike boxes filled; the tick marks are fouls with two strikes.'
  },
  {
    cell: cell('single', '1B', {
      pitches: pitches('x'),
      segments: [{ from: 0, to: 1, by: null }],
      outNo: 2,
      outFrom: 1
    }),
    title: 'Thrown out on the bases',
    text: 'Reached on a single, then cut down going to second on a later play: the line stops in an X, with the out number in red.'
  },
  {
    cell: cell('flyout', 'F8', { pitches: pitches('bx'), outNo: 3, outFrom: 0, endsHalf: true }),
    title: 'Third out',
    text: 'Fly ball caught by the center fielder (F8). The red slash in the corner closes the inning.'
  },
  {
    cell: cell('error', 'E5', {
      pitches: pitches('x'),
      segments: [{ from: 0, to: 1, by: null }]
    }),
    title: 'Reached on an error',
    text: 'Safe at first because the third baseman (5) booted it. Not a hit, so nothing on the right is circled.'
  }
]

const NOTATION: [string, string][] = [
  ['6-3', 'Groundout: fielder 6 threw to fielder 3 for the out.'],
  ['3U', 'First baseman made the play unassisted.'],
  ['F8 · L6 · P4', 'Fly ball, line drive, or pop-up caught by that fielder.'],
  ['K', 'Strikeout.'],
  ['BB', 'Walk (base on balls).'],
  ['SF9', 'Sacrifice fly to right: an out, but the runner tagged and scored. Not an at-bat.'],
  ['E5', 'Reached on an error by fielder 5. Not a hit.'],
  ['FC', "Fielder's choice: the defense got a runner ahead instead of the batter."],
  ['1B 2B 3B HR', 'Single, double, triple, home run — circled on the right edge.']
]

const KEYS: [string, string][] = [
  ['B / S / F', 'Ball, strike, foul'],
  ['1 – 9', 'Pick who fielded it'],
  ['H D T R', 'Single, double, triple, homer'],
  ['W  E  C', "Walk, error, fielder's choice"],
  ['K G Y L P X', 'Strikeout, ground-, fly-, line-, popout, sac fly'],
  ['⌫ Backspace', 'Undo the last pitch, then the last play'],
  ['Ctrl + Z', 'Undo the last play'],
  ['Esc', 'Clear the fielder and runner picks']
]

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="mt-6">
      <h3 className="mb-2 border-b border-ink/30 pb-1 font-print text-xs font-semibold uppercase tracking-[0.2em] text-ink">
        {title}
      </h3>
      {children}
    </section>
  )
}

export default function ScorecardHelp({ onClose }: { onClose: () => void }): JSX.Element {
  // While this is open, keys belong to it — swallow them before the scoring shortcuts see
  // them, so reading the help can't record a play by accident. Esc closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 md:p-10"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="How to keep score"
        className="relative w-full max-w-4xl rounded-lg bg-paper p-6 text-graphite shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded px-2 py-1 font-print text-sm text-ink/60 hover:bg-paper-dark hover:text-ink"
          title="Close (Esc)"
        >
          ✕
        </button>
        <h2 className="font-pencil text-2xl text-ink">How to keep score</h2>
        <p className="mt-1 text-sm text-graphite/80">
          You enter each plate appearance on the scoring panel; this sheet fills itself in, the way you
          would in pencil on a paper scorebook. The line score, R/H/E, and every total update after each play.
        </p>

        <Section title="Scoring a plate appearance">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>
              <b>Pitches (optional).</b> Tap <b>Ball</b>, <b>Strike</b> or <b>Foul</b> as they happen. Ball four
              records a walk and strike three a strikeout on their own. A foul never makes strike three.
              Skip pitches entirely if you only care about results.
            </li>
            <li>
              <b>Who fielded it (optional).</b> Tap the fielder on the field, or press their number. This writes
              the notation — a groundout to short becomes <b>6-3</b>, a fly to center <b>F8</b>. Tap them again to
              unpick.
            </li>
            <li>
              <b>Runners (only when they did something unusual).</b> Runners advance automatically the standard
              way for each result. Tap a runner to cycle <b>auto → +1 base → +2 bases → OUT</b> when they took an
              extra base or were thrown out on the play.
            </li>
            <li>
              <b>The result.</b> Tap one button — Single, Groundout, Walk… — and the play is recorded. Picks
              clear and the next batter steps in.
            </li>
            <li>
              <b>Mistake?</b> <b>Undo last play</b> takes the whole plate appearance back, including any runs and
              rating changes it caused. Reset erases the game.
            </li>
          </ol>
          <p className="mt-2 text-sm text-graphite/80">
            Runs that score on the third out don&apos;t count when that out is the batter or a force out; a run
            that crossed before a runner was tagged out elsewhere still counts.
          </p>
        </Section>

        <Section title="Keyboard shortcuts">
          <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {KEYS.map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <kbd className="w-28 shrink-0 font-print font-semibold text-ink">{k}</kbd>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Reading a box">
          <div className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
            <p>
              <b>Top-left:</b> the count — three boxes for balls, two for strikes, ticks for extra fouls.
            </p>
            <p>
              <b>Right edge:</b> printed HR / 3B / 2B / 1B / BB. The one that happened is circled.
            </p>
            <p>
              <b>Lines:</b> every base the batter ran, in pencil. A number by a base is the batting-order spot of
              the hitter who moved them there.
            </p>
            <p>
              <b>Shaded diamond:</b> they scored a run.
            </p>
            <p>
              <b>Center:</b> how they were put out. <span className="text-redink">Red circle</span>: which out of the
              inning it was.
            </p>
            <p>
              <b>Dots, bottom-left:</b> RBIs. <span className="text-redink">Red corner slash</span>: the third out.
            </p>
            <p className="sm:col-span-2">
              The <span className="bg-[#fff3a8] px-1">yellow dashed box</span> is where the current batter&apos;s
              plate appearance will be written. If the lineup bats around, the inning gets a second column (4·2).
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EXAMPLES.map((ex) => (
              <div key={ex.title} className="flex gap-2">
                <div className="shrink-0 border border-ink/40 bg-paper">
                  <ScoreBox cell={ex.cell} livePitches={null} isLive={false} />
                </div>
                <div className="text-xs">
                  <p className="font-semibold text-ink">{ex.title}</p>
                  <p className="text-graphite/80">{ex.text}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Notation">
          <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {NOTATION.map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <span className="w-24 shrink-0 font-pencil text-ink">{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
          <p className="mb-1 mt-3 text-sm font-semibold text-ink">Position numbers</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {POSITIONS.map((p) => (
              <span key={p.num}>
                <b className="font-pencil text-ink">{p.num}</b> {p.label}
              </span>
            ))}
          </div>
        </Section>

        <Section title="Totals">
          <p className="text-sm">
            <b>Right columns</b>, per batter: AB (at-bats — walks and sac flies don&apos;t count), R, H, RBI, BB,
            K. <b>Bottom rows</b>, per inning: R runs, H hits, E errors made by the other team while this team
            batted, LOB runners left on base when the side was retired. The last cell of each row is the game
            total.
          </p>
        </Section>
      </div>
    </div>
  )
}
