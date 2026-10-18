/** Muṣḥaf order for "chapter:verse" keys. */
export function cmpKey(x: string, y: string): number {
  const [xc, xv] = x.split(":").map(Number);
  const [yc, yv] = y.split(":").map(Number);
  return xc! - yc! || xv! - yv!;
}
