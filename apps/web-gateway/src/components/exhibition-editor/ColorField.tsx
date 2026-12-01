export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-caption text-muted-foreground">
      <span>{label}</span>
      <div className="flex items-center gap-2">
        <input className="size-9 cursor-pointer rounded border border-input bg-background p-1" type="color" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
        <code className="text-body-sm text-foreground">{value.toUpperCase()}</code>
      </div>
    </label>
  );
}
