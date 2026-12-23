// The most a stranger's file, one item or a whole figure may ask for: about five times the largest honest value in 1,179 real files (behind each line).
// Who goes over counts as broken and is named, so no file can fill the memory or keep the thread busy for minutes.
export const CAP = {
  // a file, and a model in it
  bytes: 16 << 20 /* 3.1 MB unpacked */, objects: 150_000 /* 29,144 */, values: 1_200_000 /* 231,414 */, depth: 50 /* 10 */,
  // a mesh
  corners: 60_000 /* 10,458 */, triangles: 100_000 /* 3,983, and Roblox takes 20,000 */, bones: 325 /* 65 */, subsets: 85 /* 17 */, face: 40_000 /* 123 poses of 59 bones */,
  // an item
  parts: 45 /* 9 */, layered: 5 /* 1 */, rows: 300_000 /* steps times joints: 28,000, and a minute of dance needs 200,000 */, joints: 540 /* 108 */,
  // a figure
  items: 200 /* 36 */, layers: 20 /* 6 */, shape: 64 /* letters in the name of a head shape: 20 */, sparks: 100 /* few items have any, none more than a handful */, sounds: 8 /* 3 */,
  // work that grows with one thing times another: points times points, and dots painted times the size of the picture
  pairs: 300_000_000 /* 60 million */, cheek: 60_000_000 /* points of a head times triangles of its cage: 28 million at worst */, painted: 40 /* 3 */,
  /** studs from the figure, and half the size of a thing */ far: 100 /* 36 */,
};
/** Every number is one, and none is farther than anything a figure wears. */
export const sane = (...v: number[]): boolean => v.every((x) => Math.abs(x) <= CAP.far);
