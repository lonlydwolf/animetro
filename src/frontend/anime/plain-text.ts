// AniList's synopses come as HTML: their text, with line breaks kept and everything else dropped.
export function plainText(html: string | null | undefined = ''): string {
  html ??= '';
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
