import { describe, expect, it } from "vitest";
import {
  createFreezeWarningNotification,
  unseenAnnouncements,
} from "@/lib/notifications";

const list = ["e", "d", "c", "b", "a"].map((id) => ({
  id,
  title: id,
  content: "",
  createdAt: "",
}));
const ids = (seen: string[]) =>
  unseenAnnouncements(list, seen).map(({ id }) => id);

describe("unseenAnnouncements", () => {
  it("shows only the newest to whoever arrives late", () => {
    expect(ids([])).toEqual(["e", "d", "c"]);
  });

  it("does not bring back older ones as the new ones are closed", () => {
    expect(ids(["d"])).toEqual(["e", "c"]);
    expect(ids(["e", "d", "c"])).toEqual([]);
  });
});

it("warns again when the freeze arrives", () => {
  const soon = createFreezeWarningNotification(5, 1000);
  const now = createFreezeWarningNotification(0, 1000);
  expect(soon.id).not.toBe(now.id);
  expect(createFreezeWarningNotification(4, 1000).id).toBe(soon.id);
});
