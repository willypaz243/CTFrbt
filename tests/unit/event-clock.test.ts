import { describe, expect, it } from "vitest";
import { clockParts, eventClock, eventDate } from "@/lib/event-clock";

const times = {
  startTime: "2026-12-19T14:00:00Z",
  endTime: "2026-12-19T22:00:00Z",
};
const at = (date: string, event: Parameters<typeof eventClock>[0] = times) =>
  eventClock(event, Date.parse(date));

describe("eventClock", () => {
  it("counts down to the start, then to the end, and then stops", () => {
    expect(at("2026-12-19T13:59:30Z")).toEqual({
      label: "Empieza en",
      left: 30,
    });
    expect(at("2026-12-19T14:00:00Z")).toEqual({
      label: "En vivo, termina en",
      left: 8 * 3600,
    });
    expect(at("2026-12-19T22:00:00Z")).toEqual({
      label: "El evento terminó",
      left: null,
    });
  });

  it("does not count when there is no end or no date yet", () => {
    const open = { ...times, endTime: null };
    expect(at("2026-12-20T00:00:00Z", open)?.left).toBeNull();
    expect(at("2026-12-20T00:00:00Z", { ...open, startTime: null })).toBeNull();
  });
});

describe("clockParts", () => {
  it("splits the seconds and always has two digits", () => {
    expect(clockParts(4 * 86_400 + 18 * 3600 + 2 * 60 + 5)).toEqual([
      ["04", "días"],
      ["18", "horas"],
      ["02", "min"],
      ["05", "seg"],
    ]);
  });
});

describe("eventDate", () => {
  it("names the day once when it all happens in one", () => {
    const local = {
      startTime: new Date(2026, 11, 19, 10).toISOString(),
      endTime: new Date(2026, 11, 19, 18).toISOString(),
    };
    expect(eventDate(local)).toBe("sábado, 19 de diciembre, de 10:00 a 18:00");
    expect(eventDate({ ...local, endTime: null })).toBe(
      "sábado, 19 de diciembre, desde las 10:00",
    );
  });
});
