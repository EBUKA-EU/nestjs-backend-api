import { Transform } from 'class-transformer';

/**
 * Removes spaces around a text value before it is validated,
 * so a value containing only spaces counts as empty
 */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
