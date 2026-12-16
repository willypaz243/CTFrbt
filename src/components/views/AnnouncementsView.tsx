import { ANNOUNCEMENT_COLOR, type Announcement } from "@/lib/notifications";
import type { Entrance } from "@/lib/terminal/entrance";
import Sheet, { SheetRow } from "./Sheet";

function timeOf(createdAt: string): string {
  const date = new Date(createdAt);
  const today = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString("es", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (today) return time;
  const day = date.toLocaleDateString("es", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${day}\n${time}`;
}

/** Everything announced so far, the newest first. */
export function AnnouncementsView({
  announcements,
  entrance,
}: {
  announcements: Announcement[];
  entrance: Entrance;
}) {
  return (
    <Sheet
      title="anuncios"
      note="de los organizadores"
      color={ANNOUNCEMENT_COLOR}
      entrance={entrance}
    >
      {announcements.length === 0 ? (
        <p>Todavía no hay anuncios.</p>
      ) : (
        <ol>
          {announcements.map(({ id, title, content, createdAt }) => (
            <SheetRow
              key={id}
              mark={timeOf(createdAt)}
              title={title}
              text={content}
            />
          ))}
        </ol>
      )}
    </Sheet>
  );
}
