import { Fragment } from "react";
import { parseChallengeText, type Inline } from "@/lib/challenge-text";

function Line({ parts }: { parts: Inline[] }) {
  return parts.map((part, i) =>
    part.kind === "code" ? (
      <code key={i}>{part.text}</code>
    ) : part.kind === "bold" ? (
      <strong key={i}>{part.text}</strong>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

function Lines({ lines }: { lines: Inline[][] }) {
  return lines.map((parts, i) => (
    <Fragment key={i}>
      {i > 0 && "\n"}
      <Line parts={parts} />
    </Fragment>
  ));
}

export default function ChallengeText({ text }: { text: string }) {
  return parseChallengeText(text).map((block, i) =>
    block.kind === "code" ? (
      <pre key={i}>{block.text}</pre>
    ) : block.kind === "quote" ? (
      <blockquote key={i}>
        <Lines lines={block.lines} />
      </blockquote>
    ) : (
      <p key={i}>
        <Lines lines={block.lines} />
      </p>
    ),
  );
}
