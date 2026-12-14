import Link from "next/link";

// The catalogue's most common styles (packages/contracts/src/artwork-styles.ts), so every tile opens a full page.
const styles = [
  { label: "Oil Painting", className: "bg-accent-soft text-accent-foreground" },
  { label: "Ink Painting", className: "bg-surface-strong text-foreground" },
  { label: "Tempera", className: "bg-primary text-primary-foreground" },
  { label: "Watercolor", className: "bg-muted text-foreground" },
  { label: "Mixed Media", className: "bg-border text-foreground" },
  { label: "Contemporary", className: "bg-foreground text-inverse" },
];

export function StyleTiles() {
  return (
    <div data-reveal-stagger="" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {styles.map((style) => (
        <Link
          key={style.label}
          href={`/artworks?style=${encodeURIComponent(style.label)}`}
          className={`focus-ring flex aspect-[4/5] flex-col items-center justify-center gap-1 rounded-lg transition-transform duration-normal hover:-translate-y-1 ${style.className}`}
        >
          <span className="font-display text-h3">{style.label}</span>
        </Link>
      ))}
    </div>
  );
}
