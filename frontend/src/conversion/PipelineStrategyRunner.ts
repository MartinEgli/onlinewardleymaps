import {
    IParseStrategy,
    IPipelineComponent,
    IProvideBaseElement,
    IProvideBaseStrategyRunnerConfig,
    IProvideDecoratorsConfig,
    MapParseError,
} from '../types/base';
import ParseError from './ParseError';
import {scanPipelineBlocks, PipelineBlockScan} from './PipelineBlockScanner';

export default class PipelineStrategyRunner implements IParseStrategy {
    data: string;
    keyword: string;
    childKeyword: string;
    containerName: string;
    config: IProvideBaseStrategyRunnerConfig;
    decorators: ((baseElement: IProvideBaseElement, element: string, config: IProvideDecoratorsConfig) => void)[];
    private readonly structure: PipelineBlockScan;
    private readonly structuralErrors: MapParseError[];
    childDecorators: ((baseElement: IProvideBaseElement, element: string, config: IProvideDecoratorsConfig) => void)[];
    constructor(
        data: string,
        config: IProvideBaseStrategyRunnerConfig,
        decorators: Array<(baseElement: IProvideBaseElement, element: string, config: IProvideDecoratorsConfig) => void>,
        childDecorators: Array<(baseElement: IProvideBaseElement, element: string, config: IProvideDecoratorsConfig) => void>,
        scan?: PipelineBlockScan,
    ) {
        this.data = data;
        this.keyword = config.keyword;
        this.childKeyword = 'component';
        this.containerName = config.containerName;
        this.config = config;
        this.decorators = decorators !== null && decorators !== undefined ? decorators : [];
        this.childDecorators = childDecorators;
        this.structure = scan ?? scanPipelineBlocks(data);
        this.structuralErrors = scan ? [] : this.structure.errors;
    }

    apply() {
        const lines = this.data.split('\n');
        const elementsToReturn = [];
        const errors: MapParseError[] = [...this.structuralErrors];
        for (let i = 0; i < lines.length; i++) {
            try {
                const element = lines[i];
                if (element.trim().indexOf(`${this.keyword} `) === 0 && !this.structure.invalidHeaders.has(i)) {
                    const baseElement: IPipelineComponent = Object.assign(
                        {
                            id: 1 + i,
                            line: 1 + i,
                            components: [],
                            hidden: false,
                        },
                        this.config.defaultAttributes,
                    );
                    this.decorators.forEach(f =>
                        f(baseElement, element, {
                            keyword: this.keyword,
                            containerName: this.containerName,
                            config: this.config,
                        }),
                    );
                    const block = this.structure.blocks.get(i);
                    if (block) {
                        for (let j = block.open + 1; j < block.close; j++) {
                            const currentLine = lines[j].trim();
                            if (!currentLine.startsWith(`${this.childKeyword} `)) continue;
                            // Legacy runner represents member IDs as header-line/child-index strings.
                            const pipelineComponent: any = Object.assign(
                                {id: 1 + i + '-' + j, line: 1 + j},
                                this.config.defaultAttributes,
                            );
                            this.childDecorators.forEach(decorator => decorator(pipelineComponent, currentLine, {
                                keyword: this.childKeyword,
                                containerName: this.containerName,
                            }));
                            baseElement.components.push(pipelineComponent);
                        }
                    }
                    if (baseElement.components.length > 0) {
                        // now, find the most left and most right child components, overwrite the pipeline maturities.
                        let mostLeft = 1;
                        let mostRight = 0;
                        for (let j = 0; j < baseElement.components.length; j++) {
                            const child = baseElement.components[j];
                            if (child.maturity < mostLeft) {
                                mostLeft = child.maturity;
                            }
                            if (child.maturity > mostRight) {
                                mostRight = child.maturity;
                            }
                        }
                        baseElement.maturity1 = mostLeft;
                        baseElement.maturity2 = mostRight;
                        baseElement.hidden = false;
                    }
                    elementsToReturn.push(baseElement);
                }
            } catch {
                errors.push(new ParseError(i));
            }
        }
        return {[this.containerName]: elementsToReturn, errors};
    }
}
