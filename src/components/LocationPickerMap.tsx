import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Loader2, LocateFixed, MapPin, RotateCcw, Search, X } from 'lucide-react';
import { DEFAULT_LOCATION_TEXT } from '../types/models';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';

export interface SelectedLocationValue {
  location: string;
  placeId?: string;
  lat?: number;
  lng?: number;
}

interface LocationPickerMapProps {
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  defaultOpenMap?: boolean;
  compact?: boolean;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err || '').toUpperCase();
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QUOTA') ||
    msg.includes('429')
  );
}

function MapViewportSync({
  lat,
  lng,
  zoom,
}: {
  lat?: number;
  lng?: number;
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || typeof lat !== 'number' || typeof lng !== 'number') return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

export const HAS_GOOGLE_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

export function LocationPickerMap(props: LocationPickerMapProps) {
  if (!HAS_GOOGLE_MAPS_KEY) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Location
          </label>
          <button
            type="button"
            onClick={() => props.onChange({ location: DEFAULT_LOCATION_TEXT })}
            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Default campus
          </button>
        </div>
        <input
          type="text"
          required
          value={props.value.location}
          onChange={(e) => props.onChange({ location: e.target.value })}
          placeholder="Search or enter location (e.g. Nathia Gali, STC, Wah Cantt)"
          className="w-full h-11 px-3.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700 outline-none"
        />
      </div>
    );
  }
  return <LocationPickerMapWithGoogle {...props} />;
}

function LocationPickerMapWithGoogle({
  value,
  onChange,
  defaultOpenMap = true,
  compact = false,
}: LocationPickerMapProps) {
  const [queryText, setQueryText] = useState(value.location);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showMap, setShowMap] = useState(defaultOpenMap);
  const [resolvingDefault, setResolvingDefault] = useState(false);
  const [userTyping, setUserTyping] = useState(false);

  const placesLib = useMapsLibrary('places');
  const defaultResolvedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const searchInput = userTyping ? queryText : '';
  const { suggestions, isLoading, error, retry, resetSession } =
    useAutocompleteSuggestions(searchInput, 'pk');

  useEffect(() => {
    if (!userTyping) {
      setQueryText(value.location);
    }
  }, [value.location, userTyping]);

  // Dynamically resolve default campus address coordinates from Google Places API (New) once.
  const resolveDefaultCampus = useCallback(
    async (forceUpdateLabel = false) => {
      if (!placesLib) return;
      setResolvingDefault(true);
      try {
        const res = await placesLib.Place.searchByText({
          textQuery: `${DEFAULT_LOCATION_TEXT}, Pakistan`,
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          maxResultCount: 1,
          language: 'en',
          region: 'pk',
        });
        const place = res?.places?.[0];
        if (place?.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          const label = forceUpdateLabel
            ? DEFAULT_LOCATION_TEXT
            : value.location.trim() || place.displayName || DEFAULT_LOCATION_TEXT;
          onChangeRef.current({
            location: label,
            placeId: place.id || undefined,
            lat,
            lng,
          });
          if (forceUpdateLabel) {
            setQueryText(DEFAULT_LOCATION_TEXT);
            setUserTyping(false);
            setDropdownOpen(false);
          }
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Could not resolve default campus location:', err);
      } finally {
        setResolvingDefault(false);
      }
    },
    [placesLib, value.location]
  );

  useEffect(() => {
    if (!HAS_GOOGLE_MAPS_KEY || !placesLib || defaultResolvedRef.current) return;
    if (typeof value.lat === 'number' && typeof value.lng === 'number') {
      defaultResolvedRef.current = true;
      return;
    }
    defaultResolvedRef.current = true;
    void resolveDefaultCampus(false);
  }, [placesLib, value.lat, value.lng, resolveDefaultCampus]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!placesLib || !pred) return;

      const labelText = pred.text?.text || pred.mainText?.text || '';
      setQueryText(labelText);
      setUserTyping(false);
      setDropdownOpen(false);

      try {
        const place = pred.toPlace();
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
        });
        const formatted = place.formattedAddress || labelText;
        const display = place.displayName || pred.mainText?.text || '';
        const finalLabel =
          display && formatted && !formatted.toLowerCase().includes(display.toLowerCase())
            ? `${display}, ${formatted}`
            : formatted || display || labelText;
        const lat = place.location?.lat();
        const lng = place.location?.lng();

        setQueryText(finalLabel);
        onChangeRef.current({
          location: finalLabel,
          placeId: place.id || pred.placeId || undefined,
          lat,
          lng,
        });
        setShowMap(true);
        resetSession();
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onChangeRef.current({ location: labelText });
      }
    },
    [placesLib, resetSession]
  );

  const hasCoords = typeof value.lat === 'number' && typeof value.lng === 'number';
  const mapCenter = hasCoords
    ? { lat: value.lat as number, lng: value.lng as number }
    : { lat: 30.3753, lng: 69.3451 }; // Country-level center before Place.searchByText resolves

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          Location
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (HAS_GOOGLE_MAPS_KEY && placesLib) {
                void resolveDefaultCampus(true);
              } else {
                setQueryText(DEFAULT_LOCATION_TEXT);
                setUserTyping(false);
                onChange({ location: DEFAULT_LOCATION_TEXT });
              }
            }}
            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Default campus
          </button>
          {HAS_GOOGLE_MAPS_KEY && (
            <button
              type="button"
              onClick={() => setShowMap((s) => !s)}
              className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {showMap ? 'Hide map' : 'Show map'}
            </button>
          )}
        </div>
      </div>

      {/* Autocomplete Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5 pointer-events-none" />
        <input
          type="text"
          required
          value={queryText}
          onFocus={() => setDropdownOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setDropdownOpen(false), 180);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQueryText(next);
            setUserTyping(true);
            setDropdownOpen(true);
            onChange({
              location: next,
              placeId: undefined,
              lat: undefined,
              lng: undefined,
            });
          }}
          placeholder="Search place (e.g. Nathia Gali, STC, Wah Cantt...)"
          className="w-full h-11 pl-9 pr-9 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700 outline-none"
        />
        {queryText && (
          <button
            type="button"
            aria-label="Clear location"
            onClick={() => {
              setQueryText('');
              setUserTyping(true);
              resetSession();
              onChange({ location: '' });
            }}
            className="absolute right-2.5 top-2.5 w-6 h-6 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Live Google Places Suggestions Dropdown */}
        {HAS_GOOGLE_MAPS_KEY && dropdownOpen && userTyping && queryText.trim().length >= 2 && (
          <div className="absolute left-0 right-0 top-12 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
            {isLoading ? (
              <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Searching places...
              </div>
            ) : error ? (
              <div className="px-3.5 py-3 text-xs text-red-600 dark:text-red-400 flex items-center justify-between gap-2">
                <span>Could not load place suggestions.</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={retry}
                  className="font-semibold underline shrink-0"
                >
                  Retry
                </button>
              </div>
            ) : suggestions.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                No matching places found. You can keep typing a custom location.
              </div>
            ) : (
              <ul role="listbox">
                {suggestions.map((suggestion) => {
                  const pred = suggestion.placePrediction;
                  if (!pred) return null;
                  const main = pred.mainText?.text || pred.text?.text || '';
                  const secondary = pred.secondaryText?.text || '';
                  return (
                    <li key={pred.placeId || pred.text?.text}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void handleSelectSuggestion(suggestion)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50 dark:hover:bg-slate-800 flex items-start gap-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                      >
                        <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {main}
                          </p>
                          {secondary && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {secondary}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Live Interactive Google Map */}
      {HAS_GOOGLE_MAPS_KEY && showMap && (
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 relative bg-slate-100 dark:bg-slate-800">
          <div className={compact ? 'w-full h-40' : 'w-full h-48'}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={mapCenter}
              defaultZoom={hasCoords ? 14 : 6}
              gestureHandling="greedy"
              disableDefaultUI
              zoomControl
              onClick={(ev) => {
                const ll = ev.detail?.latLng;
                if (!ll) return;
                onChange({
                  location: value.location.trim() || `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`,
                  lat: ll.lat,
                  lng: ll.lng,
                });
              }}
            >
              <MapViewportSync
                lat={value.lat}
                lng={value.lng}
                zoom={hasCoords ? 15 : 6}
              />
              {hasCoords && (
                <AdvancedMarker position={{ lat: value.lat as number, lng: value.lng as number }}>
                  <Pin background="#1d4ed8" borderColor="#1e3a8a" glyphColor="#ffffff" />
                </AdvancedMarker>
              )}
            </GoogleMap>
          </div>

          <div className="px-3 py-1.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate flex items-center gap-1.5">
              {resolvingDefault ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Locating campus on map...
                </>
              ) : (
                <>
                  <LocateFixed className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">
                    {hasCoords ? value.location || 'Pinned spot' : 'Search or tap the map to drop a pin'}
                  </span>
                </>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
