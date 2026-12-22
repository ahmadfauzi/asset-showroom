// Toolbar, toasts, help and hiding the interface (PRD 6.10), and the cinematic camera button (PRD 17.7).
export function createToolbar(actions: Record<'undo' | 'redo' | 'save' | 'copy' | 'upload' | 'cinematic', () => void>) {
  const help = document.getElementById('help') as HTMLDialogElement;
  const toastElement = document.getElementById('toast')!;
  let toastTimer = 0;

  const button = (action: string) => document.querySelector<HTMLButtonElement>(`#toolbar [data-action="${action}"]`)!;
  for (const action of ['undo', 'redo', 'save', 'copy', 'upload', 'cinematic'] as const) button(action).addEventListener('click', actions[action]);
  button('help').addEventListener('click', () => help.showModal());

  return {
    help,
    setHistory(canUndo: boolean, canRedo: boolean) {
      button('undo').disabled = !canUndo;
      button('redo').disabled = !canRedo;
    },
    // One upload at a time (PRD 16.3).
    setUploading(busy: boolean) {
      button('upload').disabled = busy;
      button('upload').textContent = busy ? 'Uploading…' : 'Upload';
    },
    // A toast goes after 4 s, unless it stays until hideToast takes it away.
    toast(message: string, stay = false) {
      toastElement.textContent = message;
      toastElement.classList.add('show');
      clearTimeout(toastTimer);
      if (!stay) toastTimer = setTimeout(() => toastElement.classList.remove('show'), 4000);
    },
    // Takes the toast away now, if it still says message.
    hideToast(message: string) {
      if (toastElement.textContent !== message) return;
      clearTimeout(toastTimer);
      toastElement.classList.remove('show');
    },
    setCinematic(running: boolean) {
      button('cinematic').setAttribute('aria-pressed', String(running));
    },
    toggleHelp() {
      if (help.open) help.close();
      else help.showModal();
    },
    toggleInterface() {
      if (document.body.classList.toggle('hud-hidden')) this.toast('Interface hidden. Press / to show it.');
    },
  };
}
