// A browser may read the blob some time after the click, as while it asks whether to save.
const REVOKE_DELAY_MS = 40_000;

/** Hands the browser a file to save under `name`; nothing leaves the device. */
export function downloadFile({
  name,
  data,
  type,
}: {
  name: string;
  data: BlobPart;
  type: string;
}): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
