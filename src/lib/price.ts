/** Short per-person price range for level 1–4, e.g. "40–80 zł". */
const LABELS = ['do 40 zł', '40–80 zł', '80–150 zł', '150+ zł'];
export const priceLabel = (n: number) => LABELS[n - 1] ?? '';
