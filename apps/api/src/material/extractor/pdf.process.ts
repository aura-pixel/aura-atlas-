import { PDFParse } from 'pdf-parse';

process.once(
  'message',
  ({ buffer, includePages }: { buffer: Buffer; includePages: boolean }) => {
    void (async () => {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try {
        const result = await parser.getText();
        if (result.total > 300 || result.text.length > 2_000_000) {
          throw new Error('PDF demasiado grande.');
        }
        process.send?.({
          text: includePages ? '' : result.text,
          totalPages: result.total,
          ...(includePages ? { pages: result.pages } : {}),
        });
      } catch {
        process.send?.({ error: 'No se pudo procesar el PDF.' });
      } finally {
        await parser.destroy().catch(() => undefined);
      }
    })();
  },
);
