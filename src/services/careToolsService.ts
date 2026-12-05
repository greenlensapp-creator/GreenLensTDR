import {
  WateringCalcRequest,
  WateringCalcResponse,
  ConditionsRequest,
  ConditionsResponse,
  CareGuideRequest,
  CareGuideResponse,
  PlantHealthRequest,
  PlantHealthResponse,
  LightMeterRequest,
  LightMeterResponse,
  LanguageCode
} from '../types';
import { postToApi } from './apiClient';

/**
 * 1. Calcula recomendación de riego
 */
export async function calculateWateringCare(
  params: WateringCalcRequest,
  language: LanguageCode = 'es'
): Promise<WateringCalcResponse> {
  return await postToApi<WateringCalcResponse>('care-tools/watering', {
    ...params,
    language
  });
}

/**
 * 2. Analiza condiciones ideales del entorno
 */
export async function analyzeIdealConditions(
  params: ConditionsRequest,
  language: LanguageCode = 'es'
): Promise<ConditionsResponse> {
  return await postToApi<ConditionsResponse>('care-tools/conditions', {
    ...params,
    language
  });
}

function safeGuideText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || /^(n\/a|na|none|null|undefined|-)$/i.test(trimmed)) return '';
    return trimmed;
  }
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) return val.map(safeGuideText).filter(Boolean).join(', ');
  if (typeof val === 'object') return Object.values(val as Record<string, unknown>).map(safeGuideText).filter(Boolean).join('. ');
  return '';
}

function safeGuideIssues(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return safeGuideText(obj.name ?? obj.mistake ?? obj.issue ?? obj.problem ?? obj.description ?? item);
        }
        return safeGuideText(item);
      })
      .filter(Boolean);
  }
  if (typeof val === 'string') {
    const s = safeGuideText(val);
    if (!s) return [];
    const parts = s.split(/\n|;/).map((p) => p.replace(/^[\s\-•*\d.)]+/, '').trim()).filter(Boolean);
    return parts.length > 0 ? parts : [s];
  }
  if (typeof val === 'object') {
    return Object.values(val as Record<string, unknown>).map(safeGuideText).filter(Boolean);
  }
  return [];
}

export function normalizeCareGuideResponse(raw: any): CareGuideResponse {
  if (!raw || typeof raw !== 'object') {
    return { isPlant: false };
  }

  const plantName = safeGuideText(raw.plantName ?? raw.name);
  const scientificName = safeGuideText(raw.scientificName);
  const description = safeGuideText(raw.description);
  const precautions = safeGuideText(raw.precautions);

  const normalizeTwoField = (
    val: any,
    k1: string[],
    k2: string[],
    out1: string,
    out2: string
  ) => {
    if (!val) return null;
    if (typeof val === 'string') {
      const s = safeGuideText(val);
      return s || null;
    }
    if (typeof val === 'object' && !Array.isArray(val)) {
      const v1 = k1.map((k) => safeGuideText(val[k])).find(Boolean) || '';
      const v2 = k2.map((k) => safeGuideText(val[k])).find(Boolean) || '';
      if (!v1 && !v2) {
        const fb = safeGuideText(val);
        return fb || null;
      }
      return { [out1]: v1, [out2]: v2 };
    }
    return null;
  };

  let watering: CareGuideResponse['watering'] = null;
  if (typeof raw.watering === 'string') {
    watering = safeGuideText(raw.watering) || null;
  } else if (raw.watering && typeof raw.watering === 'object' && !Array.isArray(raw.watering)) {
    const frequency = safeGuideText(raw.watering.frequency ?? raw.watering.freq);
    const amount = safeGuideText(raw.watering.amount ?? raw.watering.quantity);
    const tips = safeGuideText(raw.watering.tips ?? raw.watering.advice ?? raw.watering.desc);
    if (frequency || amount || tips) watering = { frequency, amount, tips };
  }

  let temperature: CareGuideResponse['temperature'] = null;
  if (typeof raw.temperature === 'string') {
    temperature = safeGuideText(raw.temperature) || null;
  } else if (raw.temperature && typeof raw.temperature === 'object' && !Array.isArray(raw.temperature)) {
    const ideal = safeGuideText(raw.temperature.ideal ?? raw.temperature.optimal ?? raw.temperature.range);
    const min = safeGuideText(raw.temperature.min ?? raw.temperature.minimum);
    const max = safeGuideText(raw.temperature.max ?? raw.temperature.maximum);
    if (ideal || min || max) temperature = { ideal, min, max };
  }

  let seasonalAdvice: CareGuideResponse['seasonalAdvice'] = null;
  const rawSeasons = raw.seasonalAdvice ?? raw.seasons;
  if (rawSeasons && typeof rawSeasons === 'object' && !Array.isArray(rawSeasons)) {
    const spring = safeGuideText(rawSeasons.spring ?? rawSeasons.primavera);
    const summer = safeGuideText(rawSeasons.summer ?? rawSeasons.verano ?? rawSeasons.estiu);
    const autumn = safeGuideText(rawSeasons.autumn ?? rawSeasons.fall ?? rawSeasons.otono ?? rawSeasons['otoño'] ?? rawSeasons.tardor);
    const winter = safeGuideText(rawSeasons.winter ?? rawSeasons.invierno ?? rawSeasons.hivern);
    if (spring || summer || autumn || winter) {
      seasonalAdvice = { spring, summer, autumn, winter };
    }
  }

  const issues = safeGuideIssues(raw.commonIssues ?? raw.commonMistakes ?? raw.problems);

  return {
    isPlant: raw.isPlant,
    name: plantName || undefined,
    plantName: plantName || undefined,
    scientificName: scientificName || undefined,
    description: description || undefined,
    precautions: precautions || undefined,
    light: normalizeTwoField(
      raw.light ?? raw.lighting,
      ['requirement', 'level', 'need', 'intensity', 'desc'],
      ['placement', 'location', 'advice', 'tips'],
      'requirement',
      'placement'
    ) as CareGuideResponse['light'],
    watering,
    temperature,
    humidity: normalizeTwoField(
      raw.humidity,
      ['percentage', 'level', 'ideal', 'range', 'desc'],
      ['advice', 'tips'],
      'percentage',
      'advice'
    ) as CareGuideResponse['humidity'],
    soil: normalizeTwoField(
      raw.soil ?? raw.substrate,
      ['type', 'mix', 'substrate', 'desc'],
      ['drainage', 'ph', 'advice'],
      'type',
      'drainage'
    ) as CareGuideResponse['soil'],
    fertilizer: normalizeTwoField(
      raw.fertilizer ?? raw.fertiliser,
      ['frequency', 'schedule'],
      ['type', 'kind', 'advice', 'desc'],
      'frequency',
      'type'
    ) as CareGuideResponse['fertilizer'],
    pruning: normalizeTwoField(
      raw.pruning,
      ['season', 'when'],
      ['technique', 'how', 'method', 'advice', 'desc'],
      'season',
      'technique'
    ) as CareGuideResponse['pruning'],
    seasonalAdvice,
    commonMistakes: issues,
    commonIssues: issues
  };
}

/**
 * 3. Obtiene guía de cuidados de una planta (por foto o nombre)
 */
export async function fetchCareGuide(
  params: CareGuideRequest | string,
  language: LanguageCode = 'es'
): Promise<CareGuideResponse> {
  const payload: CareGuideRequest =
    typeof params === 'string' ? { plantName: params.trim() } : params;
  const res = await postToApi<CareGuideResponse>('care-tools/guide', {
    ...payload,
    language
  });
  return normalizeCareGuideResponse(res);
}

/**
 * 4. Analiza salud y problemas de la planta (3 fotos validadas conjuntamente)
 */
export async function analyzePlantHealth(
  params: PlantHealthRequest,
  language: LanguageCode = 'es'
): Promise<PlantHealthResponse> {
  return await postToApi<PlantHealthResponse>('care-tools/health', {
    ...params,
    language
  });
}

/**
 * 5. Evaluación de nivel de luz ambiental
 */
export async function evaluateLightLevel(
  params: LightMeterRequest,
  language: LanguageCode = 'es'
): Promise<LightMeterResponse> {
  return await postToApi<LightMeterResponse>('care-tools/light', {
    ...params,
    language
  });
}
