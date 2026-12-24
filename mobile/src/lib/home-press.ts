// « Accueil » in the bottom bar (owner, 2026-12-24): back to the top of the whole home, renewed.
const listeners = new Set<() => void>();

export const pressHome = () => listeners.forEach((run) => run());

export function onHomePress(run: () => void): () => void {
  listeners.add(run);
  return () => {
    listeners.delete(run);
  };
}
