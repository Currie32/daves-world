// Renders lesson text: **bold** and [@source] → numbered citation.
export default function LessonText({ text, numbers }) {
  const parts = [];
  const re = /\*\*([^*]+)\*\*|\[@([^\]]+)\]/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(<strong key={i++}>{m[1]}</strong>);
    else parts.push(<sup key={i++} style={{ color: 'var(--color-accent)', fontSize: '0.72em' }}>[{m[2].split(',').map(k => numbers[k.trim()]).join(',')}]</sup>);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
