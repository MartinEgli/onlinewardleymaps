import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import MapEnvironment from '../../components/MapEnvironment';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {featureSwitches} from '../../constants/featureswitches';
import Converter from '../../conversion/Converter';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';

// Real MapEnvironment, parsing/state, NewHeader and SVG download handler. The unrelated
// editor widget, map canvas geometry and persistence are deterministic JSDOM seams.
jest.mock('../../components/editor/Editor', () => ({
    __esModule: true,
    default: ({mapText, mutateMapText, errorLine}: any) => (
        <>
            <textarea aria-label="Synthetic map source" value={mapText} onChange={event => mutateMapText(event.target.value)} />
            <output data-testid="parser-error-rows">{JSON.stringify(errorLine)}</output>
        </>
    ),
}));
jest.mock('../../components/map/hooks/useMapPersistence', () => ({
    useMapPersistence: () => ({
        newMap: jest.fn(),
        saveMap: jest.fn(),
        addIteration: jest.fn(),
        loadFromRemoteStorage: jest.fn(),
    }),
}));
jest.mock('../../components/common/AppUpdateDialog', () => ({AppUpdateDialog: () => null}));
jest.mock('../../components/map/components/MapLayout', () => {
    const Header = jest.requireActual('../../components/page/NewHeader').default;
    return {
        MapLayout: (props: any) => (
            <>
                <Header {...props} />
                {props.leftPanel}
                {props.rightPanel}
            </>
        ),
    };
});
jest.mock('../../components/map/MapView', () => ({
    MapView: ({wardleyMap}: any) => (
        <svg id="svgMap">
            <g transform="matrix(1,0,0,1,10,20)">
                <rect id="fillArea" width="500" height="300" fill="white"/>
                <g id="mapContent"><circle id="A" cx="20" cy="40" r="5"/><circle id="B" cx="80" cy="70" r="5"/><line id="A-to-B" x1="20" y1="40" x2="80" y2="70"/></g>
                {(wardleyMap.presentation?.componentSymbols ?? []).map((s: any) =>
                    <circle key={s.name} data-wardley-symbol={s.symbol} data-name={s.name} cx="20" cy="40" r="5"/>
                )}
            </g>
        </svg>
    ),
}));
jest.mock('../../hooks/useI18n', () => ({
    useI18n: () => ({t: (key: string, fallback?: string) => fallback || key, originalT: (key: string) => key}),
}));
jest.mock('html2canvas', () => jest.fn(() => Promise.reject(new Error('PNG is outside this SVG-only JSDOM test'))));

const flags = {...featureSwitches, enableNewPipelines: true};
const base = ['title Synthetic symbol export', 'component A [0.8,0.2]', 'component B [0.4,0.8]', 'A->B'].join('\n');
const invalid = base + '\nsymbol component "A" data -> B';
const marked = base + '\nsymbol component "A" data\nsymbol component "B" knowledge';
type Download = {file: string; url: string};
let downloads: Download[];
let capturedBlobs: Blob[];
let originalCreate: PropertyDescriptor | undefined;
let originalRevoke: PropertyDescriptor | undefined;

function blobText(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
    });
}

beforeEach(() => {
    downloads = [];
    capturedBlobs = [];
    originalCreate = Object.getOwnPropertyDescriptor(window.URL, 'createObjectURL');
    originalRevoke = Object.getOwnPropertyDescriptor(window.URL, 'revokeObjectURL');
    Object.defineProperty(window.URL, 'createObjectURL', {
        configurable: true,
        value: jest.fn((blob: Blob) => {
            capturedBlobs.push(blob);
            return 'blob:synthetic-export';
        }),
    });
    Object.defineProperty(window.URL, 'revokeObjectURL', {configurable: true, value: jest.fn()});
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push({file: this.download, url: this.href});
    });
    jest.spyOn(window, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
    cleanup();
    document.querySelectorAll('a[download]').forEach(a => a.remove());
    localStorage.clear();
    jest.restoreAllMocks();
    if (originalCreate) Object.defineProperty(window.URL, 'createObjectURL', originalCreate);
    else Reflect.deleteProperty(window.URL, 'createObjectURL');
    if (originalRevoke) Object.defineProperty(window.URL, 'revokeObjectURL', originalRevoke);
    else Reflect.deleteProperty(window.URL, 'revokeObjectURL');
});

function prepare() {
    render(
        <FeatureSwitchesProvider value={flags}>
            <MapEnvironment toggleMenu={jest.fn()} toggleTheme={jest.fn()} menuVisible={false}
                isLightTheme={true} mapPersistenceStrategy="legacy" setMapPersistenceStrategy={jest.fn()}
                shouldLoad={false} setShouldLoad={jest.fn()} currentId="" setCurrentId={jest.fn()} />
        </FeatureSwitchesProvider>,
    );
}

function changeSource(source: string) {
    fireEvent.change(screen.getByRole('textbox', {name: 'Synthetic map source'}), {target: {value: source}});
    expect((screen.getByRole('textbox', {name: 'Synthetic map source'}) as HTMLTextAreaElement).value).toBe(source);
}

async function requestSvg() {
    // Use the actual production NewHeader menu. JSDOM has no layout; provide a
    // nonzero anchor rectangle for Material UI's menu placement only.
    const button = screen.getByRole('button', {name: 'Import/Export'});
    jest.spyOn(button, 'getBoundingClientRect').mockReturnValue({
        x: 1, y: 1, left: 1, top: 1, right: 101, bottom: 31, width: 100, height: 30,
        toJSON: () => ({}),
    } as DOMRect);
    fireEvent.click(button);
    const item = await screen.findByRole('menuitem', {name: 'Download as SVG'});
    await act(async () => {
        fireEvent.click(item);
        // Let the existing MUI menu transition close while still inside act;
        // otherwise a later corrective request could find the departing menu.
        await new Promise(resolve => setTimeout(resolve, 350));
    });
    // The actual exporter resolves its DOM lookup and Blob/download in a
    // Promise continuation; flush it before asserting refusing/downloading.
}

async function expectExport(count: number, expectedSymbols: string[]) {
    expect(downloads).toHaveLength(count);
    expect(capturedBlobs).toHaveLength(count);
    expect(downloads[count - 1].file).toBe('Synthetic symbol export.svg');
    const svgText = await blobText(capturedBlobs[count - 1]);
    const svg = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(svg.documentElement.getAttribute('viewBox')).toBe('0 0 570 390');
    expect(svg.querySelector('g[transform*="matrix"]')).toBeNull();
    expect(svg.querySelectorAll('#A, #B, #A-to-B')).toHaveLength(3);
    expect(Array.from(svg.querySelectorAll('[data-wardley-symbol]')).map(x => x.getAttribute('data-wardley-symbol'))).toEqual(expectedSymbols);
}

describe('native SVG export policy for invalid standard symbol directives', () => {
    test.each([[base, []], [marked, ['data', 'knowledge']]] as [string, string[]][])(
        'valid source retains SVG download path and parser symbol metadata: %s',
        async (source, symbols) => {
            prepare();
            changeSource(source);
            expect(screen.getByTestId('parser-error-rows').textContent).toBe('[]');
            await requestSvg();
            await expectExport(1, symbols);
            expect(window.alert).not.toHaveBeenCalled();
            expect((screen.getByRole('textbox', {name: 'Synthetic map source'}) as HTMLTextAreaElement).value).toBe(source);
        },
    );

    test('unrelated coordinate diagnostic retains the pre-existing SVG behavior', async () => {
        const source = base + '\ncomponent Broken [2,0.8]';
        const parsed = new Converter(flags).parse(source);
        expect(parsed.errors).toEqual(expect.arrayContaining([{line: 4, name: expect.stringMatching(/invalid coordinates on source line 5/i)}]));
        expect(parsed.errors.every(error => !/invalid symbol directive/i.test(error.name))).toBe(true);
        prepare();
        changeSource(source);
        expect(screen.getByTestId('parser-error-rows').textContent).toBe('[4]');
        await requestSvg();
        await expectExport(1, []);
        expect(window.alert).not.toHaveBeenCalled();
    });

    test('a corrected symbol source re-enables export even after the parser diagnosed the preceding source', async () => {
        prepare();
        changeSource(invalid);
        expect(screen.getByTestId('parser-error-rows').textContent).toBe('[4]');
        changeSource(marked);
        expect(screen.getByTestId('parser-error-rows').textContent).toBe('[]');
        await requestSvg();
        await expectExport(1, ['data', 'knowledge']);
        expect(window.alert).not.toHaveBeenCalled();
    });

    test('malformed arrow-tailed explicit symbol is diagnosed and refuses partial SVG export, then correction can export', async () => {
        const parsed = new Converter(flags).parse(invalid);
        expect(parsed.errors).toEqual(expect.arrayContaining([{line: 4, name: expect.stringMatching(/Invalid symbol directive on source line 5:/)}]));
        const unified = new UnifiedConverter(flags).parse(invalid);
        const original = new UnifiedConverter(flags).parse(base);
        expect(unified.links).toEqual(original.links);
        expect(unified.presentation.componentSymbols ?? []).toEqual([]);

        prepare();
        changeSource(invalid);
        expect(screen.getByTestId('parser-error-rows').textContent).toBe('[4]');
        await requestSvg();

        // User-visible accessible refusal may be a native alert or an alert region;
        // a bare console error or an editor gutter alone is not an export refusal.
        const notices = [
            ...(window.alert as jest.Mock).mock.calls.flat().map(String),
            ...screen.queryAllByRole('alert').map(element => element.textContent ?? ''),
        ].join(' ');
        const actual = {downloadCount: downloads.length, blobCount: capturedBlobs.length, explicitNotice: /symbol/i.test(notices) && /(?:line|row)\s*5\b/i.test(notices)};
        expect(actual).toEqual({downloadCount: 0, blobCount: 0, explicitNotice: true});
        expect((screen.getByRole('textbox', {name: 'Synthetic map source'}) as HTMLTextAreaElement).value).toBe(invalid);

        // No stale gate after correcting the source.
        changeSource(marked);
        expect(screen.getByTestId('parser-error-rows').textContent).toBe('[]');
        await requestSvg();
        await expectExport(1, ['data', 'knowledge']);
        expect((screen.getByRole('textbox', {name: 'Synthetic map source'}) as HTMLTextAreaElement).value).toBe(marked);
    });
});
