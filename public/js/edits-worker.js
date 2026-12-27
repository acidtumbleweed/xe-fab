// Applies a model part's edits off the page's thread (model-edits.js applyEdits): a big part can take seconds.
import { applyEdits } from './model-edits.js';

onmessage = (e) => {
  const { id, positions, edits } = e.data;
  try {
    const r = applyEdits(positions, edits);
    const out = r.positions === positions ? positions.slice() : r.positions;
    postMessage({ id, positions: out, notes: r.notes }, [out.buffer]);
  } catch (err) {
    postMessage({ id, error: String(err?.message || err) });
  }
};
