/**
 * Some pages (Gemini) ask a dropped file for its entry, as only a file from
 * the disk has one, and drop everything else without a word. While something
 * of SwiftSelect's is dragged, this answers for it. Put into the page itself
 * by background.js, so it may use nothing from outside.
 */
export function answerForFiles() {
  const items = DataTransferItem.prototype;
  const mark = Symbol.for("swiftselect-entries");
  if (items[mark]) return items[mark](); // it answers already: a little longer
  const real = items.webkitGetAsEntry;
  let end = 0;
  const answer = function webkitGetAsEntry() {
    const entry = real.call(this);
    if (entry || this.kind !== "file") return entry;
    const file = this.getAsFile();
    if (!file) return null;
    const own = {
      isFile: true,
      isDirectory: false,
      name: file.name,
      fullPath: `/${file.name}`,
      filesystem: null,
      file: (done) => void setTimeout(() => done(file)),
      getMetadata: (done) => void setTimeout(() => done({ modificationTime: new Date(file.lastModified), size: file.size })),
      getParent: (done, failed) => void setTimeout(() => failed?.(new DOMException("", "NotFoundError"))),
      toURL: () => "",
    };
    return Object.create(globalThis.FileSystemFileEntry?.prototype || Object.prototype, Object.fromEntries(Object.entries(own).map(([key, value]) => [key, { value, enumerable: true }])));
  };
  const stop = () => {
    clearTimeout(end);
    removeEventListener("dragend", over, true);
    if (items.webkitGetAsEntry === answer) items.webkitGetAsEntry = real;
    delete items[mark];
  };
  const stay = (ms) => {
    clearTimeout(end);
    end = setTimeout(stop, ms);
  };
  const over = () => stay(3000); // a page may ask a moment after the drop
  addEventListener("dragend", over, true);
  Object.defineProperty(items, mark, { value: () => stay(60000), configurable: true });
  items.webkitGetAsEntry = answer;
  stay(60000);
}
