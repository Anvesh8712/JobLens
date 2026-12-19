// Older releases stored the visible preview and clipped long text at 20,000.
export function needsDescription(text: string, complete = false) {
  return (
    !text.trim() ||
    (!complete &&
      (text.length === 20000 ||
        /(?:(?:…|\.{3})\s*(?:(?:see|show)\s+)?more|(?:^|\n)\s*(?:see|show) more)\s*$/i.test(
          text,
        )))
  );
}
