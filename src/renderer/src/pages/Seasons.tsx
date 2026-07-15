import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Season } from '@shared/types'
import { Banner, Button, Card, Empty, Input, Loading, PageHeader } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

const STATUS_LABEL: Record<Season['status'], string> = {
  setup: 'Not started',
  regular: 'Regular season',
  playoffs: 'Playoffs',
  complete: 'Complete'
}

const STATUS_STYLE: Record<Season['status'], string> = {
  setup: 'text-chalk/40',
  regular: 'text-field-600',
  playoffs: 'text-clay',
  complete: 'text-chalk/60'
}

export default function Seasons(): JSX.Element {
  const seasons = useApi(() => window.api.seasons.list())
  const { run, busy, error, clearError } = useAction()
  const [name, setName] = useState('')

  const create = (): void => {
    const trimmed = name.trim()
    if (!trimmed) return
    void run(async () => {
      await window.api.seasons.create(trimmed)
      setName('')
      seasons.reload()
    })
  }

  const remove = (season: Season): void => {
    void run(async () => {
      await window.api.seasons.remove(season.id)
      seasons.reload()
    })
  }

  return (
    <>
      <PageHeader title="Seasons" subtitle="Each season is a double round robin, then a top-4 playoff." />

      {error && <Banner message={error} onDismiss={clearError} />}

      <Card className="mb-6 flex gap-2 p-4">
        <Input value={name} onChange={setName} placeholder="e.g. Summer 2026" className="flex-1" />
        <Button variant="primary" onClick={create} disabled={busy || !name.trim()}>
          New season
        </Button>
      </Card>

      {seasons.loading ? (
        <Loading />
      ) : seasons.data?.length === 0 ? (
        <Empty>No seasons yet. Create one once you have at least four teams.</Empty>
      ) : (
        <div className="space-y-2">
          {seasons.data?.map((season) => (
            <Card key={season.id} className="flex items-center justify-between p-4">
              <div>
                <Link
                  to={`/seasons/${season.id}`}
                  className="font-medium hover:text-field-600 hover:underline"
                >
                  {season.name}
                </Link>
                <p className={`text-xs ${STATUS_STYLE[season.status]}`}>
                  {STATUS_LABEL[season.status]}
                </p>
              </div>
              <div className="flex gap-2">
                <Link to={`/seasons/${season.id}`}>
                  <Button>Open</Button>
                </Link>
                <Button variant="danger" onClick={() => remove(season)} disabled={busy}>
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
