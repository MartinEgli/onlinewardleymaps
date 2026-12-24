import {validateNativeReferences} from './NativeReferenceValidation';
import {extractComponentSymbols, resolveComponentSymbols} from '../presentation/componentSymbols';
import {extractElementPaint} from '../presentation/elementPaint';
import {IProvideFeatureSwitches, MapParseError, WardleyMap} from '../types/base';
import AcceleratorExtractionStrategy from './AcceleratorExtractionStrategy';
import AnchorExtractionStrategy from './AnchorExtractionStrategy';
import AnnotationExtractionStrategy from './AnnotationExtractionStrategy';
import AttitudeExtractionStrategy from './AttitudeExtractionStrategy';
import {scanComments} from './CommentScanner';
import {validateNativeCoordinates} from './CoordinateValidation';
import ComponentExtractionStrategy from './ComponentExtractionStrategy';
import EvolveExtractionStrategy from './EvolveExtractionStrategy';
import LinksExtractionStrategy from './LinksExtractionStrategy';
import NoteExtractionStrategy from './NoteExtractionStrategy';
import PipelineExtractionStrategy from './PipelineExtractionStrategy';
import {scanPipelineBlocks} from './PipelineBlockScanner';
import PresentationExtractionStrategy from './PresentationExtractionStrategy';
import SubMapExtractionStrategy from './SubMapExtractionStrategy';
import TitleExtractionStrategy from './TitleExtractionStrategy';
import UrlExtractionStrategy from './UrlExtractionStrategy';
import XAxisLabelsExtractionStrategy from './XAxisLabelsExtractionStrategy';

export default class Converter {
    featureSwitches: IProvideFeatureSwitches;
    constructor(featureSwitches: IProvideFeatureSwitches) {
        this.featureSwitches = featureSwitches;
    }

    parse(data: string) {
        const {mapText, errors: commentErrors} = scanComments(data);
        const {mapText: painted, paints, errors: paintErrors} = extractElementPaint(mapText);
        const {mapText: unvalidated, selectors, errors: symbolErrors} = extractComponentSymbols(painted);
        const structure = scanPipelineBlocks(unvalidated);
        const {mapText: t, errors: coordinateErrors, pipelineBlocks} = validateNativeCoordinates(unvalidated, structure);
        const strategies = [
            new TitleExtractionStrategy(t),
            new XAxisLabelsExtractionStrategy(t),
            new PresentationExtractionStrategy(t),
            new NoteExtractionStrategy(t),
            new AnnotationExtractionStrategy(t),
            new ComponentExtractionStrategy(t, pipelineBlocks),
            new PipelineExtractionStrategy(t, this.featureSwitches, pipelineBlocks),
            new EvolveExtractionStrategy(t),
            new AnchorExtractionStrategy(t),
            new LinksExtractionStrategy(t),
            new SubMapExtractionStrategy(t),
            new UrlExtractionStrategy(t),
            new AttitudeExtractionStrategy(t),
            new AcceleratorExtractionStrategy(t),
        ];
        const errorContainer: {errors: MapParseError[]} = {errors: []};

        const nullPresentation = {
            style: '',
            annotations: {visibility: 0, maturity: 0},
            size: {width: 0, height: 0},
        };
        let wardleyMap: WardleyMap = {
            links: [],
            anchors: [],
            evolved: [],
            pipelines: [],
            elements: [],
            annotations: [],
            notes: [],
            presentation: nullPresentation,
            evolution: [],
            showEvolutionAxis: true,
            showValueChainAxis: true,
            submaps: [],
            urls: [],
            attitudes: [],
            accelerators: [],
            title: '',
            errors: [],
        };
        strategies.forEach(strategy => {
            const strategyResult = strategy.apply();
            wardleyMap = Object.assign(wardleyMap, strategyResult);
            if (strategyResult.errors && strategyResult.errors.length > 0)
                errorContainer.errors = errorContainer.errors.concat(strategyResult.errors);
        });
        if (paints.length) wardleyMap.presentation.elementPaint = paints;
        const resolvedSymbols = resolveComponentSymbols(wardleyMap, selectors);
        if (resolvedSymbols.symbols.length) wardleyMap.presentation.componentSymbols = resolvedSymbols.symbols;
        errorContainer.errors = errorContainer.errors.concat(symbolErrors, resolvedSymbols.errors);
        errorContainer.errors = errorContainer.errors.concat(paintErrors, commentErrors, coordinateErrors, pipelineBlocks.errors, validateNativeReferences(wardleyMap));
        return Object.assign(wardleyMap, errorContainer);
    }

    stripComments(data: string): string {
        return scanComments(data).mapText;
    }
}
