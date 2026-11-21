// A template (not a layout) remounts on every navigation, which replays this short fade between admin pages.
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <div className="fade-in h-full">{children}</div>;
}
