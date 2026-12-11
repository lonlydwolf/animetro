// Saving an image in a browser: a download, started by clicking a link with a download name for the rider (the
// click they made on Save image lets it through). The browser's own download handling takes it from there.
export function saveImage(image: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(image);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a); // some browsers only follow links that are in the page
  a.click();
  a.remove();
  // Downloads start asynchronously, and revoking the address at once can cancel one, so keep it a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return Promise.resolve();
}
