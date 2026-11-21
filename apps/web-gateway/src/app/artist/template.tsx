// A template (not a layout) remounts on every navigation, which replays this short fade between workspace pages (as in /admin).
export default function ArtistTemplate({ children }: { children: React.ReactNode }) {
  return <div className="fade-in h-full">{children}</div>;
}
