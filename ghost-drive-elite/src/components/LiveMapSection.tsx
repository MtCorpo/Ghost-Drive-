import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  MapMouseEvent,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowRight,
  LocateFixed,
  MapPin,
  MessageSquareLock,
  Navigation,
  Plus,
  Radio,
  Route as RouteIcon,
  Square,
  Trash2,
} from 'lucide-react';
import { PlannedMapRoute } from '../types';
import { formatCurrencyPln } from '../utils/cryptoAndValidation';
import {
  buildWsUrl,
  checkIsQuotaError,
  dispatchGmpQuotaExceeded,
  maskPii,
} from '../utils/ghostCrypto';

const DEFAULT_CENTER = { lat: 52.2297, lng: 21.0122 }; // Ogólny widok startowy (Warszawa)
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface MapPoint {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

interface LivePeerPin {
  peerId: string;
  role: 'client' | 'courier';
  alias: string;
  lat: number;
  lng: number;
  heading: number | null;
  updatedAt: number;
}

interface ComputedRouteSummary {
  distanceMeters: number;
  durationMillis: number;
  distanceText: string;
  durationText: string;
  estimatedVipPln: number;
}

interface PlaceSearchInputProps {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSelectPoint: (point: { label: string; lat: number; lng: number }) => void;
  disabled?: boolean;
}

function PlaceSearchInput({
  label,
  placeholder,
  value,
  onChangeText,
  onSelectPoint,
  disabled,
}: PlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const [suggestions, setSuggestions] = useState<google.maps.places.PlacePrediction[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const debounceRef = useRef<number | null>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    if (!placesLib || disabled) return;
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const queryText = value.trim();
    if (queryText.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      if (!tokenRef.current) {
        tokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: queryText,
        sessionToken: tokenRef.current,
        language: 'pl',
      })
        .then((res) => {
          const preds = res.suggestions
            .map((s) => s.placePrediction)
            .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
            .slice(0, 5);
          setSuggestions(preds);
          setOpen(preds.length > 0);
        })
        .catch((err) => {
          if (checkIsQuotaError(err)) dispatchGmpQuotaExceeded();
          setSuggestions([]);
          setOpen(false);
        })
        .finally(() => {
          setLoading(false);
        });
    }, 350);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [placesLib, value, disabled]);

  const handlePick = async (prediction: google.maps.places.PlacePrediction) => {
    setOpen(false);
    setSuggestions([]);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      // Session concluded — generate fresh token next time
      tokenRef.current = null;
      const loc = place.location;
      if (!loc) return;
      const labelText =
        place.formattedAddress || place.displayName || prediction.text?.toString() || value;
      skipNextFetchRef.current = true;
      onChangeText(labelText);
      onSelectPoint({
        label: labelText,
        lat: loc.lat(),
        lng: loc.lng(),
      });
    } catch (err) {
      if (checkIsQuotaError(err)) dispatchGmpQuotaExceeded();
    }
  };

  return (
    <div className="relative space-y-1.5">
      <div className="flex items-center justify-between text-xs text-[#9B9CA3]">
        <span>{label}</span>
        {loading && <span className="text-[10px] text-[#C6A86B]">Szukanie...</span>}
      </div>
      <input
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChangeText(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0) setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 180);
        }}
        placeholder={placeholder}
        className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none disabled:opacity-50"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-30 left-0 right-0 top-full mt-1 border border-white/15 bg-[#0E1014] divide-y divide-white/[0.06] max-h-56 overflow-y-auto shadow-2xl">
          {suggestions.map((pred) => (
            <li key={pred.placeId}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handlePick(pred);
                }}
                className="w-full px-3 py-2.5 text-left hover:bg-[#181C23] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#F4F1EA] font-medium truncate">
                  {pred.mainText?.toString() || pred.text?.toString()}
                </p>
                {pred.secondaryText && (
                  <p className="text-[11px] text-[#9B9CA3] truncate">
                    {pred.secondaryText.toString()}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface InnerMapWorkspaceProps {
  defaultAlias: string;
  privacyMask: boolean;
  roomCode: string;
  onRoomCodeChange: (code: string) => void;
  onTransferRouteToRide: (route: PlannedMapRoute) => void;
  onOpenComms: (roomCode: string) => void;
}

function InnerMapWorkspace({
  defaultAlias,
  privacyMask,
  roomCode,
  onRoomCodeChange,
  onTransferRouteToRide,
  onOpenComms,
}: InnerMapWorkspaceProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [waypointDraftText, setWaypointDraftText] = useState('');
  const [origin, setOrigin] = useState<MapPoint | null>(null);
  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [waypoints, setWaypoints] = useState<MapPoint[]>([]);
  const [clickTarget, setClickTarget] = useState<'origin' | 'destination' | 'waypoint'>('origin');

  const [computing, setComputing] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);
  const [selectedPinInfo, setSelectedPinInfo] = useState<{
    lat: number;
    lng: number;
    title: string;
    subtitle: string;
  } | null>(null);

  // Live GPS + WebSocket tracking
  const [trackRole, setTrackRole] = useState<'client' | 'courier'>('client');
  const [gpsConsent, setGpsConsent] = useState(false);
  const [sharingGps, setSharingGps] = useState(false);
  const [myLivePos, setMyLivePos] = useState<{ lat: number; lng: number } | null>(null);
  const [peerPins, setPeerPins] = useState<Record<string, LivePeerPin>>({});
  const [wsConnected, setWsConnected] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((poly) => poly.setMap(null));
    polylinesRef.current = [];
  }, []);

  const stopLiveTracking = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'geo:stop' }));
          wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
        }
        wsRef.current.close();
      } catch {
        // ignore close errors
      }
      wsRef.current = null;
    }
    setSharingGps(false);
    setWsConnected(false);
    setPeerPins({});
    setMyLivePos(null);
  }, []);

  useEffect(() => {
    const onPanic = () => {
      stopLiveTracking();
      clearPolylines();
      setOrigin(null);
      setDestination(null);
      setWaypoints([]);
      setOriginText('');
      setDestText('');
      setRouteSummary(null);
      setSelectedPinInfo(null);
      setGpsStatus('Panic Wipe: zatrzymano GPS i wyczyszczono bieżącą trasę z ekranu.');
    };
    window.addEventListener('gd-panic-wipe', onPanic);
    return () => {
      window.removeEventListener('gd-panic-wipe', onPanic);
      stopLiveTracking();
      clearPolylines();
    };
  }, [clearPolylines, stopLiveTracking]);

  // Compute route via modern Routes API (Route.computeRoutes) when triggered explicitly
  const handleComputeRoute = useCallback(async () => {
    if (!routesLib || !map || !origin || !destination) return;
    setComputing(true);
    setRouteError(null);
    clearPolylines();

    try {
      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        intermediates: waypoints.map((wp) => ({ location: { lat: wp.lat, lng: wp.lng } })),
        travelMode: google.maps.TravelMode.DRIVING,
        routingPreference: google.maps.routes.RoutingPreference.TRAFFIC_AWARE,
        fields: ['distanceMeters', 'durationMillis', 'path', 'viewport', 'localizedValues'],
      };

      const { routes } = await routesLib.Route.computeRoutes(request);
      const primary = routes?.[0];
      if (!primary) {
        setRouteError('Nie znaleziono trasy drogowej między wskazanymi punktami.');
        setRouteSummary(null);
        return;
      }

      const polys = primary.createPolylines();
      polys.forEach((p) => {
        p.setOptions({
          strokeColor: '#C6A86B',
          strokeOpacity: 0.95,
          strokeWeight: 5,
        });
        p.setMap(map);
      });
      polylinesRef.current = polys;

      if (primary.viewport) {
        map.fitBounds(primary.viewport, { top: 64, right: 64, bottom: 64, left: 64 });
      }

      const distMeters = primary.distanceMeters ?? 0;
      const durMillis = primary.durationMillis ?? 0;
      const distKm = Math.max(1, distMeters / 1000);
      const durMin = Math.max(1, Math.round(durMillis / 60_000));
      const estimatedVipPln = Math.round(850 + distKm * 18 + waypoints.length * 320);

      setRouteSummary({
        distanceMeters: distMeters,
        durationMillis: durMillis,
        distanceText: primary.localizedValues?.distance || `${distKm.toFixed(1)} km`,
        durationText: primary.localizedValues?.duration || `${durMin} min`,
        estimatedVipPln,
      });
    } catch (err) {
      if (checkIsQuotaError(err)) {
        dispatchGmpQuotaExceeded();
        setRouteError('Przekroczono limit zapytań Google Maps Routes API.');
      } else {
        setRouteError(
          'Nie udało się wyznaczyć trasy przez Routes API. Sprawdź wybrane punkty lub uprawnienia klucza.',
        );
      }
      setRouteSummary(null);
    } finally {
      setComputing(false);
    }
  }, [clearPolylines, destination, map, origin, routesLib, waypoints]);

  // Trigger route calculation automatically once both origin & destination coordinates change (primitive deps!)
  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';
  const wpKey = waypoints.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join('|');

  useEffect(() => {
    if (originKey && destKey && routesLib && map) {
      void handleComputeRoute();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originKey, destKey, wpKey, Boolean(routesLib), Boolean(map)]);

  const handleMapClick = (ev: MapMouseEvent) => {
    const ll = ev.detail.latLng;
    if (!ll) return;
    const coordLabel = `Punkt GPS (${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)})`;
    if (clickTarget === 'origin') {
      setOrigin({ id: 'origin', label: coordLabel, lat: ll.lat, lng: ll.lng });
      setOriginText(coordLabel);
      setClickTarget('destination');
    } else if (clickTarget === 'destination') {
      setDestination({ id: 'destination', label: coordLabel, lat: ll.lat, lng: ll.lng });
      setDestText(coordLabel);
    } else {
      if (waypoints.length >= 6) return;
      setWaypoints((prev) => [
        ...prev,
        { id: `wp-${Date.now()}`, label: coordLabel, lat: ll.lat, lng: ll.lng },
      ]);
    }
  };

  const startLiveTracking = () => {
    const cleanRoom = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,48}$/.test(cleanRoom)) {
      setGpsStatus('Podaj poprawny kod pokoju trasy (3–48 znaków, np. GD-TRASA-VIP1).');
      return;
    }
    if (!gpsConsent) {
      setGpsStatus('Zaznacz dobrowolną zgodę na chwilowe udostępnianie pozycji GPS.');
      return;
    }
    stopLiveTracking();
    setGpsStatus('Łączenie z pokojem śledzenia trasy...');

    const ws = new WebSocket(buildWsUrl('/ws/ghost-comms'));
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(
        JSON.stringify({
          type: 'room:join',
          roomId: cleanRoom,
          role: trackRole,
          alias: defaultAlias || (trackRole === 'courier' ? 'Kierowca GD' : 'Klient GD'),
        }),
      );
      setGpsStatus(`Połączono z pokojem ${cleanRoom}. Pozycja nie jest zapisywana w bazie.`);

      if ('geolocation' in navigator) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const { latitude, longitude, heading } = pos.coords;
            setMyLivePos({ lat: latitude, lng: longitude });
            setSharingGps(true);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'geo:update',
                  lat: latitude,
                  lng: longitude,
                  heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
                }),
              );
            }
          },
          () => {
            setGpsStatus(
              'Odbierasz pozycję drugiej strony. Przeglądarka nie udzieliła dostępu do własnego GPS.',
            );
          },
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (data.type === 'geo:update') {
          const peerId = String(data.peerId || '');
          const lat = typeof data.lat === 'number' ? data.lat : null;
          const lng = typeof data.lng === 'number' ? data.lng : null;
          if (!peerId || lat === null || lng === null) return;
          setPeerPins((prev) => ({
            ...prev,
            [peerId]: {
              peerId,
              role: data.role === 'courier' ? 'courier' : 'client',
              alias: String(data.alias || 'Uczestnik'),
              lat,
              lng,
              heading: typeof data.heading === 'number' ? data.heading : null,
              updatedAt: Date.now(),
            },
          }));
        } else if (data.type === 'geo:stop' || data.type === 'peer:left') {
          const peerId = String(data.peerId || '');
          setPeerPins((prev) => {
            const next = { ...prev };
            delete next[peerId];
            return next;
          });
        }
      } catch {
        // ignore invalid frames
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      setSharingGps(false);
    };
  };

  const centerOnMyGps = () => {
    if (myLivePos && map) {
      map.panTo(myLivePos);
      map.setZoom(14);
    }
  };

  const handleBookFromMap = () => {
    if (!origin || !destination) return;
    onTransferRouteToRide({
      pickup: origin.label,
      dropoff: destination.label,
      waypoints: waypoints.map((w) => w.label),
      distanceKm: routeSummary ? Number((routeSummary.distanceMeters / 1000).toFixed(1)) : undefined,
      durationMinutes: routeSummary ? Math.round(routeSummary.durationMillis / 60_000) : undefined,
      roomCode: roomCode.trim().toUpperCase(),
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Control Panel */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="border border-white/[0.08] bg-[#13161B] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl text-[#F4F1EA]">Planowanie trasy VIP</h2>
            <button
              type="button"
              onClick={() => {
                clearPolylines();
                setOrigin(null);
                setDestination(null);
                setWaypoints([]);
                setOriginText('');
                setDestText('');
                setRouteSummary(null);
                setRouteError(null);
                setClickTarget('origin');
              }}
              className="text-[11px] text-[#9B9CA3] hover:text-[#F4F1EA] underline cursor-pointer"
            >
              Wyczyść
            </button>
          </div>

          <PlaceSearchInput
            label="Punkt odbioru (A)"
            placeholder="Wpisz adres, hotel lub lotnisko (Google Places)..."
            value={privacyMask && origin ? maskPii(origin.label, true, 'address') : originText}
            onChangeText={setOriginText}
            onSelectPoint={(pt) => {
              setOrigin({ id: 'origin', ...pt });
              if (map && !destination) {
                map.panTo({ lat: pt.lat, lng: pt.lng });
                map.setZoom(13);
              }
            }}
          />

          {/* Waypoints list */}
          <div className="space-y-2">
            <PlaceSearchInput
              label={`Przystanek pośredni (${waypoints.length}/6)`}
              placeholder="Opcjonalny przystanek po drodze..."
              value={waypointDraftText}
              disabled={waypoints.length >= 6}
              onChangeText={setWaypointDraftText}
              onSelectPoint={(pt) => {
                setWaypoints((prev) => [...prev, { id: `wp-${Date.now()}`, ...pt }]);
                setWaypointDraftText('');
              }}
            />
            {waypoints.length > 0 && (
              <ul className="border border-white/[0.08] bg-[#0A0B0D] divide-y divide-white/[0.06]">
                {waypoints.map((wp, idx) => (
                  <li
                    key={wp.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-[#F4F1EA]">
                      <span className="font-mono text-[#C6A86B] mr-1.5">{idx + 1}.</span>
                      {maskPii(wp.label, privacyMask, 'address')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWaypoints((prev) => prev.filter((item) => item.id !== wp.id))}
                      className="text-[#9B9CA3] hover:text-[#F87171] cursor-pointer shrink-0"
                      aria-label="Usuń przystanek"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <PlaceSearchInput
            label="Miejsce docelowe (B)"
            placeholder="Wpisz adres docelowy lub terminal FBO..."
            value={
              privacyMask && destination ? maskPii(destination.label, true, 'address') : destText
            }
            onChangeText={setDestText}
            onSelectPoint={(pt) => {
              setDestination({ id: 'destination', ...pt });
              if (map && !origin) {
                map.panTo({ lat: pt.lat, lng: pt.lng });
                map.setZoom(13);
              }
            }}
          />

          {/* Click-on-map mode selector */}
          <div className="pt-2 border-t border-white/[0.06] space-y-2">
            <span className="text-[11px] text-[#9B9CA3] block">
              Lub kliknij bezpośrednio na mapie, aby ustawić:
            </span>
            <div className="grid grid-cols-3 border border-white/10 bg-[#0A0B0D]">
              {[
                { id: 'origin', label: 'Odbiór A' },
                { id: 'waypoint', label: '+ Punkt' },
                { id: 'destination', label: 'Cel B' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setClickTarget(m.id as 'origin' | 'destination' | 'waypoint')}
                  className={`py-1.5 text-[11px] font-medium cursor-pointer ${
                    clickTarget === m.id ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!origin || !destination || computing}
            onClick={() => void handleComputeRoute()}
            className="w-full py-2.5 px-4 border border-[#C6A86B]/60 text-[#C6A86B] hover:bg-[#C6A86B]/10 disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RouteIcon className="w-3.5 h-3.5" />
            {computing ? 'Wyznaczanie trasy (ruch na żywo)...' : 'Przelicz trasę (Routes API)'}
          </button>

          {routeError && (
            <p className="text-xs text-[#F87171] border border-[#F87171]/30 bg-[#0A0B0D] p-3">
              {routeError}
            </p>
          )}

          {routeSummary && (
            <div className="p-4 border border-[#C6A86B]/40 bg-[#0A0B0D] space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#6F727A]">Dystans</p>
                  <p className="font-mono text-base text-[#F4F1EA] tabular-nums">
                    {routeSummary.distanceText}
                  </p>
                </div>
                <div>
                  <p className="text-[#6F727A]">Czas przejazdu (ETA)</p>
                  <p className="font-mono text-base text-[#C6A86B] tabular-nums">
                    {routeSummary.durationText}
                  </p>
                </div>
              </div>
              <div className="flex items-baseline justify-between border-t border-white/[0.06] pt-2.5 text-xs">
                <span className="text-[#9B9CA3]">Orientacyjna taryfa VIP</span>
                <span className="font-mono text-sm text-[#F4F1EA] tabular-nums">
                  {formatCurrencyPln(routeSummary.estimatedVipPln)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleBookFromMap}
                className="w-full py-2.5 px-3 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                Przekaż trasę do rezerwacji VIP
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Live Trip GPS Sharing (Zero-Retention, Explicit Opt-In) */}
        <div className="border border-white/[0.08] bg-[#13161B] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#F4F1EA] inline-flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-[#C6A86B]" />
              Śledzenie trasy na żywo (GPS)
            </h3>
            <span className="text-[11px] font-mono text-[#9B9CA3]">
              {wsConnected ? 'Aktywne' : 'Wyłączone'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              maxLength={48}
              value={roomCode}
              disabled={wsConnected}
              onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
              className="col-span-2 px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none disabled:opacity-60"
              placeholder="Kod pokoju trasy"
            />
            <button
              type="button"
              disabled={wsConnected}
              onClick={() => setTrackRole((r) => (r === 'client' ? 'courier' : 'client'))}
              className="px-2 py-2 border border-white/10 bg-[#0A0B0D] text-[11px] text-[#C6A86B] cursor-pointer disabled:opacity-60"
            >
              {trackRole === 'client' ? 'Klient' : 'Kurier'}
            </button>
          </div>

          <label className="flex items-start gap-2 text-[11px] text-[#9B9CA3] cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={gpsConsent}
              disabled={wsConnected}
              onChange={(e) => setGpsConsent(e.target.checked)}
              className="mt-0.5 accent-[#C6A86B]"
            />
            <span>
              Wyrażam dobrowolną zgodę na chwilowe udostępnianie mojej pozycji GPS uczestnikom
              pokoju <span className="font-mono text-[#F4F1EA]">{roomCode}</span>. Historia
              lokalizacji nie jest zapisywana (zgoda odwoływana jednym kliknięciem).
            </span>
          </label>

          <div className="flex gap-2">
            {wsConnected ? (
              <button
                type="button"
                onClick={stopLiveTracking}
                className="flex-1 py-2 px-3 border border-[#F87171]/50 text-[#F87171] hover:bg-[#F87171]/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                Zatrzymaj GPS
              </button>
            ) : (
              <button
                type="button"
                onClick={startLiveTracking}
                className="flex-1 py-2 px-3 bg-[#181C23] border border-[#C6A86B]/60 text-[#C6A86B] hover:bg-[#C6A86B]/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" />
                Udostępnij pozycję Live
              </button>
            )}

            {myLivePos && (
              <button
                type="button"
                onClick={centerOnMyGps}
                className="px-3 py-2 border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] cursor-pointer"
                title="Wyśrodkuj na mojej pozycji"
                aria-label="Wyśrodkuj na mojej pozycji"
              >
                <LocateFixed className="w-4 h-4" />
              </button>
            )}
          </div>

          {gpsStatus && <p className="text-[11px] text-[#9B9CA3] leading-relaxed">{gpsStatus}</p>}

          <button
            type="button"
            onClick={() => onOpenComms(roomCode.trim().toUpperCase())}
            className="w-full py-2 px-3 border border-white/10 text-xs text-[#F4F1EA] hover:border-[#C6A86B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageSquareLock className="w-3.5 h-3.5 text-[#C6A86B]" />
            Czat E2EE i Video dla pokoju {roomCode}
          </button>
        </div>
      </aside>

      {/* Right Interactive Map Stage */}
      <div className="lg:col-span-8 border border-white/[0.08] bg-[#0B0C0F] flex flex-col">
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0E1014] flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B9CA3]">
          <span className="inline-flex items-center gap-1.5 text-[#F4F1EA]">
            <MapPin className="w-3.5 h-3.5 text-[#C6A86B]" />
            Kliknięcie na mapie ustawia:{' '}
            <strong className="text-[#C6A86B] font-medium">
              {clickTarget === 'origin'
                ? 'Punkt odbioru (A)'
                : clickTarget === 'destination'
                  ? 'Cel podróży (B)'
                  : 'Przystanek pośredni'}
            </strong>
          </span>
          <span className="font-mono text-[11px] text-[#6F727A]">
            {sharingGps ? 'GPS Live aktywny · ' : ''}
            Aktywne piny partnerów: {Object.keys(peerPins).length}
          </span>
        </div>

        <div className="h-[520px] lg:h-[640px] w-full relative">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            colorScheme="DARK"
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={11}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            onClick={handleMapClick}
            className="w-full h-full"
          >
            {origin && (
              <AdvancedMarker
                position={{ lat: origin.lat, lng: origin.lng }}
                title="Punkt odbioru (A)"
                onClick={() =>
                  setSelectedPinInfo({
                    lat: origin.lat,
                    lng: origin.lng,
                    title: 'Punkt odbioru (A)',
                    subtitle: maskPii(origin.label, privacyMask, 'address'),
                  })
                }
              >
                <div className="w-8 h-8 bg-[#C6A86B] text-[#0A0B0D] font-mono text-xs font-bold flex items-center justify-center border-2 border-[#0A0B0D] shadow-lg">
                  A
                </div>
              </AdvancedMarker>
            )}

            {waypoints.map((wp, idx) => (
              <AdvancedMarker
                key={wp.id}
                position={{ lat: wp.lat, lng: wp.lng }}
                title={`Przystanek ${idx + 1}`}
                onClick={() =>
                  setSelectedPinInfo({
                    lat: wp.lat,
                    lng: wp.lng,
                    title: `Przystanek pośredni #${idx + 1}`,
                    subtitle: maskPii(wp.label, privacyMask, 'address'),
                  })
                }
              >
                <div className="w-6 h-6 bg-[#181C23] text-[#C6A86B] font-mono text-[11px] font-semibold flex items-center justify-center border border-[#C6A86B] shadow">
                  {idx + 1}
                </div>
              </AdvancedMarker>
            ))}

            {destination && (
              <AdvancedMarker
                position={{ lat: destination.lat, lng: destination.lng }}
                title="Miejsce docelowe (B)"
                onClick={() =>
                  setSelectedPinInfo({
                    lat: destination.lat,
                    lng: destination.lng,
                    title: 'Miejsce docelowe (B)',
                    subtitle: maskPii(destination.label, privacyMask, 'address'),
                  })
                }
              >
                <div className="w-8 h-8 bg-[#F4F1EA] text-[#0A0B0D] font-mono text-xs font-bold flex items-center justify-center border-2 border-[#C6A86B] shadow-lg">
                  B
                </div>
              </AdvancedMarker>
            )}

            {myLivePos && (
              <AdvancedMarker
                position={myLivePos}
                title="Twoja bieżąca pozycja GPS"
                onClick={() =>
                  setSelectedPinInfo({
                    lat: myLivePos.lat,
                    lng: myLivePos.lng,
                    title: `Twoja pozycja (${trackRole === 'courier' ? 'Kurier' : 'Klient'})`,
                    subtitle: `${myLivePos.lat.toFixed(5)}, ${myLivePos.lng.toFixed(5)}`,
                  })
                }
              >
                <div className="px-2 py-1 bg-[#34D399] text-[#0A0B0D] font-mono text-[10px] font-bold border border-[#0A0B0D] shadow-lg">
                  TY
                </div>
              </AdvancedMarker>
            )}

            {Object.values(peerPins).map((pin) => (
              <AdvancedMarker
                key={pin.peerId}
                position={{ lat: pin.lat, lng: pin.lng }}
                title={pin.alias}
                onClick={() =>
                  setSelectedPinInfo({
                    lat: pin.lat,
                    lng: pin.lng,
                    title: `${pin.alias} (${pin.role === 'courier' ? 'Kurier / Kierowca' : 'Klient VIP'})`,
                    subtitle: `Aktualizacja: ${new Date(pin.updatedAt).toLocaleTimeString('pl-PL')}`,
                  })
                }
              >
                <div className="px-2 py-1 bg-[#0A0B0D] text-[#C6A86B] font-mono text-[10px] font-bold border border-[#C6A86B] shadow-lg whitespace-nowrap">
                  {pin.role === 'courier' ? 'KURIER' : 'KLIENT'} · {pin.alias.slice(0, 8)}
                </div>
              </AdvancedMarker>
            ))}

            {selectedPinInfo && (
              <InfoWindow
                position={{ lat: selectedPinInfo.lat, lng: selectedPinInfo.lng }}
                onCloseClick={() => setSelectedPinInfo(null)}
              >
                <div className="text-[#0A0B0D] text-xs space-y-0.5 max-w-[220px] pr-2">
                  <p className="font-semibold">{selectedPinInfo.title}</p>
                  <p className="text-[#374151]">{selectedPinInfo.subtitle}</p>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </div>

        <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0E1014] text-[11px] text-[#6F727A] flex flex-wrap items-center justify-between gap-2">
          <span>
            Wskazówka: wyszukaj adresy przez Google Places lub kliknij dwa punkty na mapie, aby
            wyznaczyć trasę z uwzględnieniem natężenia ruchu.
          </span>
          <span className="inline-flex items-center gap-1 text-[#9B9CA3]">
            <Plus className="w-3 h-3 text-[#C6A86B]" />
            Maks. 6 przystanków pośrednich
          </span>
        </div>
      </div>
    </div>
  );
}

interface LiveMapSectionProps {
  defaultAlias: string;
  privacyMask: boolean;
  roomCode: string;
  onRoomCodeChange: (code: string) => void;
  onTransferRouteToRide: (route: PlannedMapRoute) => void;
  onOpenComms: (roomCode: string) => void;
}

export function LiveMapSection(props: LiveMapSectionProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">
            02. Cyfrowa mapa i nawigacja VIP
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Mapa planowania i śledzenia przejazdów
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Wyznaczaj dyskretne trasy wieloetapowe z natężeniem ruchu na żywo, sprawdzaj dystans i
            czas dojazdu oraz udostępniaj pozycję GPS kierowcy wyłącznie za Twoją zgodą — bez
            zapisu historii po zakończeniu kursu.
          </p>
        </div>
      </div>

      {!apiKey ? (
        <div className="border border-white/[0.08] bg-[#13161B] p-10 text-center space-y-3">
          <MapPin className="w-7 h-7 text-[#C6A86B] mx-auto" />
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Brak skonfigurowanego klucza Google Maps API
          </h2>
          <p className="text-sm text-[#9B9CA3] max-w-lg mx-auto">
            Aby uruchomić interaktywną mapę tras i wyszukiwarkę Google Places, upewnij się, że w
            sekretach środowiska znajduje się klucz <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span>.
          </p>
        </div>
      ) : (
        <APIProvider apiKey={apiKey} language="pl" region="PL">
          <InnerMapWorkspace {...props} />
        </APIProvider>
      )}
    </div>
  );
}
