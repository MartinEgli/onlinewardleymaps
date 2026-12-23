import {existsSync, mkdtempSync, readFileSync, rmdirSync, statSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expectGoldenFixture} from '../testUtils/goldenFixture';

describe('golden fixture integrity (issue #77)', () => {
    test('a mismatch remains red without rewriting original or comparison fixture', () => {
        const directory = mkdtempSync(join(tmpdir(), 'owm-golden-test-'));
        const expected = join(directory, 'GoldenMaster.txt');
        const comparison = join(directory, 'GoldenMaster_new.txt');
        try {
            const expectedBytes = Buffer.from('{"title":"reviewed"}');
            const comparisonBytes = Buffer.from('{"title":"comparison sentinel"}');
            writeFileSync(expected, expectedBytes);
            writeFileSync(comparison, comparisonBytes);
            const initialTimes = [statSync(expected).mtimeMs, statSync(comparison).mtimeMs];

            expect(() => expectGoldenFixture({title: 'unexpected'}, expected)).toThrow();
            expect(readFileSync(expected)).toEqual(expectedBytes);
            expect(readFileSync(comparison)).toEqual(comparisonBytes);
            expect([statSync(expected).mtimeMs, statSync(comparison).mtimeMs]).toEqual(initialTimes);

            // Correct fixture still passes through exactly the same read-only code path.
            expect(() => expectGoldenFixture({title: 'reviewed'}, expected)).not.toThrow();
            expect(readFileSync(expected)).toEqual(expectedBytes);
        } finally {
            for (const file of [expected, comparison]) {
                if (existsSync(file)) unlinkSync(file);
            }
            rmdirSync(directory);
        }
    });
});
