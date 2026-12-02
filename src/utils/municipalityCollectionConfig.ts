import type { PrintCustomizationSettings, StatusOverrides } from '@/hooks/usePrintCustomization';

export interface MunicipalitySignerConfig {
  id: string;
  enabled: boolean;
  title: string;
  name?: string;
  position: 'right' | 'left' | 'center';
}

export interface MunicipalityStatusPrintSettings {
  mun_show_status?: string;
  mun_status_position?: string;
  mun_status_top?: string;
  mun_status_left?: string;
  mun_status_font_size?: string;
  mun_status_color?: string;
  mun_status_gap?: string;
}

export interface MunicipalityCollectionPrintConfig {
  municipality: string;
  customBackgroundUrl: string;
  headerTitleTemplate: string;
  coverTitle: string;
  coverPhrase: string;
  coverSubtitle: string;
  coverPageEnabled: boolean;
  coverLogoUrl: string;
  coverLogoSize: number;
  coverTitleFontSize: number;
  coverPhraseFontSize: number;
  coverSubtitleFontSize: number;
  showSignatures: boolean;
  signaturesPage: 'last' | 'all';
  signersList: MunicipalitySignerConfig[];
  signaturesFontSize: number;
  summaryRowsPerPage: number;
  showStatusInPrint: boolean;
  showHeightInPrint: boolean;
  printImageSource: 'actual_image' | 'map_pin' | 'map_only';
  hideTotalMeters: boolean;
  showCompanyInPrint: boolean;
  showCompanyColumn: boolean;
  facesCountShow: string;
  showSizeDimensionLabels: string;
  calcMetersAsSingleFace: string;
  calcMetersByFaces: string;
  statusSettings: MunicipalityStatusPrintSettings;
  printCustomization?: Record<string, unknown>;
}

const EXCLUDED_CUSTOMIZATION_KEYS = new Set(['id', 'created_at', 'updated_at', 'setting_key']);

/**
 * Extracts a clean, JSON-serializable snapshot of element positions, sizes,
 * map/pin preferences, and status overrides for per-collection storage.
 */
export function extractPrintCustomizationSnapshot(
  customSettings?: Partial<PrintCustomizationSettings> | null,
): Record<string, unknown> {
  if (!customSettings || typeof customSettings !== 'object') return {};

  const snapshot: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(customSettings)) {
    if (EXCLUDED_CUSTOMIZATION_KEYS.has(key) || value === undefined) continue;
    if (key === 'status_overrides' && value && typeof value === 'object') {
      const munOverrides = (value as StatusOverrides).municipality;
      if (munOverrides && typeof munOverrides === 'object') {
        snapshot.status_overrides = { municipality: { ...munOverrides } };
      }
      continue;
    }
    snapshot[key] = value;
  }
  return snapshot;
}

export interface BuildCollectionPrintConfigInput {
  municipalityName: string;
  customBackgroundUrl: string;
  summaryHeaderTitle: string;
  coverTitle: string;
  coverPhrase: string;
  coverSubtitle: string;
  coverPageEnabled: boolean;
  coverLogoUrl: string;
  coverLogoSize: number;
  coverTitleFontSize: number;
  coverPhraseFontSize: number;
  coverSubtitleFontSize: number;
  showSignatures: boolean;
  signaturesPage: 'last' | 'all';
  signersList: MunicipalitySignerConfig[];
  signaturesFontSize: number;
  summaryRowsPerPage: number;
  showStatusInPrint: boolean;
  showHeightInPrint: boolean;
  printImageSource: 'actual_image' | 'map_pin' | 'map_only';
  hideTotalMeters: boolean;
  showCompanyInPrint: boolean;
  showCompanyColumn: boolean;
  customSettings: Partial<PrintCustomizationSettings>;
}

/**
 * Builds the complete per-collection print configuration payload stored in
 * `municipality_collections.description` (and reusable for global defaults).
 */
export function buildCollectionPrintConfig(
  input: BuildCollectionPrintConfigInput,
): MunicipalityCollectionPrintConfig {
  const s = input.customSettings || {};
  const munOverrides = s.status_overrides?.municipality || {};

  return {
    municipality: input.municipalityName,
    customBackgroundUrl: input.customBackgroundUrl,
    headerTitleTemplate: input.summaryHeaderTitle,
    coverTitle: input.coverTitle,
    coverPhrase: input.coverPhrase,
    coverSubtitle: input.coverSubtitle,
    coverPageEnabled: input.coverPageEnabled,
    coverLogoUrl: input.coverLogoUrl,
    coverLogoSize: input.coverLogoSize,
    coverTitleFontSize: input.coverTitleFontSize,
    coverPhraseFontSize: input.coverPhraseFontSize,
    coverSubtitleFontSize: input.coverSubtitleFontSize,
    showSignatures: input.showSignatures,
    signaturesPage: input.signaturesPage,
    signersList: input.signersList,
    signaturesFontSize: input.signaturesFontSize,
    summaryRowsPerPage: input.summaryRowsPerPage,
    showStatusInPrint: input.showStatusInPrint,
    showHeightInPrint: input.showHeightInPrint,
    printImageSource: input.printImageSource,
    hideTotalMeters: input.hideTotalMeters,
    showCompanyInPrint: input.showCompanyInPrint,
    showCompanyColumn: input.showCompanyColumn,
    facesCountShow: s.faces_count_show ?? 'true',
    showSizeDimensionLabels: s.show_size_dimension_labels ?? 'false',
    calcMetersAsSingleFace: s.calc_meters_as_single_face ?? 'false',
    calcMetersByFaces: s.calc_meters_by_faces ?? 'false',
    statusSettings: {
      mun_show_status: input.showStatusInPrint ? 'true' : 'false',
      mun_status_position: munOverrides.mun_status_position || 'below_number',
      mun_status_top: munOverrides.mun_status_top || '12mm',
      mun_status_left: munOverrides.mun_status_left || '50%',
      mun_status_font_size: munOverrides.mun_status_font_size || '14px',
      mun_status_color: munOverrides.mun_status_color || '#000000',
      mun_status_gap: munOverrides.mun_status_gap || '2mm',
    },
    printCustomization: extractPrintCustomizationSnapshot(s),
  };
}

/**
 * Safely parses JSON print configuration from a collection's `description`.
 */
export function parseCollectionPrintConfig(
  description?: string | null,
): Partial<MunicipalityCollectionPrintConfig> | null {
  if (!description || typeof description !== 'string') return null;
  const trimmed = description.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Reconstructs a `PrintCustomizationSettings` patch from a saved collection config,
 * preserving backwards compatibility with legacy collections.
 */
export function buildCustomSettingsPatchFromConfig(
  parsed: Partial<MunicipalityCollectionPrintConfig>,
): Partial<PrintCustomizationSettings> {
  const snapshot =
    parsed.printCustomization && typeof parsed.printCustomization === 'object'
      ? { ...(parsed.printCustomization as Partial<PrintCustomizationSettings>) }
      : {};

  if (parsed.facesCountShow !== undefined) {
    snapshot.faces_count_show = String(parsed.facesCountShow);
  }
  if (parsed.showSizeDimensionLabels !== undefined) {
    snapshot.show_size_dimension_labels = String(parsed.showSizeDimensionLabels);
  }
  if (parsed.calcMetersAsSingleFace !== undefined) {
    snapshot.calc_meters_as_single_face = String(parsed.calcMetersAsSingleFace);
  }
  if (parsed.calcMetersByFaces !== undefined) {
    snapshot.calc_meters_by_faces = String(parsed.calcMetersByFaces);
  }
  if (parsed.hideTotalMeters !== undefined) {
    snapshot.hide_total_meters = parsed.hideTotalMeters ? 'true' : 'false';
  }
  if (parsed.showCompanyInPrint !== undefined) {
    snapshot.show_company_in_print = parsed.showCompanyInPrint ? 'true' : 'false';
  }

  const snapshotMunStatus =
    (snapshot.status_overrides as Partial<StatusOverrides> | undefined)?.municipality || {};
  const nextMunStatus: Record<string, string> = {
    ...snapshotMunStatus,
  };

  if (parsed.statusSettings && typeof parsed.statusSettings === 'object') {
    for (const [k, v] of Object.entries(parsed.statusSettings)) {
      if (v !== undefined) nextMunStatus[k] = String(v);
    }
  }
  if (parsed.showStatusInPrint !== undefined) {
    nextMunStatus.mun_show_status = parsed.showStatusInPrint ? 'true' : 'false';
  }

  if (Object.keys(nextMunStatus).length > 0) {
    snapshot.status_overrides = {
      ...(snapshot.status_overrides as StatusOverrides),
      municipality: nextMunStatus,
    } as StatusOverrides;
  }

  return snapshot;
}
