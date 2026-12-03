/** "1 student", "2 students": the count with its noun in the right form. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
