// When the preloader may go. The old page hid it on window "load", once every image on the page
// had arrived: about 7 MB, which kept a slow phone connection on the preloader for over 30 s.
// Now it waits only for the fonts and the images on the first screen, and never past MAX_WAIT_MS
// after the page was opened, so a slow or unreachable image can never hold the page back. Images
// further down keep loading while the visitor reads.

const MAX_WAIT_MS = 5000;

const loaded = (el: HTMLImageElement) =>
  el.complete
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        el.addEventListener("load", () => resolve(), { once: true });
        el.addEventListener("error", () => resolve(), { once: true });
      });

function preload(url: string): Promise<void> {
  const img = new Image();
  img.src = url;
  return loaded(img);
}

/** Whether the element is displayed and at least partly inside the window as the page opens. */
function onFirstScreen(el: Element) {
  if (el.getClientRects().length === 0) return false; // display: none, here or above
  const { top, bottom } = el.getBoundingClientRect();
  return top < window.innerHeight && bottom >= 0;
}

function backgroundImageUrls(elements: HTMLElement[]): string[] {
  const urls = new Set<string>();
  for (const el of elements) {
    const bg = getComputedStyle(el).backgroundImage;
    for (const [, url] of bg.matchAll(/url\(["']?(.*?)["']?\)/g)) if (url) urls.add(url);
  }
  return [...urls];
}

/** Resolves when the fonts and everything on the first screen of `root` have been fetched,
 *  or MAX_WAIT_MS after the page was opened, whichever comes first. */
export function waitForPageAssets(root: HTMLElement): Promise<void> {
  const firstScreen = Array.from(root.querySelectorAll<HTMLElement>("*")).filter(onFirstScreen);
  const ready = Promise.all([
    document.fonts.ready,
    ...firstScreen.filter((el) => el instanceof HTMLImageElement).map(loaded),
    ...backgroundImageUrls(firstScreen).map(preload),
  ]);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, MAX_WAIT_MS - performance.now()));
  return Promise.race([ready, timeout]).then(() => undefined);
}
