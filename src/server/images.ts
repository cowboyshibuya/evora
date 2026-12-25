/** Reads the type from the file itself; a sender's label is not proof. */
export function imageType(bytes: Uint8Array) {
  const starts = (...signature: number[]) =>
    bytes.length >= signature.length &&
    signature.every((value, i) => bytes[i] === value);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
  if (starts(255, 216, 255)) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  if (starts(0, 0, 1, 0)) return "image/x-icon";
  return null;
}
