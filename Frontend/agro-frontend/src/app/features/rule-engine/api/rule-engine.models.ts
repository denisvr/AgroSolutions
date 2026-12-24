import type { components } from '../../../api/alerts';

type Schemas = components['schemas'];

export type RuleEngineRule = Schemas['RuleEngineRuleResponse'];
export type RuleState = Schemas['RuleStateResponse'];
export type RuleMetadata = Schemas['RuleEngineMetadataResponse'];
