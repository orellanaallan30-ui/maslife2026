// Mapa opcional del checkout: la persona marca su casa (toque en el mapa, arrastre del
// pin o "usar mi ubicación"). Se carga solo si lo abre. Mapa de OpenStreetMap con Leaflet.
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface Punto { lat: number; lng: number }

const SANTIAGO: Punto = { lat: -33.4489, lng: -70.6693 };
const PIN = L.divIcon({
  className: '',
  html: '<span class="material-icons-round" style="font-size:40px;color:#0B4F5C;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))">place</span>',
  iconSize: [40, 40], iconAnchor: [20, 38],
});

const MapaUbicacion: React.FC<{ valor: Punto | null; alCambiar: (p: Punto | null) => void }> = ({ valor, alCambiar }) => {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const pin = useRef<L.Marker | null>(null);
  const [aviso, setAviso] = useState('');
  const cambiar = useRef(alCambiar);
  cambiar.current = alCambiar;

  const ponerPin = (p: Punto, centrar = false) => {
    if (!mapa.current) return;
    if (!pin.current) {
      pin.current = L.marker([p.lat, p.lng], { icon: PIN, draggable: true, keyboard: false }).addTo(mapa.current);
      pin.current.on('dragend', () => { const ll = pin.current!.getLatLng(); cambiar.current({ lat: ll.lat, lng: ll.lng }); });
    } else pin.current.setLatLng([p.lat, p.lng]);
    if (centrar) mapa.current.setView([p.lat, p.lng], 17);
    cambiar.current(p);
  };

  useEffect(() => {
    if (!caja.current || mapa.current) return;
    const inicio = valor || SANTIAGO;
    mapa.current = L.map(caja.current, { zoomControl: true, attributionControl: true }).setView([inicio.lat, inicio.lng], valor ? 17 : 11);
    mapa.current.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(mapa.current);
    if (valor) ponerPin(valor);
    mapa.current.on('click', (e: L.LeafletMouseEvent) => ponerPin({ lat: e.latlng.lat, lng: e.latlng.lng }));
    return () => { mapa.current?.remove(); mapa.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const miUbicacion = () => {
    setAviso('');
    if (!navigator.geolocation) { setAviso('Tu navegador no permite compartir la ubicación. Toca el mapa para marcar tu casa.'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => ponerPin({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true),
      () => setAviso('No pudimos obtener tu ubicación. Toca el mapa para marcar tu casa.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-2">
      <div ref={caja} className="h-64 w-full overflow-hidden rounded-xl border-2 border-slate-200" style={{ zIndex: 0 }} aria-label="Mapa para marcar tu dirección" />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={miUbicacion} className="inline-flex items-center gap-1 font-bold text-[#0B4F5C] underline">
          <span aria-hidden="true" className="material-icons-round text-base">my_location</span>Usar mi ubicación
        </button>
        {valor && (
          <button type="button" onClick={() => { pin.current?.remove(); pin.current = null; alCambiar(null); }} className="font-bold text-slate-500 underline">
            Quitar punto
          </button>
        )}
        <span className="text-slate-500">{valor ? 'Punto marcado. Puedes arrastrar el pin para ajustarlo.' : 'Toca el mapa donde está tu casa.'}</span>
      </div>
      {aviso && <p className="text-sm font-bold text-amber-700">{aviso}</p>}
    </div>
  );
};

export default MapaUbicacion;
