import {IParseStrategy, IProvideBaseStrategyRunnerConfig, MapParseError} from '../types/base';
import ExtendableComponentExtractionStrategy from './ExtendableComponentExtractionStrategy';
import {scanPipelineBlocks, PipelineBlockScan} from './PipelineBlockScanner';

export default class ComponentExtractionStrategy implements IParseStrategy {
    data: string;
    keyword: string;
    containerName: string;
    parentStrategy: ExtendableComponentExtractionStrategy;
    private readonly structuralErrors: MapParseError[];
    constructor(data: string, scan?: PipelineBlockScan) {
        const config: IProvideBaseStrategyRunnerConfig = {
            keyword: 'component',
            containerName: 'elements',
            defaultAttributes: {increaseLabelSpacing: 0},
        };
        const structure = scan ?? scanPipelineBlocks(data);
        this.structuralErrors = scan ? [] : structure.errors;
        this.data = structure.topLevelText;
        this.keyword = config.keyword;
        this.containerName = config.containerName;
        this.parentStrategy = new ExtendableComponentExtractionStrategy(this.data, config, []);
    }

    apply() {
        const result = this.parentStrategy.apply();
        return Object.assign(result, {errors: [...(result.errors ?? []), ...this.structuralErrors]});
    }
}
