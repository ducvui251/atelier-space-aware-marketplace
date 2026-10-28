type Data = Record<string, unknown>;
export interface ExhibitionNotice { title: string; body?: string; link?: string }

const text = (value: unknown) => String(value ?? "");

/** Notification text for private group exhibitions; null when the type is not one of theirs. */
export function exhibitionNotice(type: string, data: Data): ExhibitionNotice | null {
  const room = `/exhibitions/manage/${encodeURIComponent(text(data.exhibitionId))}`;
  switch (type) {
    case "exhibition_invited":
      return { title: `Lời mời tham gia triển lãm: ${text(data.exhibitionTitle)}`, body: `${text(data.hostName) || "Một nghệ sĩ"} mời bạn vào nhóm triển lãm riêng này.`, link: "/exhibitions/invitations" };
    case "exhibition_invite_responded":
      return { title: data.accepted ? `${text(data.artistName)} đã tham gia ${text(data.exhibitionTitle)}` : `${text(data.artistName)} đã từ chối lời mời vào ${text(data.exhibitionTitle)}`, link: room };
    case "exhibition_member_removed":
      if (data.wasInvited) return { title: `Lời mời vào triển lãm ${text(data.exhibitionTitle)} đã được thu hồi` };
      return { title: `Bạn đã bị loại khỏi triển lãm ${text(data.exhibitionTitle)}`, body: `${Number(data.placementsRemoved ?? 0)} tranh của bạn đã được gỡ khỏi phòng.` };
    case "exhibition_filled_host":
      return { title: `${text(data.title)}: đã đủ tranh`, body: "Tất cả vị trí đã có tranh. Bạn có thể mở triển lãm cho mọi người xem.", link: room };
    default:
      return null;
  }
}
