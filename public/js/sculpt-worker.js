// Makes a recipe's parts off the page's thread (sculpt.js makePart): meshing and simplifying a figure takes seconds.
import { makePart } from './sculpt.js';

onmessage = (e) => {
  const { id, parts, cell } = e.data;
  try {
    const made = parts.map((p) => makePart(p, cell));
    postMessage({ id, made }, made.map((m) => m.positions.buffer));
  } catch (err) {
    postMessage({ id, error: String(err?.message || err) });
  }
};
