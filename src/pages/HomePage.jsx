import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { getDistance } from "geolib";
import Fuse from "fuse.js";
import ClinicCard from "../components/ClinicCard";
import ClinicMap from "../components/ClinicMap";
import Filters from "../components/Filters";
import { useMediaQuery } from 'react-responsive';
import { API_BASE_URL, fetchClinics, getApiUrl } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import Header from "../components/Header";

function getUnique(arr, key) {
  return [...new Set(arr.map((item) => item[key]).filter(Boolean))];
}


const fuseOptions = {
  keys: [
    "name",
    "address",
    "pincode",
    "phone",
    "location",   // <-- critical for city match!
    "district",   // <-- add if exists in data
    "area",       // <-- add if exists in data
    "city",       // <-- add if exists in data
    "status",
    "timings",
    "gmapLink",
    "website"
  ],
  threshold: 0.3,
  includeScore: true,
};

const HomePage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [clinicsData, setClinicsData] = useState([]);
  const [selectedClinicId, setSelectedClinicId] = useState(null);
  const [search, setSearch] = useState("");
  const [distance, setDistance] = useState("");
  const [surgeon, setSurgeon] = useState("");
  const [service, setService] = useState("");
  const [userLocation, setUserLocation] = useState(null);
  const [mapCenter, setMapCenter] = useState(null);
  const [locationError, setLocationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recentViews, setRecentViews] = useState([]);
  const [recentClinics, setRecentClinics] = useState([]);

  // Fetch clinics from backend
useEffect(() => {
  setLoading(true);

  fetchClinics(search)
    .then(data => {
      console.log("Clinics received for ", search, ":", data);
      setClinicsData(data);
      setSelectedClinicId(null);
      setLoading(false);

      // ✅ Center map on first clinic result
      if (data.length > 0) {
        setLocationError(""); // Always clear if clinics found!
        if (window.myMap) {
          const first = data[0];
          window.myMap.setView([first.latitude, first.longitude], 12);
        }
      } 
      else {
        setLocationError("No clinics found in this area.");
      }
    })
    .catch(() => {
      setError("Failed to load clinics from backend.");
      setLoading(false);
    });
}, [search]);

  // centering on user's location
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),

        (err) => setLocationError("Location access denied. Distance will not be personalized."),

        { enableHighAccuracy: true }
      );
    } else {
      setLocationError("Geolocation not supported.");
    }
  }, []);

  // centering map on searched city
  /* useEffect(() => {
    if (search) {
      fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(search)}`)
        .then(res => res.json())
        .then(data => {
          if (data && data.length > 0) {
            setMapCenter({ lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) });
            setLocationError("");
          } else {
            setLocationError("Location not found. Please try another city or area.");
          }
        })
        .catch((err) => {
          console.error("Failed to fetch location from Nominatim:", err);
          setLocationError("Location service is currently unavailable. Please try again later.");
        });
    }
  }, [search]); */

  
  // Fuzzy search
  /* const fuse = useMemo(() => new Fuse(clinicsData, fuseOptions), [clinicsData]);
  let filteredClinics = clinicsData;
  if (search.trim()) {
    const fuseResults = fuse.search(search.trim());
    filteredClinics = fuseResults.map(r => r.item);
  } */

    let filteredClinics = clinicsData;
    console.log('Filtered clinics after fuzzy (or unfiltered):', filteredClinics);

  // Calculate distance for each clinic
  const clinicsWithDistance = filteredClinics.map((clinic) => {
    let dist = null;
    if (userLocation && clinic.lat && clinic.long) {
      dist = getDistance(
        { latitude: userLocation.lat, longitude: userLocation.lng },
        { latitude: clinic.lat, longitude: clinic.long }
      ) / 1000;
    }
    return { ...clinic, calculatedDistance: dist };
  });
  console.log('With distance:', clinicsWithDistance);

  // Filter by pincode if entered in search
  let clinicsToShow = clinicsWithDistance;
  console.log('Initial clinicsToShow:', clinicsToShow);
  const pincodeMatch = search.trim().match(/\b\d{6}\b/);
  if (pincodeMatch) {
    clinicsToShow = clinicsToShow.filter(c => c.pincode === pincodeMatch[0]);
    console.log('clinicsToShow after pincode filter:', clinicsToShow);
  } else if (userLocation && distance) {
    clinicsToShow = clinicsToShow.filter(
      (c) => c.calculatedDistance !== null && c.calculatedDistance <= parseFloat(distance)
    );
    console.log('clinicsToShow after distance filter:', clinicsToShow);
  } /* else if (userLocation) {
    clinicsToShow = clinicsToShow.filter(
      (c) => c.calculatedDistance !== null && c.calculatedDistance <= 20
    );
    console.log('clinicsToShow after default distance filter (20km):', clinicsToShow);
  } */ 
  // clinicsToShow = clinicsToShow.filter(c => c.lat && c.long);
  clinicsToShow = clinicsToShow.filter(c => (
  typeof c.lat === 'number' && !isNaN(c.lat) &&
  typeof c.long === 'number' && !isNaN(c.long)
));
// Or, for debugging, comment this line out completely to see all clinics!

  // Filters for rating, verified, operational
  const [minRating, setMinRating] = useState(0);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [operationalOnly, setOperationalOnly] = useState(false);

  clinicsToShow = clinicsToShow.filter(clinic => {
  const matchesRating = !minRating || (clinic.rating != null && clinic.rating >= minRating);
  const matchesVerified = !verifiedOnly || clinic.verified === true;
  const matchesOperational = !operationalOnly
    || (clinic.status && clinic.status.toLowerCase() === 'operational');
  return matchesRating && matchesVerified && matchesOperational;
});
  clinicsToShow = clinicsToShow.filter(clinic => {
  const matchesSurgeon = !surgeon || (clinic.surgeon && clinic.surgeon === surgeon);
  const matchesService = !service
    || (Array.isArray(clinic.services) && clinic.services.includes(service));
  return matchesSurgeon && matchesService;
});

  // Sort by calculated distance (ascending)
  clinicsToShow = clinicsToShow.sort((a, b) => {
    if (a.calculatedDistance == null) return 1;
    if (b.calculatedDistance == null) return -1;
    return a.calculatedDistance - b.calculatedDistance;
  });
  console.log(clinicsToShow)

  // Show the 5 farthest clinics (by distance), blur the rest
  let visibleClinics = [];
let blurredClinics = [];

// You want to show the closest clinics clearly, then blur the rest.
if (clinicsToShow.length <= 5) {
  visibleClinics = clinicsToShow;
  blurredClinics = [];
} else {
  // Sort by ascending distance (closest first)
  const sortedByClosest = [...clinicsToShow].sort((a, b) => {
    if (a.calculatedDistance == null) return 1;
    if (b.calculatedDistance == null) return -1;
    return a.calculatedDistance - b.calculatedDistance;
  });
  // Take the FIRST 5 as visible
  visibleClinics = sortedByClosest.slice(0, 5);
  // The rest are blurred
  blurredClinics = sortedByClosest.slice(5);
}
  const blurredClinicIds = blurredClinics.map(c => c.id);
  // Only show non-blurred clinics on the map
  const clinicsForMap = visibleClinics;

  // Dynamic filter options based on filtered clinics
  const surgeons = useMemo(() => getUnique(clinicsToShow, "surgeon"), [clinicsToShow]);
  const services = useMemo(() => Array.from(new Set(clinicsToShow.flatMap(c => c.services || []))), [clinicsToShow]);
  // Distance filter options (in km, max 20)
  const distanceOptions = ["1", "2", "5", "10", "20"];

  // Sort by calculated distance (ascending)
  clinicsToShow = clinicsToShow.sort((a, b) => {
    if (a.calculatedDistance == null) return 1;
    if (b.calculatedDistance == null) return -1;
    return a.calculatedDistance - b.calculatedDistance;
  });

  const fetchHistory = async () => {
  if (!user?.token) return;

  try {
    const response = await fetch(`${getApiUrl()}/user/history`, {
      headers: { 'Authorization': `Bearer ${user.token}` }
    });

    if (response.ok) {
      const data = await response.json();
      setRecentClinics(data); // ✅ updates UI
    }
  } catch (err) {
    console.error("History fetch failed", err);
  }
};

  useEffect(() => {
  const stored = JSON.parse(localStorage.getItem("recentViews")) || [];
  setRecentViews(stored);
}, []);

  // Track browsing history
  useEffect(() => {
  if (user && selectedClinicId) {
    fetch(`${getApiUrl()}/user/history`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ clinicId: selectedClinicId })
    })
    .then(() => fetchHistory()) // ✅ update sidebar after saving
    .catch(console.error);
  }
}, [selectedClinicId, user]);

useEffect(() => {
  if (user?.token) fetchHistory();
}, [user]);

  const handleClearFilters = () => {
    setSearch("");
    setDistance("");
    setSurgeon("");
    setService("");
  };

  const isMobile = useMediaQuery({ maxWidth: 767 });
  const [showDropdownMap, setShowDropdownMap] = useState(false);
  const [showMobileMap, setShowMobileMap] = useState(false);

  console.log("Clinic sample from API response:", clinicsData[0]);

  return (
  <>
    <Header />
    <main className="flex flex-col h-screen min-h-0 bg-slate-50 overflow-hidden">
      <div className="flex flex-col md:flex-row h-full max-w-7xl mx-auto w-full p-2 md:p-6 overflow-hidden min-h-0">
        {/* Left: List & Filters */}
        <div className="bg-white rounded-lg shadow-md w-full md:w-2/5 max-w-lg flex flex-col z-20 min-h-0 overflow-hidden md:h-[600px]" style={{height: 'auto'}}>
          <div className="overflow-x-auto">
            <Filters
              search={search}
              setSearch={setSearch}
              distance={distance}
              setDistance={setDistance}
              surgeon={surgeon}
              setSurgeon={setSurgeon}
              service={service}
              setService={setService}
              surgeons={surgeons}
              services={services}
              distances={distanceOptions}
              onClear={handleClearFilters}
              minRating={minRating}
              setMinRating={setMinRating}
              verifiedOnly={verifiedOnly}
              setVerifiedOnly={setVerifiedOnly}
              operationalOnly={operationalOnly}
              setOperationalOnly={setOperationalOnly}
            />
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-4 min-h-0">
  {/* Error message (e.g. for location error) */}
  {locationError && (
    <div className="text-center text-red-500 py-2 font-medium">
      {locationError}
    </div>
  )}

  {/* Results count */}
  <div className="text-xs text-slate-500 mb-2 font-medium">
    {visibleClinics.length + blurredClinics.length} Results
  </div>

  {/* --- Recently Viewed Section --- */}
  {recentViews.length > 0 && search.trim() === "" && (
    <div className="mb-4">
      <h3 className="font-semibold text-slate-700 mb-2">Recently Viewed</h3>
      <div className="space-y-2">
        {recentViews.map((clinic) => (
          <div key={clinic.id}>
            <ClinicCard
              clinic={clinic}
              selected={false}
              onClick={() => {
                setSelectedClinicId(clinic.id);
                console.log('Selected clinic:', clinic.id);
                if (isMobile) setShowDropdownMap(true);
                navigate(`/clinic/${clinic.id}`);
              }}
            />
          </div>
        ))}
      </div>
    </div>
  )}

  {/* --- Visible Clinics --- */}
  {visibleClinics.map((clinic) => (
    console.log('Rendered clinic:', 
                 clinic.id, 
                 clinic._id, 
                 clinic.numericId, 
                 clinic.name
                ),
    <div key={clinic.id}>
      <ClinicCard
        clinic={{ 
                 ...clinic, 
                 distance: 
                 clinic.calculatedDistance != null 
                   ? `${clinic.calculatedDistance.toFixed(2)} KM` 
                   : "-",
                }}
        selected={clinic.id === selectedClinicId}
        onClick={() => {
          setSelectedClinicId(clinic.id);
          if (isMobile) setShowDropdownMap(true);
        }}
        locked={false}
      />
      {/* Dropdown map for mobile */}
      {isMobile && showDropdownMap && clinic.id === selectedClinicId && (
        <div className="transition-all duration-300 overflow-hidden rounded-lg border shadow mt-2" 
             style={{ maxHeight: '350px' }}>
          <ClinicMap
            clinics={[clinic]}
            selectedClinicId={clinic.id}
            onMarkerClick={() => {}}
            blurredClinicIds={[]}
          />
        </div>
      )}
    </div>
  ))}

  {/* --- Blurred Clinics --- */}
  {blurredClinics.length > 0 && (
    <>
      <div className="flex justify-between items-center mb-2">
        <span className="font-semibold text-slate-500">
          Premium Clinics (Unlock to view details)
        </span>
        <button className="bg-gradient-to-r from-yellow-400 to-yellow-600 text-white px-4 py-2 rounded-lg font-bold shadow hover:from-yellow-500 hover:to-yellow-700 transition">
          Upgrade to Premium
        </button>
      </div>
      {blurredClinics.map((clinic) => (
        <div key={clinic.id} style={{ filter: 'blur(4px)', pointerEvents: 'none' }}>
          <ClinicCard
            clinic={{ ...clinic, distance: clinic.calculatedDistance != null ? `${clinic.calculatedDistance.toFixed(2)} KM` : "-" }}
            selected={false}
            onClick={() => {}}
            locked={true}
          />
        </div>
      ))}
    </>
  )}

  {/* --- No clinics found --- (only show if both lists are empty) */}
  {!loading && visibleClinics.length === 0 && blurredClinics.length === 0 && !error && (
    <div className="text-center text-slate-400 py-8">
      No clinics found. Try increasing your search area or removing some filters.
    </div>
  )}
</div>
          {/* Mobile: Toggle Map Button */}
          {isMobile && (
            <button
              className="fixed bottom-4 right-4 z-50 bg-blue-600 text-white px-6 py-3 rounded-full shadow-lg md:hidden"
              onClick={() => setShowMobileMap((v) => !v)}
            >
              {showMobileMap ? 'Hide Map' : 'Show Map'}
            </button>
          )}
        </div>
        {/* Right: Map */}
        {(!isMobile || showMobileMap) && (
          <div className="flex-1 w-full h-[350px] md:h-[600px] z-0 min-h-0 mt-4 md:mt-0 md:ml-4">
            <ClinicMap
              clinics={clinicsForMap}
              selectedClinicId={selectedClinicId}
              onMarkerClick={setSelectedClinicId}
              blurredClinicIds={[]}
              center={mapCenter}
            />
          </div>
        )}
      </div>
    </main>
  </>
);
};

export default HomePage;