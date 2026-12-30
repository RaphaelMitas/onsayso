const LEGACY_EXCEL = 'windows-1252';

export async function textOf(file: File) {
  const bytes = await file.arrayBuffer();
  const [first] = new Uint8Array(bytes);
  if (first === 0xff) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(LEGACY_EXCEL).decode(bytes);
  }
}

export const nameOfFile = (file: File) =>
  file.name
    .replace(/\.\w+$/, '')
    .replaceAll(/[_-]+/g, ' ')
    .trim();
