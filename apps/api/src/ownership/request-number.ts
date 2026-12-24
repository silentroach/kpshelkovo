import { randomInt } from 'node:crypto';

const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const generateNumber = () =>
  Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
