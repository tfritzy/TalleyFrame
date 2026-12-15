let selected: File | null = null;

export const setSelectedFile = (file: File | null): void => {
  selected = file;
};

export const takeSelectedFile = (): File | null => {
  const file = selected;
  selected = null;
  return file;
};
