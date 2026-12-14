/**
 * A saved layout is named after its room preset until the buyer renames it. Until then it is shown by the artwork's title,
 * afterwards by the chosen name; the room line always says which preset it is.
 */
export function layoutLabels(room: { name: string; roomType: string }, artworkTitle: string, presets: { id: string; name: string }[]): { title: string; roomName: string } {
  const preset = presets.find((p) => p.id === room.roomType)?.name;
  if (!preset || room.name === preset) return { title: artworkTitle, roomName: room.name };
  return { title: room.name, roomName: preset };
}
