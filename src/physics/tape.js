// The last seconds of driving, for the rewind: a ring of equally wide rows of numbers,
// written thirty times a second. Nothing is allocated while driving.
export function createTape(width, count) {
  const data = new Float64Array(width * count);
  let first = 0, length = 0;
  return {
    data,
    get length() { return length; },
    // Where the row starts that is `age` rows old; 0 is the newest one.
    at: (age) => ((first + length - 1 - age) % count) * width,
    // Makes room for a new row and returns where it starts.
    push() {
      if (length < count) length++;
      else first = (first + 1) % count;
      return ((first + length - 1) % count) * width;
    },
    // Forgets the `n` newest rows.
    drop(n) { length = Math.max(0, length - n); },
    clear() { first = length = 0; },
  };
}
