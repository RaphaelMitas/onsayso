export function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

export function focusChosen(node: HTMLElement | null) {
  focusOnMount(node?.querySelector<HTMLElement>('[role=radio][aria-checked=true]') ?? null);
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
