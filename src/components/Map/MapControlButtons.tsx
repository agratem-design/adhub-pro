import { memo } from 'react';
import {
  Maximize2,
  Minimize2,
  Plus,
  Minus,
  Layers,
  LocateFixed,
  Navigation,
  Scan,
} from 'lucide-react';
import { MapControlGroup, MapIconButton, MapTooltipProvider } from './mapUi';

interface MapControlButtonsProps {
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleLayers: () => void;
  onFitAll?: () => void;
  isTracking?: boolean;
  onToggleTracking?: () => void;
  isRecording?: boolean;
  onToggleRecording?: () => void;
  onShowHelp?: () => void;
  onCenterOnUser?: () => void;
  isSimpleTracking?: boolean;
  onToggleSimpleTracking?: () => void;
  className?: string;
  isMobile?: boolean;
  /** حالة لوحة الطبقات (لإبراز الزر) */
  layersOpen?: boolean;
}

/**
 * أزرار التحكم الجانبية للخريطة، مقسمة إلى مجموعات:
 * التكبير/التصغير/الاحتواء — الطبقات — الموقع والتتبع — ملء الشاشة.
 * على الجوال تُخفى أزرار التكبير (التكبير باللمس).
 */
const MapControlButtons = memo(function MapControlButtons({
  isFullscreen,
  onToggleFullscreen,
  onZoomIn,
  onZoomOut,
  onToggleLayers,
  onFitAll,
  onCenterOnUser,
  isSimpleTracking = false,
  onToggleSimpleTracking,
  className = '',
  isMobile = false,
  layersOpen = false,
}: MapControlButtonsProps) {
  const hasLocation = Boolean(onCenterOnUser || onToggleSimpleTracking);
  return (
    <MapTooltipProvider>
      <div className={`flex flex-col gap-2 ${className}`}>
        <MapControlGroup>
          {!isMobile && <MapIconButton label="تكبير" icon={<Plus />} onClick={onZoomIn} />}
          {!isMobile && <MapIconButton label="تصغير" icon={<Minus />} onClick={onZoomOut} />}
          {onFitAll && <MapIconButton label="عرض كل اللوحات" icon={<Scan />} onClick={onFitAll} />}
        </MapControlGroup>

        <MapControlGroup>
          <MapIconButton label="الطبقات ونوع الخريطة" icon={<Layers />} onClick={onToggleLayers} active={layersOpen} dismissIgnore="layers" />
        </MapControlGroup>

        {hasLocation && (
          <MapControlGroup>
            {onCenterOnUser && <MapIconButton label="الانتقال إلى موقعي" icon={<LocateFixed />} onClick={onCenterOnUser} />}
            {onToggleSimpleTracking && (
              <MapIconButton
                label={isSimpleTracking ? 'إيقاف التتبع المباشر' : 'تتبع مباشر لموقعي'}
                icon={<Navigation />}
                onClick={onToggleSimpleTracking}
                active={isSimpleTracking}
              />
            )}
          </MapControlGroup>
        )}

        <MapControlGroup>
          <MapIconButton
            label={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
            icon={isFullscreen ? <Minimize2 /> : <Maximize2 />}
            onClick={onToggleFullscreen}
          />
        </MapControlGroup>
      </div>
    </MapTooltipProvider>
  );
});

export default MapControlButtons;
