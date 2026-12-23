export default function AppLoading() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3 rounded-lg border border-border bg-surface-1 p-8" aria-busy="true">
      <div className="h-3 w-24 animate-pulse rounded-full bg-surface-3" />
      <div className="h-7 w-40 animate-pulse rounded-md bg-surface-3" />
      <div className="h-3 w-full animate-pulse rounded-full bg-surface-2" />
      <div className="h-3 w-2/3 animate-pulse rounded-full bg-surface-2" />
      <span className="sr-only">Loading</span>
    </div>
  )
}
