import type { BoxScore } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { Card, Table, Td } from './ui'
import PlayerLink from './PlayerLink'
import TeamLogo, { gameTeam } from './TeamLogo'

function positionCode(num: number): string {
  return POSITIONS.find((p) => p.num === num)?.code ?? String(num)
}

/** The line score across the top: runs by inning, then the R-H-E totals. */
export function LineScore({ box }: { box: BoxScore }): JSX.Element {
  const innings = box.line.away.map((_, i) => i + 1)

  const row = (side: 'away' | 'home'): JSX.Element => {
    const name = side === 'away' ? box.game.away_team_name : box.game.home_team_name
    const totals = box.totals[side]
    return (
      <tr>
        <td className="px-3 py-2">
          <span className="flex items-center gap-2 text-sm">
            <TeamLogo team={gameTeam(box.game, side)} size={22} />
            {name}
          </span>
        </td>
        {box.line[side].map((runs, i) => (
          <td key={i} className="px-2 py-2 text-center font-score text-sm">
            {/* A half-inning that was never played is a dash, not a zero — the home team
                doesn't bat in the bottom of the last inning if it's already ahead. */}
            {runs === null ? <span className="text-chalk/20">–</span> : runs}
          </td>
        ))}
        <td className="border-l border-field-700 px-2 py-2 text-center font-score text-sm font-semibold">
          {totals.r}
        </td>
        <td className="px-2 py-2 text-center font-score text-sm">{totals.h}</td>
        <td className="px-2 py-2 text-center font-score text-sm">{totals.e}</td>
      </tr>
    )
  }

  return (
    <Card className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-field-700 text-xs uppercase tracking-wider text-chalk/40">
            <th className="px-3 py-2 text-left font-medium">Team</th>
            {innings.map((n) => (
              <th key={n} className="px-2 py-2 text-center font-medium">
                {n}
              </th>
            ))}
            <th className="border-l border-field-700 px-2 py-2 text-center font-medium">R</th>
            <th className="px-2 py-2 text-center font-medium">H</th>
            <th className="px-2 py-2 text-center font-medium">E</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-field-800">
          {row('away')}
          {row('home')}
        </tbody>
      </table>
    </Card>
  )
}

function BattingTable({ box, side }: { box: BoxScore; side: 'away' | 'home' }): JSX.Element {
  const name = side === 'away' ? box.game.away_team_name : box.game.home_team_name
  return (
    <Card>
      <div className="flex items-center gap-2 border-b border-field-700 px-3 py-2 text-sm font-medium">
        <TeamLogo team={gameTeam(box.game, side)} size={22} />
        {name}
      </div>
      <Table head={['Batter', 'AB', 'R', 'H', 'RBI', 'BB', 'K']}>
        {box.batting[side].map((line) => (
          <tr key={line.player_id}>
            <Td align="left">
              <span className="text-chalk/40">{line.order_slot}</span>{' '}
              <PlayerLink id={line.player_id}>{line.player_name}</PlayerLink>{' '}
              <span className="text-xs text-chalk/30">{positionCode(line.position)}</span>
            </Td>
            <Td>{line.ab}</Td>
            <Td>{line.r}</Td>
            <Td>{line.h}</Td>
            <Td>{line.rbi}</Td>
            <Td>{line.bb}</Td>
            <Td>{line.k}</Td>
          </tr>
        ))}
      </Table>

      {box.pitching[side].length > 0 && (
        <Table head={['Pitcher', 'IP', 'H', 'R', 'BB', 'K', 'HR']}>
          {box.pitching[side].map((line) => (
            <tr key={line.player_id}>
              <Td align="left">
                <PlayerLink id={line.player_id}>{line.player_name}</PlayerLink>
              </Td>
              {/* Innings pitched in the traditional notation: 6.2 is six innings and two outs. */}
              <Td>{`${Math.floor(line.outs / 3)}.${line.outs % 3}`}</Td>
              <Td>{line.h}</Td>
              <Td>{line.r}</Td>
              <Td>{line.bb}</Td>
              <Td>{line.k}</Td>
              <Td>{line.hr}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export default function BoxScoreView({ box }: { box: BoxScore }): JSX.Element {
  return (
    <div className="space-y-4">
      <LineScore box={box} />
      <div className="grid gap-4 xl:grid-cols-2">
        <BattingTable box={box} side="away" />
        <BattingTable box={box} side="home" />
      </div>
    </div>
  )
}
