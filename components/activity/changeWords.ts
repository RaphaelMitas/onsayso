export function aboutWords(detail: string, about: string | null) {
  const text = detail.replace(/\.$/, '');
  if (!about || text.includes(about)) return text;
  return text.includes(':') ? `${text} (${about})` : `${text}: ${about}`;
}
