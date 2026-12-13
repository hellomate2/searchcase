/** Old share links pointed at the root (#d=…, #example=…, #view=…). The modeler now lives at /app/. */
export function legacyAppHash(hash: string): string | null {
  return /(^#|&)(d|example|view)=/.test(hash) ? hash : null;
}
