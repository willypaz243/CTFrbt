"use client";

import { useEffect, useState } from "react";
import BackHome from "@/components/ui/BackHome";
import { RulesView } from "@/components/views/RulesView";
import { loadRules } from "@/lib/terminal/rules";

export default function Rules() {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loadRules().then(setText, () => setFailed(true));
  }, []);

  return (
    <>
      <BackHome />
      <div style={{ marginTop: "16px" }}>
        {failed && "No se pudieron cargar las reglas."}
        {text !== null && <RulesView text={text} />}
      </div>
    </>
  );
}
