// Makes a recipe's parts off the page's thread, one at a time (sculpt.js makePart): meshing and simplifying take seconds.
import { makePart } from './sculpt.js';

onmessage = (e) => {
  const { id, i, part, cell } = e.data;
  try {
    const made = makePart(part, cell);
    postMessage({ id, i, made }, [made.positions.buffer, made.normals.buffer]);
  } catch (err) {
    postMessage({ id, i, error: String(err?.message || err) });
  }
};
