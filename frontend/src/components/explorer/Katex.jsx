import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// A LaTeX string drawn by KaTeX. `display` for a centred equation, otherwise inline.
export default function Katex({ tex, display = false, style }) {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html', strict: 'ignore' }), [tex, display]);
  const Tag = display ? 'div' : 'span';
  return <Tag className={display ? 'bx-eq' : undefined} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}
