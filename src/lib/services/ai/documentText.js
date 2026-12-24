/**
 * The text of an attached PDF, so the assistant can answer from it. Runs on
 * this device; pdf.js is loaded only when a PDF is actually read. Attachments
 * are PDFs or pictures (see AttachmentList.svelte).
 */

const MAX_TEXT = 200_000;

/** The text of a stored attachment {type, blob}. Throws a sentence the model can pass on. */
export async function textOfFile({ type, blob }) {
  if (type !== 'application/pdf') throw new Error('Nur PDF-Dateien lassen sich lesen, keine Bilder.');
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  let text = '';
  try {
    const doc = await task.promise;
    for (let n = 1; n <= doc.numPages && text.length < MAX_TEXT; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const page = items.map((item) => (item.str || '') + (item.hasEOL ? '\n' : '')).join('').trim();
      if (page) text += `[Seite ${n}]\n${page}\n\n`;
    }
  } finally {
    await task.destroy();
  }
  if (!text) throw new Error('Diese PDF enthält nur Bilder, keinen lesbaren Text.');
  return text.slice(0, MAX_TEXT);
}
