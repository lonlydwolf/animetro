// Saving an image in the Mac app. A web view can't download files, so the picture goes to the app as base64 and
// the app opens a Save dialog (macos/Animetro.swift checks it is a PNG of sane size; Cancel just closes the sheet).
import { tellMac } from './bridge.js';

export async function saveImage(image: Blob, filename: string): Promise<void> {
  tellMac({ type: 'save', name: filename, data: await base64(image) });
}

// base64 of the bytes, built in slices so a large image doesn't overflow String.fromCharCode's argument list
async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
