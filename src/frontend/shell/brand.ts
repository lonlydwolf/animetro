// Error, account and sign-in screens show no Kodama, not even the cab in the header (docs/brand.md): there the brand is
// a text-only home link. A page calls textOnly() as it becomes one of those screens, before or after the header is drawn.
// The unit tests run some of this without a document, or with a stand-in that has no root element.
const root = (): HTMLElement | undefined => (globalThis as { document?: Partial<Document> }).document?.documentElement ?? undefined;
export const isTextOnly = (): boolean => root()?.dataset['brand'] === 'text';
export function textOnly(): void {
  const el = root();
  if (!el) return;
  el.dataset['brand'] = 'text';
  el.querySelector('.brand .brand-mark')?.remove();
}
