export function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

export function focusTitle() {
  focusOnMount(document.querySelector('h1'));
}

let shownPath: string | null = null;

export function focusNewPage(title: HTMLElement | null) {
  if (!title) return;
  const { pathname } = window.location;
  if (shownPath !== null && shownPath !== pathname) title.focus({ preventScroll: true });
  shownPath = pathname;
}
