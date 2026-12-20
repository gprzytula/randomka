/** "zł", "zł zł", ... for price level 1–4. */
export const priceSymbol = (n: number) => Array(n).fill('zł').join(' ');
