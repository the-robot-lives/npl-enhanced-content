/**
 * download — save text as a file, shared by the sem-code `save` control.
 *
 * A Blob URL handed to a transient anchor click; nothing is fetched and
 * nothing leaves the document. The caller picks the file name (sem-code
 * derives it from `lang` — spec/schema/sem-code.md).
 */
export function saveText(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
