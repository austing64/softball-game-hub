import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** A player's name, linked to their story. */
export default function PlayerLink({
  id,
  children,
  className = ''
}: {
  id: number
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <Link to={`/players/${id}`} className={`hover:underline ${className}`} title="Player story">
      {children}
    </Link>
  )
}
