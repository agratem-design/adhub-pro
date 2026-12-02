import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@/hooks/usePrintCustomization';
import {
  buildCollectionPrintConfig,
  buildCustomSettingsPatchFromConfig,
  extractPrintCustomizationSnapshot,
  parseCollectionPrintConfig,
} from '@/utils/municipalityCollectionConfig';

describe('municipality per-collection print configuration persistence', () => {
  it('saves and parses background URL, layout switches, status settings, and print customization snapshot', () => {
    const customSettings = {
      ...defaultSettings,
      id: 'db-row-id',
      setting_key: 'municipality',
      faces_count_show: 'false',
      show_size_dimension_labels: 'true',
      calc_meters_as_single_face: 'true',
      calc_meters_by_faces: 'true',
      map_zoom: '17.5',
      pin_size: '95',
      pin_color: '#d6ac40',
      size_top: '55mm',
      status_overrides: {
        ...defaultSettings.status_overrides,
        municipality: {
          mun_show_status: 'false',
          mun_status_position: 'above_number',
          mun_status_top: '18mm',
          mun_status_left: '45%',
          mun_status_font_size: '16px',
          mun_status_color: '#b45309',
          mun_status_gap: '4mm',
        },
      },
    };

    const config = buildCollectionPrintConfig({
      municipalityName: 'عين زارة',
      customBackgroundUrl: 'https://cdn.example.com/bg-ain-zara.svg',
      summaryHeaderTitle: 'بلدية {البلدية}\nمواقع لوحات الشركة',
      coverTitle: 'بلدية عين زارة',
      coverPhrase: 'مواقع لوحات',
      coverSubtitle: 'تقرير 2026',
      coverPageEnabled: false,
      coverLogoUrl: '/logofares2.svg',
      coverLogoSize: 260,
      coverTitleFontSize: 40,
      coverPhraseFontSize: 24,
      coverSubtitleFontSize: 16,
      showSignatures: true,
      signaturesPage: 'all',
      signersList: [
        { id: 'sig1', enabled: true, title: 'مدير مكتب\nإدارة الشؤون', name: 'أحمد', position: 'right' },
      ],
      signaturesFontSize: 18,
      summaryRowsPerPage: 14,
      showStatusInPrint: false,
      showHeightInPrint: false,
      printImageSource: 'actual_image',
      hideTotalMeters: true,
      showCompanyInPrint: true,
      showCompanyColumn: false,
      customSettings,
    });

    const serialized = JSON.stringify(config);
    const parsed = parseCollectionPrintConfig(serialized);
    expect(parsed).not.toBeNull();
    expect(parsed!.customBackgroundUrl).toBe('https://cdn.example.com/bg-ain-zara.svg');
    expect(parsed!.printImageSource).toBe('actual_image');
    expect(parsed!.summaryRowsPerPage).toBe(14);
    expect(parsed!.hideTotalMeters).toBe(true);
    expect(parsed!.showCompanyInPrint).toBe(true);
    expect(parsed!.showCompanyColumn).toBe(false);
    expect(parsed!.facesCountShow).toBe('false');
    expect(parsed!.showSizeDimensionLabels).toBe('true');
    expect(parsed!.calcMetersAsSingleFace).toBe('true');
    expect(parsed!.statusSettings?.mun_status_position).toBe('above_number');
    expect(parsed!.statusSettings?.mun_status_color).toBe('#b45309');

    const snapshot = extractPrintCustomizationSnapshot(customSettings);
    expect(snapshot).not.toHaveProperty('id');
    expect(snapshot).not.toHaveProperty('setting_key');
    expect(snapshot.map_zoom).toBe('17.5');
    expect(snapshot.size_top).toBe('55mm');

    const restoredPatch = buildCustomSettingsPatchFromConfig(parsed!);
    expect(restoredPatch.faces_count_show).toBe('false');
    expect(restoredPatch.show_size_dimension_labels).toBe('true');
    expect(restoredPatch.calc_meters_as_single_face).toBe('true');
    expect(restoredPatch.hide_total_meters).toBe('true');
    expect(restoredPatch.show_company_in_print).toBe('true');
    expect(restoredPatch.map_zoom).toBe('17.5');
    expect(restoredPatch.pin_color).toBe('#d6ac40');
    expect(restoredPatch.status_overrides?.municipality?.mun_show_status).toBe('false');
    expect(restoredPatch.status_overrides?.municipality?.mun_status_position).toBe('above_number');
    expect(restoredPatch.status_overrides?.municipality?.mun_status_color).toBe('#b45309');
  });

  it('safely handles legacy plain-text or invalid descriptions', () => {
    expect(parseCollectionPrintConfig(null)).toBeNull();
    expect(parseCollectionPrintConfig('طرابلس المركز')).toBeNull();
    expect(parseCollectionPrintConfig('{invalid json')).toBeNull();
  });

  it('keeps backwards compatibility with legacy JSON configs that only stored showStatusInPrint', () => {
    const legacy = parseCollectionPrintConfig(
      JSON.stringify({
        municipality: 'الخمس',
        headerTitleTemplate: 'عنوان قديم',
        showStatusInPrint: false,
      }),
    );
    expect(legacy).not.toBeNull();
    const patch = buildCustomSettingsPatchFromConfig(legacy!);
    expect(patch.status_overrides?.municipality?.mun_show_status).toBe('false');
  });
});
