import { useState, useCallback } from "react";

/**
 * `text` is the string to copy, or a function read at copy time — for a value
 * that may only be built in an event handler (an absolute URL from
 * `window.location`).
 */
export function useCopyToClipboard(
  text: string | (() => string),
  delay = 1500,
): { copy: () => void; copied: boolean } {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    void navigator.clipboard
      .writeText(typeof text === "function" ? text() : text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), delay);
      });
  }, [text, delay]);
  return { copy, copied };
}
