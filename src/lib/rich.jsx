import { Fragment } from "react";
import Ink from "../components/Ink.jsx";

/**
 * Renders config strings with light markup:
 *   **bold**        → <strong>
 *   *accent*        → highlighted in the accent color
 *   __underline__   → hand-drawn ink underline (cobalt)
 *   ((circle))      → hand-drawn ink circle (orange)
 *   ==highlight==   → hand-drawn marker highlight
 * Marks can wrap other markup, e.g. ((**#1 in Canada**)).
 *
 * `underline="double"` gives headings a bolder two-stroke underline.
 */
const TOKEN = /(\*\*[^*]+?\*\*|\*[^*]+?\*|__.+?__|\(\(.+?\)\)|==.+?==)/g;

export default function Rich({ text, underline = "underline" }) {
  if (!text) return null;
  const parts = String(text).split(TOKEN);
  return parts.map((part, i) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**"))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 4 && part.startsWith("__") && part.endsWith("__"))
      return (
        <Ink key={i} type={underline}>
          <Rich text={part.slice(2, -2)} />
        </Ink>
      );
    if (part.length > 4 && part.startsWith("((") && part.endsWith("))"))
      return (
        <Ink key={i} type="circle" color="var(--accent-2)">
          <Rich text={part.slice(2, -2)} />
        </Ink>
      );
    if (part.length > 4 && part.startsWith("==") && part.endsWith("=="))
      return (
        <Ink key={i} type="highlight">
          <Rich text={part.slice(2, -2)} />
        </Ink>
      );
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*"))
      return (
        <span key={i} className="accent-text">
          {part.slice(1, -1)}
        </span>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}
