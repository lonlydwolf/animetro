// The Mac app asks GitHub itself (macos/Animetro.swift, Files.update) and answers at an address of its own, so the pages
// need no way to GitHub. A 404 is any reason there was no answer: offline, refused, the rate limit.
export async function latestRelease(): Promise<unknown> {
  const answer = await fetch('__update');
  if (!answer.ok) throw new Error('GitHub gave no answer');
  return answer.json();
}
