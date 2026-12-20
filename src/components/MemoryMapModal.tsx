import React, { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Loader2, MapPin, X } from 'lucide-react';
import { HAS_GOOGLE_MAPS_KEY } from './LocationPickerMap';

interface MemoryMapModalProps {
  location: string;
  placeId?: string;
  lat?: number;
  lng?: number;
  title?: string;
  onClose: () => void;
}

export function MemoryMapModal(props: MemoryMapModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);

  if (!HAS_GOOGLE_MAPS_KEY) {
    const mapsUrl =
      typeof props.lat === 'number' && typeof props.lng === 'number'
        ? `https://www.google.com/maps/search/?api=1&query=${props.lat},${props.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(props.location)}`;
    return (
      <div
        className="fixed inset-0 z-[65] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onClose();
        }}
      >
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white">{props.location}</p>
              {props.title && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{props.title}</p>}
            </div>
            <button type="button" onClick={props.onClose} aria-label="Close" className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-10 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open in Google Maps
          </a>
        </div>
      </div>
    );
  }

  return <MemoryMapModalWithGoogle {...props} />;
}

function MemoryMapModalWithGoogle({
  location,
  placeId,
  lat,
  lng,
  title,
  onClose,
}: MemoryMapModalProps) {
  const placesLib = useMapsLibrary('places');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null
  );
  const [resolvedAddress, setResolvedAddress] = useState('');
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!placesLib || coords) return;
    let cancelled = false;
    setResolving(true);
    placesLib.Place.searchByText({
      textQuery: location,
      fields: ['location', 'formattedAddress'],
      maxResultCount: 1,
      language: 'en',
      region: 'pk',
    })
      .then((res) => {
        if (cancelled) return;
        const p = res?.places?.[0];
        if (p?.location) {
          setCoords({ lat: p.location.lat(), lng: p.location.lng() });
        }
        if (p?.formattedAddress) setResolvedAddress(p.formattedAddress);
      })
      .catch((err) => {
        const msg = String(err || '').toUpperCase();
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [placesLib, location, coords]);

  const mapsUrl = coords
    ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}${
        placeId ? `&query_place_id=${encodeURIComponent(placeId)}` : ''
      }`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {location}
              </p>
              {(resolvedAddress || title) && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {resolvedAddress || title}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full h-80 bg-slate-100 dark:bg-slate-800 relative flex items-center justify-center">
          {resolving ? (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading map...
            </div>
          ) : coords ? (
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={coords}
              defaultZoom={15}
              gestureHandling="greedy"
              zoomControl
            >
              <AdvancedMarker position={coords}>
                <Pin background="#1d4ed8" borderColor="#1e3a8a" glyphColor="#ffffff" />
              </AdvancedMarker>
            </GoogleMap>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 px-6 text-center">
              Could not pinpoint exact coordinates for this text label.
            </p>
          )}
        </div>

        <div className="px-4 py-3 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open in Google Maps
          </a>
        </div>
      </div>
    </div>
  );
}
