export interface CreateFarmRequest {
  name: string;
  locationDescription?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface FarmResponse {
  id: string;
  name: string;
  locationDescription?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAtUtc: string;
}

export interface CreateFieldRequest {
  name: string;
  crop: string;
  boundaryDescription?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface FieldResponse {
  id: string;
  farmId: string;
  name: string;
  crop: string;
  boundaryDescription?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAtUtc: string;
}

export interface FarmWithFieldsResponse {
  id: string;
  name: string;
  locationDescription?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAtUtc: string;
  fields: FieldResponse[];
}
