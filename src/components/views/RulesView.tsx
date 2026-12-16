import type { Entrance } from "@/lib/terminal/entrance";
import { parseRules } from "@/lib/terminal/rules";
import Sheet, { SheetRow } from "./Sheet";

export function RulesView({
  text,
  entrance,
}: {
  text: string;
  entrance?: Entrance;
}) {
  const { intro, rules } = parseRules(text);
  return (
    <Sheet
      title="reglas"
      note="léelas antes de empezar"
      color="#ffb000"
      entrance={entrance}
    >
      {intro && <p>{intro}</p>}
      {rules.length === 0 ? (
        <p>Todavía no hay reglas publicadas.</p>
      ) : (
        <ol>
          {rules.map((rule, i) => (
            <SheetRow
              key={i}
              mark={String(i + 1).padStart(2, "0")}
              text={rule}
            />
          ))}
        </ol>
      )}
    </Sheet>
  );
}
