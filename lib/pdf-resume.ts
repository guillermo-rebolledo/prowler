import type { StructuredTextItem } from "unpdf";

type PdfLine = { text: string; x: number; y: number; fontSize: number };

const listMarker = /^[-*•·●▪◦‣]\s+/u;
const sectionHeadings = [
  /^(?:work |professional |relevant )?experience$/i,
  /^(?:technical |core )?skills$/i,
  /^(?:selected )?projects$/i,
  /^(?:professional )?summary$/i,
  /^(?:(?:career|key|selected) )?(?:strengths|impact|highlights|achievements|accomplishments)$/i,
  /^(?:education|certifications)$/i,
];

/** A visual wrap produces an extra PDF line, but a résumé bullet can span several lines. */
export function pdfResumeText(pages: StructuredTextItem[][]) {
  const entries: string[] = [];

  for (const items of pages) {
    let line: PdfLine | undefined;
    let previous: PdfLine | undefined;
    let bulletStart: PdfLine | undefined;

    function finishLine() {
      if (!line) return;
      const current = line;
      line = undefined;
      const text = current.text.trim();
      if (!text) return;
      const label = text.replace(/\s*:$/, "");
      if (sectionHeadings.some((heading) => heading.test(label))) {
        previous = undefined;
        bulletStart = undefined;
        return;
      }

      const bullet = listMarker.test(text);
      const continuation = /^\p{Ll}/u.test(text);
      if (previous && !bullet) {
        const fontSize = previous.fontSize;
        const gap = previous.y - current.y;
        const sameStyle = Math.abs(current.fontSize - fontSize) <= fontSize * 0.15;
        const nextLine = gap > 0 && gap <= fontSize * 1.65 && sameStyle;
        const sameIndent = Math.abs(current.x - previous.x) <= fontSize * 0.25;
        const hangingIndent = bulletStart && current.x > bulletStart.x + fontSize * 0.25
          && current.x <= bulletStart.x + fontSize * 3;
        if (nextLine && (hangingIndent || (sameIndent && continuation && !/[.!?]$/.test(previous.text.trim())))) {
          entries[entries.length - 1] += ` ${text}`;
          previous = current;
          return;
        }
      }

      entries.push(text.replace(listMarker, ""));
      previous = current;
      bulletStart = bullet ? current : undefined;
    }

    for (const item of items) {
      const text = item.str.replaceAll("\u0000", "");
      // PDF.js can report a new baseline without marking the preceding item as end of line.
      if (line && text.trim() && Math.abs(line.y - item.y) > line.fontSize * 0.4) finishLine();
      if (line) line.text += text;
      else if (text.trim()) line = { text, x: item.x, y: item.y, fontSize: item.fontSize };
      if (item.hasEOL) finishLine();
    }
    finishLine();
  }
  return entries.join("\n");
}
