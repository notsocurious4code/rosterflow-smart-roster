import type { ReactNode } from 'react'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'

export function SetupScreen({
  title,
  message,
  action,
}: {
  title: string
  message: string
  action?: ReactNode
}) {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-ink">
      <Card title="RosterFlow" description={title} className="w-full max-w-lg">
        <p className="text-sm text-ink">{message}</p>
        {action && <div className="mt-4">{action}</div>}
      </Card>
    </div>
  )
}

export function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="primary" onClick={onClick}>
      Retry
    </Button>
  )
}
