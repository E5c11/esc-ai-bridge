// Request text is shown as plain text, never HTML. Control and bidirectional-formatting characters are shown as
// visible escapes, so a line can't hide or reorder what the operator reads (for example a right-to-left override
// making `rm -rf` read as something else). The signed bytes are untouched: this only affects what is displayed.
const HIDDEN = /[\u{0}-\u{8}\u{b}-\u{1f}\u{7f}-\u{9f}\u{61c}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2060}-\u{2069}\u{feff}]/gu;

export function visibleText(text: string): string {
  return text.replace(HIDDEN, (c) => `\\u{${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}}`);
}
