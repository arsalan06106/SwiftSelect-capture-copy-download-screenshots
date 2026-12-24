/**
 * SwiftSelect's own copies are on the clipboard's shelf already, or are one
 * of its entries. Each of its scripts on a page says so here when it writes;
 * they share this one world, so the one that listens (listen.js) knows.
 */
export const markOurs = () => void (globalThis.__swiftCopied = Date.now());
export const isOurs = () => Date.now() - (globalThis.__swiftCopied || 0) < 2500;
