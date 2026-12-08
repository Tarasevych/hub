let releaseRequested = false;

export const releaseBootShell = (): void => {
  if (releaseRequested) return;
  releaseRequested = true;
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const boot = document.getElementById('boot-shell');
  const sluit = () => {
    root.classList.remove('boot-active');
    if (boot) {
      boot.hidden = true;
      boot.remove();
    }
    try {
      window.dispatchEvent(new Event('mr:boot-released'));
    } catch { /* поза оглядачем */ }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sluit);
  else sluit();
};
