/** The exhibition's own track if it still exists, else the homepage track if it still exists, else silence. */
export function chooseTrack(input: {
  homeTrackId: string | null;
  exhibitionTrackId?: string | null;
  tracks: { id: string; title: string }[];
}): { id: string; title: string } | null {
  const find = (id: string | null | undefined) => (id ? input.tracks.find((track) => track.id === id) : undefined);
  const track = find(input.exhibitionTrackId) ?? find(input.homeTrackId);
  return track ? { id: track.id, title: track.title } : null;
}
