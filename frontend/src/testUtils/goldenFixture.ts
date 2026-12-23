import {readFileSync} from 'node:fs';

/** Assert against the reviewed fixture; never write or regenerate test expectations. */
export const expectGoldenFixture = (actual: unknown, fixturePath: string): void => {
    const expected: unknown = JSON.parse(readFileSync(fixturePath, 'utf8'));
    expect(actual).toEqual(expected);
};
