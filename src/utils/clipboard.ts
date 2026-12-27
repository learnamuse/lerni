/**
 * Copies text to the clipboard with a DOM textarea/execCommand fallback
 * for restricted iframes or browsers where navigator.clipboard.writeText fails.
 */
export async function copyTextToClipboard(
  text: string,
  hostElement?: HTMLElement | null
): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;
  const targetParent = hostElement ?? document.body;
  if (!targetParent) return false;

  const previouslyFocused = document.activeElement as HTMLElement | null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';

  targetParent.appendChild(textarea);
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea.parentNode === targetParent) {
      targetParent.removeChild(textarea);
    }
    try {
      previouslyFocused?.focus?.({ preventScroll: true });
    } catch {
      // Ignore focus restoration errors
    }
  }
}
