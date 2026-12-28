/** Class names in one string, without the ones that are missing. */
export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')
