import { reverseArray } from './reversal';

describe('reversal function', () => {
    it('reverses an array', () => {
        const input = [1, 2, 3, 4, 5];
        const expectedOutput = [5, 4, 3, 2, 1];
        expect(reverseArray(input)).toEqual(expectedOutput);
    });
});
