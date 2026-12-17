let pending: File | null = null;

export const setPendingFile = (file: File | null): void => {
  pending = file;
};

export const peekPendingFile = (): File | null => pending;

export const clearPendingFile = (): void => {
  pending = null;
};
