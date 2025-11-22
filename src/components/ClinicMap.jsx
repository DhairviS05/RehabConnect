import React, { useRef, useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { FaCheckCircle, FaPhone, FaMapMarkerAlt, FaGlobe, FaEnvelope, FaUserMd, FaCrosshairs } from "react-icons/fa";

// Fix default icon issue in Leaflet
import iconUrl from "leaflet/dist/images/marker-icon.png";
import iconShadow from "leaflet/dist/images/marker-shadow.png";

const defaultIcon = new L.Icon({
  iconUrl,
  shadowUrl: iconShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const verifiedIcon = new L.Icon({
  iconUrl: "https://maps.google.com/mapfiles/ms/icons/green-dot.png",
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const userIcon = new L.Icon({

  iconUrl: "https://maps.google.com/mapfiles/ms/icons/blue-dot.png",

  iconSize: [32, 32],

  iconAnchor: [16, 32],

  popupAnchor: [0, -32],

});



// Google Maps-style marker icons

const redIcon = new L.Icon({

  iconUrl: "https://maps.google.com/mapfiles/ms/icons/red-dot.png",

  iconSize: [32, 32],

  iconAnchor: [16, 32],

  popupAnchor: [0, -32],

});

const greenIcon = new L.Icon({

  iconUrl: "https://maps.google.com/mapfiles/ms/icons/green-dot.png",

  iconSize: [32, 32],

  iconAnchor: [16, 32],

  popupAnchor: [0, -32],

});

const blueIcon = new L.Icon({

  iconUrl: "https://maps.google.com/mapfiles/ms/icons/blue-dot.png",

  iconSize: [32, 32],

  iconAnchor: [16, 32],

  popupAnchor: [0, -32],

});

function MapSync({ clinics, selectedClinicId }) {
  const map = useMap();
  useEffect(() => {
    const selected = clinics.find((c) => c.id === selectedClinicId);
    if (selected && typeof selected.lat === 'number' && typeof selected.long === 'number') {
      map.setView([selected.lat, selected.long], 13, { animate: true });
    }
  }, [selectedClinicId, clinics, map]);
  return null;
}

const ClinicMap = ({ clinics, selectedClinicId, onMarkerClick, blurredClinicIds = [] }) => {
  // Only use clinics with valid lat/long numbers for markers
  const validClinics = clinics.filter(
    clinic => typeof clinic.lat === 'number' && !isNaN(clinic.lat) && typeof clinic.long === 'number' && !isNaN(clinic.long)
  );
  // Use 'long' for longitude everywhere
  const initial = validClinics.length > 0
    ? { lat: validClinics[0].lat, long: validClinics[0].long }
    : { lat: 20.5937, long: 78.9629 };
  const [userLocation, setUserLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const mapRef = useRef();

  // Locate user and center map
  const handleLocate = () => {
  console.log("Locate button clicked ");

  if (!navigator.geolocation) {
    console.log("Geolocation NOT supported ");
    return;
  }

  console.log("Requesting location…");

  setLocating(true);

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      console.log("Location received ", pos.coords);

      setUserLocation({
        lat: pos.coords.latitude,
        long: pos.coords.longitude,
      });

      if (mapRef.current) {
        console.log("Map ref OK – recentering...");
        mapRef.current.setView(
          [pos.coords.latitude, pos.coords.longitude],
          14,
          { animate: true }
        );
      }

      setLocating(false);
    },
    (err) => {
      console.log("Location ERROR", err);
      setLocating(false);
    },
    { enableHighAccuracy: true }
  );
};

  // Get map instance
  function SetMapRef() {
    const map = useMap();
    useEffect(() => {
      mapRef.current = map;
    }, [map]);
    return null;
  }

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.eachLayer((layer) => {
      if (layer instanceof L.Marker) {
        mapRef.current.removeLayer(layer);
      }
    });
    validClinics.forEach((clinic) => {
      if (clinic.lat && clinic.long) {
        const isBlurred = blurredClinicIds.includes(clinic.id);
        const markerIcon = clinic.verified ? greenIcon : redIcon;
        const marker = L.marker([clinic.lat, clinic.long], { icon: markerIcon })
          .addTo(mapRef.current)
          .on("click", () => {
            if (isBlurred) {
              marker.bindPopup(`<div style='filter: blur(3px); pointer-events: none; user-select: none;'>${clinic.name}<br/>${clinic.address || ''}</div><div style='filter:none; color:#888; font-size:13px; margin-top:8px;'>Unlock premium to view details</div>`).openPopup();
            } else {
              onMarkerClick(clinic.id);
            }
          });
        if (clinic.id === selectedClinicId) {
          marker.openPopup();
        }
      }
    });
    // Add user location marker if set
    if (userLocation) {
      L.marker([userLocation.lat, userLocation.long], { icon: blueIcon })
        .addTo(mapRef.current)
        .bindPopup("You are here");
    }
  }, [validClinics, selectedClinicId, onMarkerClick, blurredClinicIds, userLocation]);

  return (
    <div className="w-full h-[250px] md:h-full rounded-lg overflow-hidden border shadow-md relative">
      <MapContainer
        center={[initial.lat, initial.long]}
        zoom={12}
        scrollWheelZoom={true}
        className="w-full h-full min-h-[250px] md:min-h-[400px]"
        style={{ height: "100%", width: "100%" }}
      >
        <SetMapRef />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {validClinics.filter(clinic => !blurredClinicIds.includes(clinic.id)).map((clinic) => (
          <Marker
            key={clinic.id}
            position={[clinic.lat, clinic.long]}
            icon={clinic.verified ? verifiedIcon : defaultIcon}
            eventHandlers={{
              click: () => onMarkerClick(clinic.id),
            }}
          >
            <Popup minWidth={240} maxWidth={320}>
              <div className="flex flex-col items-center gap-2 p-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-semibold text-base text-slate-800 text-center">{clinic.name}</span>
                  {clinic.verified && <FaCheckCircle className="text-green-500" title="Verified" />}
                </div>
                <div className="flex flex-col gap-1 w-full text-xs text-slate-600 mb-1">
                  <span className="flex items-center gap-1"><FaMapMarkerAlt /> {clinic.address}</span>
                  <span className="flex items-center gap-1"><FaPhone /> {clinic.phone}</span>
                  {clinic.gmapLink && (
                    <span className="flex items-center gap-1"><a href={clinic.gmapLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">View on Google Maps</a></span>
                  )}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
        <MapSync clinics={clinics} selectedClinicId={selectedClinicId} />
      </MapContainer>
      <button
        onClick={handleLocate}
        className="absolute top-4 right-4 z-[1000] bg-white border border-slate-200 shadow px-3 py-2 rounded-full flex items-center gap-2 hover:bg-blue-50 transition"
        title="Locate Me"
        disabled={locating}
      >
        <FaCrosshairs className="text-blue-600" />
        {locating ? "Locating..." : "My Location"}
      </button>
    </div>
  );
};

export default ClinicMap;