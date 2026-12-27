// Makes a recipe's parts off the page's thread (sculpt.js makeBuild): meshing and simplifying a figure takes seconds.
import { makeBuild } from './sculpt.js';

onmessage = (e) => {
  const { id, build, detail } = e.data;
  try {
    const made = makeBuild(build, detail);
    postMessage({ id, made }, made.parts.map((p) => p.positions.buffer));
  } catch (err) {
    postMessage({ id, error: String(err?.message || err) });
  }
};
