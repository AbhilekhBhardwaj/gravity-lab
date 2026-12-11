/** 3 stars at or under par, 2 within two extra rotations, otherwise 1. */
export function starsFor(moves: number, par: number) {
  if (moves <= par) return 3;
  if (moves <= par + 2) return 2;
  return 1;
}
