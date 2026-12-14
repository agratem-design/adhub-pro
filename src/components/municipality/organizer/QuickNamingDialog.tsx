import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, Check, Copy, Loader2, MapPin, MapPinOff, RefreshCw, Save, Store, X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { fetchNearbyPlaces, type NearbyPlace } from '@/utils/nearbyPlaces';
import { saveLandmarkToMemory } from '@/utils/geocoding';

export interface QuickNamingItem {
  sequence_number: number;
  billboard_id?: number | null;
  billboard_name?: string;
  location_text: string;
  nearest_landmark: string;
  latitude: number | null;
  longitude: number | null;
  size?: string;
  image_url?: string | null;
}

export interface QuickNamingChanges {
  location_text: string;
  billboard_name: string;
  nearest_landmark: string;
}

interface QuickNamingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: QuickNamingItem[];
  startSequence?: number | null;
  /** persist one billboard; syncOriginal = also update the linked record in the billboards table */
  onSave: (seq: number, changes: QuickNamingChanges, syncOriginal: boolean) => Promise<void> | void;
}

type PickTarget = 'landmark' | 'name';
const RADIUS = 300;
const MAP_LABELS = 12;
const asLandmark = (n: string) => (/^(بالقرب|بجوار|مقابل|أمام|خلف)/.test(n) ? n : `بالقرب من ${n}`);
const isIncomplete = (it: QuickNamingItem) => !it.nearest_landmark?.trim() || !(it.location_text || it.billboard_name)?.trim();
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const QuickNamingDialog: React.FC<QuickNamingDialogProps> = ({ open, onOpenChange, items, startSequence, onSave }) => {
  const ordered = useMemo(() => [...items].sort((a, b) => a.sequence_number - b.sequence_number), [items]);
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const [currentSeq, setCurrentSeq] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pickTarget, setPickTarget] = useState<PickTarget>('landmark');
  const [syncOriginal, setSyncOriginal] = useState(true);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [remembered, setRemembered] = useState<string[]>([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [saving, setSaving] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const landmarkRef = useRef<HTMLInputElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const poiLayer = useRef<L.LayerGroup | null>(null);
  const boardsLayer = useRef<L.LayerGroup | null>(null);

  const queue = useMemo(
    () => (onlyIncomplete ? ordered.filter(it => isIncomplete(it) || it.sequence_number === currentSeq) : ordered),
    [ordered, onlyIncomplete, currentSeq]
  );
  const current = ordered.find(it => it.sequence_number === currentSeq) || null;
  const position = current ? queue.findIndex(it => it.sequence_number === current.sequence_number) : -1;
  const doneCount = ordered.filter(it => !isIncomplete(it)).length;
  const hasCoords = current?.latitude != null && current?.longitude != null;
  const dirty = !!current && (name !== (current.location_text || current.billboard_name || '') || landmark !== (current.nearest_landmark || ''));

  // Pick the first item when opening
  useEffect(() => {
    if (!open || !ordered.length) return;
    const start =
      ordered.find(it => it.sequence_number === startSequence) ||
      ordered.find(isIncomplete) ||
      ordered[0];
    setCurrentSeq(start.sequence_number);
  }, [open]);

  // Load the fields of the current item
  useEffect(() => {
    if (!current) return;
    setName(current.location_text || current.billboard_name || '');
    setLandmark(current.nearest_landmark || '');
    requestAnimationFrame(() => landmarkRef.current?.focus());
  }, [current?.sequence_number]);

  // Nearby named places
  const loadPlaces = useCallback(async (it: QuickNamingItem | null) => {
    setPlaces([]);
    setRemembered([]);
    if (!it || it.latitude == null || it.longitude == null) return;
    setLoadingPlaces(true);
    try {
      const res = await fetchNearbyPlaces(it.latitude, it.longitude, RADIUS);
      setPlaces(res.places);
      setRemembered(res.remembered);
    } finally {
      setLoadingPlaces(false);
    }
  }, []);
  useEffect(() => {
    if (open) loadPlaces(current);
  }, [open, current?.sequence_number, current?.latitude, current?.longitude]);

  const applyPick = useCallback(
    (placeName: string, target: PickTarget = pickTarget) => {
      if (target === 'name') {
        setName(placeName);
        nameRef.current?.focus();
      } else {
        setLandmark(asLandmark(placeName));
        landmarkRef.current?.focus();
      }
      if (current?.latitude != null && current?.longitude != null) saveLandmarkToMemory(current.latitude, current.longitude, placeName);
    },
    [pickTarget, current]
  );
  const applyPickRef = useRef(applyPick);
  applyPickRef.current = applyPick;

  const jumpRef = useRef<(seq: number) => void>(() => {});
  jumpRef.current = (seq: number) => {
    void saveCurrent(false).then(() => setCurrentSeq(seq));
  };

  // ── Map ──
  useEffect(() => {
    if (!open) return;
    // the dialog content mounts after open; wait a frame for the container
    const id = requestAnimationFrame(() => {
      if (!mapEl.current || mapRef.current) return;
      const map = L.map(mapEl.current, { zoomControl: true, attributionControl: false, maxZoom: 20, center: [32.887, 13.19], zoom: 13 });
      L.tileLayer('https://mt1.google.com/vt/lyrs=y&hl=ar&x={x}&y={y}&z={z}', { maxZoom: 20 }).addTo(map);
      boardsLayer.current = L.layerGroup().addTo(map);
      poiLayer.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      const ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(mapEl.current);
      (map as any)._qnRo = ro;
      setMapReady(v => v + 1);
    });
    return () => {
      cancelAnimationFrame(id);
      const map = mapRef.current;
      if (map) {
        (map as any)._qnRo?.disconnect();
        map.remove();
      }
      mapRef.current = null;
      poiLayer.current = null;
      boardsLayer.current = null;
    };
  }, [open]);
  const [mapReady, setMapReady] = useState(0);

  // Billboards: current one large, others small and clickable
  useEffect(() => {
    const map = mapRef.current;
    const layer = boardsLayer.current;
    if (!map || !layer) return;
    layer.clearLayers();
    for (const it of ordered) {
      if (it.latitude == null || it.longitude == null) continue;
      const isCurrent = it.sequence_number === current?.sequence_number;
      const done = !isIncomplete(it);
      const html = `<div class="qn-board ${isCurrent ? 'qn-board--current' : done ? 'qn-board--done' : ''}">${it.sequence_number}</div>`;
      const m = L.marker([it.latitude, it.longitude], {
        icon: L.divIcon({ html, className: '', iconSize: isCurrent ? [34, 34] : [24, 24], iconAnchor: isCurrent ? [17, 17] : [12, 12] }),
        zIndexOffset: isCurrent ? 1000 : 0,
        keyboard: false,
      });
      m.on('click', () => !isCurrent && jumpRef.current(it.sequence_number));
      m.addTo(layer);
    }
    if (current?.latitude != null && current?.longitude != null) {
      L.circle([current.latitude, current.longitude], { radius: RADIUS, color: '#d4a537', weight: 1, fillOpacity: 0.04, interactive: false }).addTo(layer);
      map.setView([current.latitude, current.longitude], Math.max(map.getZoom(), 18), { animate: true });
    }
  }, [ordered, current?.sequence_number, current?.latitude, current?.longitude, mapReady]);

  // Named places as clickable labels on the map
  useEffect(() => {
    const layer = poiLayer.current;
    if (!layer) return;
    layer.clearLayers();
    places.forEach((p, i) => {
      // nearest places get a full label; farther ones a small dot (name on hover) to keep the map readable
      const labelled = i < MAP_LABELS;
      const n = i < 9 ? `<b>${i + 1}</b>` : '';
      const html = labelled
        ? `<button type="button" class="qn-poi" title="انقر لنسخ الاسم">${n}<span>${escapeHtml(p.name)}</span></button>`
        : `<span class="qn-dot"></span>`;
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ html, className: '', iconSize: labelled ? (null as any) : [12, 12], iconAnchor: labelled ? [0, 10] : [6, 6] }),
        keyboard: false,
        title: labelled ? undefined : p.name,
      });
      m.on('click', e => {
        L.DomEvent.stopPropagation(e as any);
        applyPickRef.current(p.name);
        navigator.clipboard?.writeText(p.name).catch(() => {});
      });
      m.addTo(layer);
    });
  }, [places, mapReady]);

  // ── Save & navigate ──
  const saveCurrent = async (announce: boolean) => {
    if (!current || !dirty) return;
    const cleanName = name.trim();
    const changes: QuickNamingChanges = {
      location_text: cleanName,
      billboard_name: cleanName || current.billboard_name || '',
      nearest_landmark: landmark.trim(),
    };
    setSaving(true);
    try {
      await onSave(current.sequence_number, changes, syncOriginal && !!current.billboard_id);
      if (announce) toast.success(`تم حفظ اللوحة ${current.sequence_number}`, { duration: 1200 });
    } catch (e: any) {
      toast.error(e?.message || 'تعذّر الحفظ');
      throw e;
    } finally {
      setSaving(false);
    }
  };

  const step = async (dir: 1 | -1) => {
    if (!current) return;
    try {
      await saveCurrent(false);
    } catch {
      return;
    }
    // queue may shrink after saving when "only incomplete" is on; walk the full list instead
    const base = onlyIncomplete ? ordered.filter(it => isIncomplete(it) && it.sequence_number !== current.sequence_number) : ordered;
    const next = dir === 1
      ? base.find(it => it.sequence_number > current.sequence_number)
      : [...base].reverse().find(it => it.sequence_number < current.sequence_number);
    if (next) setCurrentSeq(next.sequence_number);
    else toast.info(dir === 1 ? 'وصلت إلى آخر لوحة' : 'هذه أول لوحة');
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const inField = (e.target as HTMLElement).tagName === 'INPUT';
    if (e.key === 'Enter' && inField && !e.shiftKey) {
      e.preventDefault();
      step(1);
    } else if (e.key === 'Enter' && inField && e.shiftKey) {
      e.preventDefault();
      step(-1);
    } else if (e.altKey && /^[1-9]$/.test(e.key)) {
      const p = places[Number(e.key) - 1];
      if (p) {
        e.preventDefault();
        applyPick(p.name);
      }
    }
  };

  const closeDialog = async (o: boolean) => {
    if (!o) {
      try {
        await saveCurrent(false);
      } catch {
        /* keep open on failure */
        return;
      }
    }
    onOpenChange(o);
  };

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent hideCloseButton dir="rtl" className="flex h-[94vh] w-[98vw] max-w-[1500px] flex-col gap-0 overflow-hidden rounded-2xl p-0" onKeyDown={onKeyDown}>
        <style>{`
          .qn-board{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:9999px;
            background:#1f2937;color:#fff;font:700 11px/1 Manrope,sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);cursor:pointer}
          .qn-board--done{background:#059669}
          .qn-board--current{background:#d4a537;color:#111;font-size:14px;border-width:3px;box-shadow:0 0 0 6px rgba(212,165,55,.35)}
          .qn-poi{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;max-width:220px;padding:3px 8px 3px 6px;border-radius:8px;
            background:rgba(255,255,255,.95);color:#111;font:600 12px/1.2 inherit;border:1px solid rgba(0,0,0,.15);box-shadow:0 1px 3px rgba(0,0,0,.35);cursor:copy;direction:rtl}
          .qn-poi span{overflow:hidden;text-overflow:ellipsis}
          .qn-poi b{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;border-radius:4px;background:#d4a537;color:#111;font-size:10px}
          .qn-poi:hover{background:#fff7e0;border-color:#d4a537}
          .qn-dot{display:block;width:12px;height:12px;border-radius:9999px;background:#fff;border:3px solid #d4a537;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:copy}
        `}</style>

        {/* Header */}
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-5 py-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-base font-bold">تسمية سريعة للوحات</DialogTitle>
            <DialogDescription className="text-xs">
              انقر اسم أي مكان على الخريطة لنسخه، ثم Enter للحفظ والانتقال للوحة التالية.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-emerald-700 dark:text-emerald-400">
              مكتملة {doneCount} / {ordered.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="qn-only" checked={onlyIncomplete} onCheckedChange={setOnlyIncomplete} />
            <Label htmlFor="qn-only" className="cursor-pointer text-xs">غير المكتملة فقط</Label>
          </div>
          <Button type="button" size="icon" variant="ghost" aria-label="إغلاق" onClick={() => closeDialog(false)} className="h-9 w-9 rounded-full">
            <X className="h-5 w-5" />
          </Button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px]">
          {/* Map */}
          <div className="relative min-h-[300px] bg-muted">
            <div ref={mapEl} className="absolute inset-0 z-0" />
            {current && !hasCoords && (
              <div className="absolute inset-x-4 top-4 z-[500] flex items-center gap-2 rounded-lg bg-background/95 px-3 py-2 text-sm font-semibold shadow">
                <MapPinOff className="h-4 w-4 text-destructive" /> هذه اللوحة بلا إحداثيات — اكتب الاسم يدوياً.
              </div>
            )}
            <div className="pointer-events-none absolute bottom-3 start-3 z-[500] flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-md bg-background/95 px-2 py-1 shadow">🟡 الحالية · 🟢 مكتملة · ⚫ لم تكتمل</span>
            </div>
          </div>

          {/* Panel */}
          <aside className="flex min-h-0 flex-col border-t border-border lg:border-s lg:border-t-0">
            {current ? (
              <>
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                  {/* Current billboard */}
                  <div className="flex items-start gap-3">
                    {current.image_url ? (
                      <img src={current.image_url} alt="" className="h-16 w-20 shrink-0 rounded-lg border border-border object-cover" />
                    ) : (
                      <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <MapPin className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">
                        لوحة رقم <span className="font-mono">{current.sequence_number}</span>
                        <span className="ms-2 text-xs font-medium text-muted-foreground">
                          ({position + 1} من {queue.length})
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{current.size || '—'}</p>
                      {hasCoords && (
                        <p dir="ltr" className="mt-0.5 text-end font-mono text-[11px] text-muted-foreground">
                          {current.latitude!.toFixed(6)}, {current.longitude!.toFixed(6)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Fields */}
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="qn-name" className="flex items-center justify-between text-xs font-semibold">
                        <span>اسم اللوحة / المنطقة</span>
                        <button type="button" onClick={() => setPickTarget('name')}
                          className={cn('rounded px-1.5 py-0.5 text-[11px]', pickTarget === 'name' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                          النقر يملأ هذا
                        </button>
                      </Label>
                      <Input id="qn-name" ref={nameRef} value={name} onChange={e => setName(e.target.value)} onFocus={() => setPickTarget('name')} className="h-10" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="qn-landmark" className="flex items-center justify-between text-xs font-semibold">
                        <span>أقرب نقطة دالة</span>
                        <button type="button" onClick={() => setPickTarget('landmark')}
                          className={cn('rounded px-1.5 py-0.5 text-[11px]', pickTarget === 'landmark' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                          النقر يملأ هذا
                        </button>
                      </Label>
                      <Input id="qn-landmark" ref={landmarkRef} value={landmark} onChange={e => setLandmark(e.target.value)} onFocus={() => setPickTarget('landmark')}
                        placeholder="انقر مكاناً على الخريطة أو من القائمة" className="h-10" />
                    </div>
                    {current.billboard_id ? (
                      <label className="flex cursor-pointer items-start gap-2 text-xs text-muted-foreground">
                        <Checkbox checked={syncOriginal} onCheckedChange={v => setSyncOriginal(v === true)} className="mt-0.5" />
                        <span>تحديث «أقرب نقطة دالة» في سجل اللوحة الأصلي أيضاً (بدونه تُستعاد القيمة القديمة عند إعادة التحميل)</span>
                      </label>
                    ) : null}
                  </div>

                  {/* Nearby places */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-sm font-bold">
                        <Store className="h-4 w-4 text-primary-text" /> أماكن قريبة
                        {!loadingPlaces && hasCoords && <span className="font-mono text-xs text-muted-foreground">({places.length})</span>}
                      </h3>
                      {hasCoords && (
                        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" disabled={loadingPlaces} onClick={() => loadPlaces(current)}>
                          <RefreshCw className={cn('h-3.5 w-3.5', loadingPlaces && 'animate-spin')} /> تحديث
                        </Button>
                      )}
                    </div>

                    {loadingPlaces ? (
                      <p className="flex items-center gap-2 py-3 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> جارٍ جلب الأماكن…</p>
                    ) : !hasCoords ? (
                      <p className="text-xs text-muted-foreground">لا يمكن جلب الأماكن بدون إحداثيات.</p>
                    ) : places.length === 0 && remembered.length === 0 ? (
                      <p className="text-xs text-muted-foreground">لا توجد أماكن مسمّاة خلال {RADIUS} م. اكتب الاسم الذي تراه على الخريطة.</p>
                    ) : (
                      <ul className="space-y-1">
                        {remembered.map(r => (
                          <li key={`m-${r}`}>
                            <button type="button" onClick={() => applyPick(r)}
                              className="flex w-full items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-start text-sm hover:bg-primary/10">
                              <Check className="h-3.5 w-3.5 shrink-0 text-primary-text" />
                              <span className="min-w-0 flex-1 truncate">{r}</span>
                              <span className="text-[11px] text-muted-foreground">محفوظ</span>
                            </button>
                          </li>
                        ))}
                        {places.map((p, i) => (
                          <li key={`${p.name}-${i}`} className="group flex items-center gap-1">
                            <button type="button" onClick={() => applyPick(p.name)}
                              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-muted"
                              title={p.kind ? `${p.name} — ${p.kind}` : p.name}>
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-muted font-mono text-[11px] font-bold">
                                {i < 9 ? i + 1 : '·'}
                              </span>
                              <span className="min-w-0 flex-1 truncate">{p.name}</span>
                              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{p.distanceM} م</span>
                            </button>
                            <button type="button" aria-label={`نسخ ${p.name}`}
                              onClick={() => { navigator.clipboard?.writeText(p.name); toast.success('تم النسخ', { duration: 900 }); }}
                              className="rounded-md p-1.5 text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground group-hover:opacity-100 focus:opacity-100">
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <p className="rounded-lg bg-muted/50 p-2.5 text-[11px] leading-5 text-muted-foreground">
                    اختصارات: <kbd className="font-mono">Enter</kbd> حفظ والتالي · <kbd className="font-mono">Shift+Enter</kbd> السابق ·{' '}
                    <kbd className="font-mono">Alt+1…9</kbd> اختيار مكان من القائمة · انقر دبوس لوحة أخرى للانتقال إليها.
                  </p>
                </div>

                {/* Footer */}
                <footer className="flex shrink-0 items-center gap-2 border-t border-border p-3">
                  <Button type="button" variant="outline" className="h-10 gap-1" onClick={() => step(-1)} disabled={saving}>
                    <ArrowRight className="h-4 w-4" /> السابق
                  </Button>
                  <Button type="button" className="h-10 flex-1 gap-2 font-bold" onClick={() => step(1)} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : dirty ? <Save className="h-4 w-4" /> : null}
                    {dirty ? 'حفظ والتالي' : 'التالي'}
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </footer>
              </>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">لا توجد لوحات في هذه المجموعة.</p>
            )}
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default QuickNamingDialog;
