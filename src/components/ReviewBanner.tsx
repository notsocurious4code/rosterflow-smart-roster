import { Button } from './Button.tsx'

export function ReviewBanner({
  mode,
  draftLabel,
  publishedLabel,
  warning,
  onShowDraft,
  onShowPublished,
}: {
  mode: 'draft' | 'published'
  draftLabel: string | null
  publishedLabel: string
  warning: string | null
  onShowDraft: () => void
  onShowPublished: () => void
}) {
  if (!draftLabel) return null
  if (mode === 'draft') {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
        <p className="text-sm font-medium text-amber-950">
          Draft for {draftLabel}. The published {publishedLabel} roster is unchanged.
        </p>
        {warning && <p className="mt-1 text-sm text-amber-950">{warning}</p>}
        <div className="mt-3">
          <Button onClick={onShowPublished}>View published roster</Button>
        </div>
      </section>
    )
  }
  return (
    <section className="rounded-xl border border-line bg-white px-5 py-4 shadow-sm">
      <p className="text-sm text-ink">
        Showing the published {publishedLabel} roster. A draft for {draftLabel} is waiting for review.
      </p>
      <div className="mt-3">
        <Button onClick={onShowDraft}>View draft</Button>
      </div>
    </section>
  )
}
