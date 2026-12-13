export function suppressContextMenus() {
  document.addEventListener('contextmenu', (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target || target.isContentEditable || target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    event.preventDefault();
  });
}
