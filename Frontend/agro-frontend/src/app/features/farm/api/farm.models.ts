import type { components } from '../../../api/farm';

type Schemas = components['schemas'];

export type CreateFarmRequest = Schemas['CreateFarmRequest'];
export type FarmResponse = Schemas['FarmResponse'];
export type CreateFieldRequest = Schemas['CreateFieldRequest'];
export type FieldResponse = Schemas['FieldResponse'];
export type FarmWithFieldsResponse = Schemas['FarmWithFieldsResponse'];
