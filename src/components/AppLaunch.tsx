import { useEffect } from 'react';

/** Release the HTML launch screen after React commits, without delaying app startup. */
export function AppLaunch() {
  useEffect(() => {
    const launch = document.getElementById('app-launch');
    if (!launch) return;

    let removal: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      launch.classList.add('app-launch--ready');
      launch.setAttribute('aria-hidden', 'true');
      // The app is interactive immediately; removal only finishes the visual fade.
      removal = setTimeout(() => launch.remove(), 220);
    });

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(removal);
    };
  }, []);

  return null;
}
