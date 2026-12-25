import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM } from '../data/seed';
import { Hospital, Incident, Unit } from '../types/relay';

interface IncidentMapProps {
  incidents: Incident[];
  units: Unit[];
  hospitals: Hospital[];
  selectedIncidentId: string | null;
  onSelectIncident?: (id: string) => void;
  heightClass?: string;
}

function makeIncidentIcon(inc: Incident, selected: boolean): L.DivIcon {
  const color =
    inc.status === 'alert_received'
      ? '#DC2626'
      : inc.status === 'unit_assigned' || inc.status === 'acknowledged'
      ? '#D97706'
      : inc.status === 'closed'
      ? '#64748B'
      : '#0F766E';
  const size = selected ? 20 : 14;
  const ring =
    inc.status === 'alert_received'
      ? `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid ${color};opacity:0.55;" class="pulse-ring"></span>`
      : '';
  return L.divIcon({
    className: 'relay-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      ${ring}
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></div>
    </div>`,
  });
}

function makeTagIcon(label: string, bg: string): L.DivIcon {
  return L.divIcon({
    className: 'relay-pin',
    iconSize: [32, 22],
    iconAnchor: [16, 11],
    html: `<div style="background:${bg};color:#fff;font-size:11px;font-weight:700;padding:2px 6px;border-radius:6px;border:1.5px solid #fff;box-shadow:0 2px 5px rgba(15,23,42,0.28);white-space:nowrap;">${label}</div>`,
  });
}

export const IncidentMap: React.FC<IncidentMapProps> = ({
  incidents,
  units,
  hospitals,
  selectedIncidentId,
  onSelectIncident,
  heightClass = 'h-64',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: MAP_DEFAULT_CENTER,
      zoom: MAP_DEFAULT_ZOOM,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    for (const unit of units) {
      const marker = L.marker([unit.lat, unit.lng], {
        icon: makeTagIcon(unit.name.replace('Unit ', 'U'), unit.status === 'available' ? '#0F766E' : '#475569'),
      }).addTo(layer);
      marker.bindTooltip(`${unit.name} · ${unit.status}`);
    }

    for (const h of hospitals) {
      const marker = L.marker([h.lat, h.lng], {
        icon: makeTagIcon(
          h.name.replace('Hospital ', 'H'),
          h.status === 'available' && h.is_trauma_facility ? '#0369A1' : '#64748B'
        ),
      }).addTo(layer);
      marker.bindTooltip(`${h.name} · ${h.is_trauma_facility ? 'Trauma' : 'General'} · ${h.status}`);
    }

    for (const inc of incidents) {
      if (inc.lat === null || inc.lng === null) continue;
      const isSelected = inc.id === selectedIncidentId;
      const marker = L.marker([inc.lat, inc.lng], {
        icon: makeIncidentIcon(inc, isSelected),
        zIndexOffset: isSelected ? 500 : 100,
      }).addTo(layer);
      marker.bindTooltip(`${inc.id} · ${inc.corridor_label}`);
      if (onSelectIncident) marker.on('click', () => onSelectIncident(inc.id));
      if (isSelected) map.panTo([inc.lat, inc.lng], { animate: true, duration: 0.35 });
    }
  }, [incidents, units, hospitals, selectedIncidentId, onSelectIncident]);

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Alert
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-700" /> Unit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-700" /> Trauma Hospital
          </span>
        </div>
        <span className="text-slate-500">Simulated responders · Vehicle GPS may be live</span>
      </div>
    </div>
  );
};
