type SaveCoordinatorOptions = {
  persist: () => Promise<void>;
  shouldSaveAgain: () => boolean;
};

export function createSaveCoordinator({ persist, shouldSaveAgain }: SaveCoordinatorOptions) {
  let activeSave: Promise<void> | null = null;

  const flush = () => {
    if (activeSave) return activeSave;

    const cycle = (async () => {
      do {
        await persist();
      } while (shouldSaveAgain());
    })();

    let tracked!: Promise<void>;
    tracked = cycle.finally(() => {
      if (activeSave === tracked) activeSave = null;
    });
    activeSave = tracked;
    return tracked;
  };

  return {
    flush,
    isSaving: () => activeSave !== null,
  };
}
