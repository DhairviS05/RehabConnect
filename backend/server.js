require('dotenv').config();
const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const fs = require('fs');
const app = express();
const PORT = process.env.PORT || 5000;

// Initialize Firebase Admin SDK using environment variables
const serviceAccount = {
  type: 'service_account',
  project_id: process.env.FIREBASE_PROJECT_ID,
  private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
  private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  client_email: process.env.FIREBASE_CLIENT_EMAIL,
  client_id: process.env.FIREBASE_CLIENT_ID,
  auth_uri: 'https://accounts.google.com/o/oauth2/auth',
  token_uri: 'https://oauth2.googleapis.com/token',
  auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
  client_x509_cert_url: process.env.FIREBASE_CLIENT_CERT_URL
};
let db = null;
let firestoreAvailable = false;
try {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  db = admin.firestore();
  db.collection('clinics').limit(1).get().then(
  snap => console.log("Firestore connected, clinics count:", snap.size)
).catch(
  err => console.error("Firestore connection error", err)
);

  // Test Firestore connection
  db.collection('test').doc('test').get()
    .then(() => {
      firestoreAvailable = true;
      console.log('Firestore initialized and tested successfully');
    })
    .catch((err) => {
      console.error('Firestore test failed, falling back to local data:', err.message);
      firestoreAvailable = false;
      db = null;
    });
} catch (err) {
  console.error('Failed to initialize Firestore, falling back to local data. Error:', err.message);
  firestoreAvailable = false;
  db = null;
}

// Load local clinics JSON as fallback
let localClinics = [];
try {
  const clinicsPath = __dirname + '/clinics.json';
  console.log('Attempting to load clinics from:', clinicsPath);
  if (fs.existsSync(clinicsPath)) {
    console.log('clinics.json exists, reading file...');
    const raw = fs.readFileSync(clinicsPath, 'utf8');
    localClinics = JSON.parse(raw);
    console.log(`Successfully loaded ${localClinics.length} clinics from local file`);
  } else {
    console.log('clinics.json not found in', clinicsPath);
    // Try loading from data folder
    const dataPath = __dirname + '/data/clinics.json';
    if (fs.existsSync(dataPath)) {
      console.log('Found clinics.json in data folder, reading...');
      const raw = fs.readFileSync(dataPath, 'utf8');
      localClinics = JSON.parse(raw);
      console.log(`Successfully loaded ${localClinics.length} clinics from data folder`);
    }
  }
} catch (err) {
  console.error('Failed to load local clinics.json fallback:', err.message);
}

// If clinics.json has few entries, try loading the large CSV dataset as fallback
try {
  if (localClinics.length < 50) {
    const csvPath = __dirname + '/../clinics_for_upload_with_pincode.csv';
    const altCsvPath = __dirname + '/..//clinics_for_upload_with_pincode.csv';
    const resolvedCsv = require('fs').existsSync(csvPath) ? csvPath : (require('fs').existsSync(altCsvPath) ? altCsvPath : null);
    if (resolvedCsv) {
      console.log('Parsing clinics from CSV fallback:', resolvedCsv);
      const rawCsv = fs.readFileSync(resolvedCsv, 'utf8');
      // Simple CSV parser that handles quoted fields
      const rows = rawCsv.split(/\r?\n/).filter(r => r.trim());
      const header = rows.shift().split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(h => h.trim().replace(/^"|"$/g, ''));
      const csvClinics = rows.map(line => {
        const cols = line.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(c => c.trim().replace(/^"|"$/g, ''));
        const obj = {};
        header.forEach((h, i) => obj[h] = cols[i] || '');
        // Map fields to clinic shape used by frontend
        return {
          id: obj.id || obj.ID || '',
          name: obj.name || obj.Name || '',
          address: obj.address || obj.Address || '',
          lat: obj.latitude ? parseFloat(obj.latitude) : (obj.lat ? parseFloat(obj.lat) : ''),
          long: obj.longitude ? parseFloat(obj.longitude) : (obj.long ? parseFloat(obj.long) : ''),
          pincode: obj.pincode || obj.Pin || '',
          phone: obj.phone || obj.Phone || '',
          rating: obj.rating ? parseFloat(obj.rating) : null,
          website: obj.site || obj.website || '',
          timings: obj.timings || '',
          noOfReviews: obj.noOfReviews ? parseInt(obj.noOfReviews) : (obj.noOfReviews || 0),
          gmapLink: obj.gMapLink || obj.gmapLink || ''
        };
      });
      // Merge, avoiding duplicates by name+address
      const existingKeys = new Set(localClinics.map(c => (c.name + '||' + (c.address || '')).toLowerCase()));
      for (const c of csvClinics) {
        const key = (c.name + '||' + (c.address || '')).toLowerCase();
        if (!existingKeys.has(key)) {
          localClinics.push(c);
          existingKeys.add(key);
        }
      }
      console.log(`After CSV merge, localClinics count = ${localClinics.length}`);
    } else {
      console.log('No CSV fallback file found at expected locations');
    }
  }
} catch (err) {
  console.error('Failed to parse clinics CSV fallback:', err && err.message ? err.message : err);
}

/* const allowedOrigins = [
  'https://rehab-connect-pi.vercel.app',
  'http://localhost:3000'
];
app.use(cors({
  origin: function(origin, callback) {
    // allow requests with no origin (like mobile apps or curl requests)
    if(!origin) return callback(null, true);
    if(allowedOrigins.indexOf(origin) === -1){
      return callback(null, false);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
})); */

const allowedOrigins = ['http://localhost:3000'];

app.use(cors({
  origin: function(origin, callback) {
    if (!origin) return callback(null, true);

    // ✅ Allow any Vercel domain for this project
    const vercelRegex = /^https:\/\/rehabconnect.*\.vercel\.app$/;

    if (vercelRegex.test(origin) || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.log('❌ BLOCKED ORIGIN:', origin);
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));
app.use(express.json({ limit: '10mb' }));

const verifyFirebaseToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer '))
      return res.status(401).json({ error: 'Missing or invalid Authorization header' });

    const idToken = authHeader.split(' ')[1];

    // Proper Firebase token verification
    const decoded = await admin.auth().verifyIdToken(idToken, true);

    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      verified: decoded.email_verified,
    };

    next();
  } catch (error) {
    console.error("Token verification failed:", error?.message || error);
    return res.status(401).json({ error: "Invalid token" });
  }
};

// Middleware to verify Firebase Auth token or admin email for bulk upload
const verifyFirebaseTokenOrAdminEmail = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'No token provided' });
    // If Bearer token is an email, treat as admin email for bulk upload
    const token = authHeader.split('Bearer ')[1]?.trim().toLowerCase();
    const adminUsers = process.env.ADMIN_USERS ? Object.keys(JSON.parse(process.env.ADMIN_USERS)).map(e => e.trim().toLowerCase()) : [];
    console.log('Admin bulk upload token:', token, 'Allowed admins:', adminUsers);
    if (token && adminUsers.includes(token)) {
      req.user = { email: token };
      return next();
    }
    // Otherwise, treat as Firebase token
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// Admin verification middleware
const verifyAdmin = async (req, res, next) => {
  try {
    const adminEmails = process.env.ADMIN_EMAILS?.split(',') || [];
    if (!adminEmails.includes(req.user.email)) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Admin verification failed' });
  }
};

// Auth routes
app.post('/api/auth/verify', verifyFirebaseToken, async (req, res) => {
  try {
    const user = await admin.auth().getUser(req.user.uid);
    res.json({
      uid: user.uid,
      email: user.email,
      name: user.displayName,
      verified: user.emailVerified
    });
  } catch (error) {
    res.status(400).json({ error: 'User verification failed' });
  }
});

// Public route - Get all clinics
// Test endpoint to verify API is working
app.get('/api/test', (req, res) => {
  res.json({ status: 'ok', message: 'API is working' });
});

/* function matchesPlace(clinic, place) {
  if (!place) return true; 
  const lowerPlace = place.toLowerCase().trim();
  if (clinic.location && clinic.location.toLowerCase() === lowerPlace) return true;
  if (clinic.pincode && clinic.pincode.toLowerCase() === lowerPlace) return true;
  if (clinic.address) {
    const parts = clinic.address.toLowerCase().split(/[, ]+/);
    if (parts.includes(lowerPlace)) return true;
  }
  return false;
} 

app.get('/api/clinics', async (req, res) => {
  const { place } = req.query;

  try {
    let clinics = [];

    if (!firestoreAvailable || !db) {
      // Local JSON fallback
      clinics = localClinics;
    } else {
      // Firestore
      const clinicsSnapshot = await db.collection('clinics').get();
      console.log("🔥 Firestore count:", clinicsSnapshot.size);
      clinics = clinicsSnapshot.docs.map(doc => {
    const clinic = { id: doc.id, ...doc.data() };
    console.log("🔥 FULL CLINIC OBJECT:", clinic);  // <-- PRINT EVERYTHING
    return clinic;
  });
}
console.log("🔍 Search query:", place);
    // Filter by place (partial + flexible match)
if (place) {
  const normalized = place.toLowerCase().trim();

  clinics = clinics.filter(c => {
    const loc = c.location?.toLowerCase() || "";
    const addr = c.address?.toLowerCase() || "";
    const pin = String(c.pincode || "").toLowerCase();
    const name = c.name?.toLowerCase() || "";

    const city = c.city?.toLowerCase() || "";
    const district = c.district?.toLowerCase() || "";
    const area = c.area?.toLowerCase() || "";
    const fullAddress = c.fullAddress?.toLowerCase() || "";

    // Extract state from address
    const state = c.address?.split(',').pop()?.toLowerCase() || "";

    return (
      loc.includes(normalized) ||
      addr.includes(normalized) ||
      pin.includes(normalized) ||
      name.includes(normalized) ||

      city.includes(normalized) ||
      district.includes(normalized) ||
      area.includes(normalized) ||
      fullAddress.includes(normalized) ||
      state.includes(normalized)
    );
  });
}
console.log("✅ Clinics after filtering:", clinics.length);
    // Sort clinics: regular first, then premium
    clinics.sort((a, b) => {
      const isPremium = (clinic) => {
      const verified = clinic.verified === true;
      const highRating = clinic.rating && parseFloat(clinic.rating) >= 4.5;
      const manyReviews = clinic.noOfReviews && parseInt(clinic.noOfReviews) > 50;
      const explicitPremium = clinic.isPremium === true || clinic.featured === true || clinic.type === 'premium';
      return explicitPremium || (verified && highRating && manyReviews);
  };

  const aPremium = isPremium(a);
  const bPremium = isPremium(b);

  // Premium goes after regular
  if (!aPremium && bPremium) return 1;
  if (aPremium && !bPremium) return -1;

  // Within same type, sort by rating descending
  const aRating = a.rating ? parseFloat(a.rating) : 0;
  const bRating = b.rating ? parseFloat(b.rating) : 0;
  return bRating - aRating;
});

clinics = clinics.map((c, idx) => {
  const normalized = { ...c };
  // prefer existing string id, otherwise use _id, numericId, or generate local id
  if (normalized.id === undefined || normalized.id === null) {
    normalized.id = normalized._id ?? (normalized.numericId !== undefined ? String(normalized.numericId) : `local-${idx}`);
  } else {
    normalized.id = String(normalized.id);
  }
  if (normalized.numericId === undefined && /^\d+$/.test(String(normalized.id))) {
    normalized.numericId = parseInt(normalized.id, 10);
  }
  // ensure _id is string if present
  if (normalized._id !== undefined && normalized._id !== null) normalized._id = String(normalized._id);
  return normalized;
});

res.json(clinics);

  } catch (error) {
    console.error('Error in /api/clinics:', error);
    res.json([]);
  }
}); */

app.get('/api/clinics', (req, res) => {
  const { place } = req.query;
  let clinics = localClinics;

  // 1. Insert the normalization function just above or outside this endpoint
  function normalizeClinic(c) {
    return {
      id: c.id,
      name: c.name,
      lat: c.lat,
      long: c.long,
      address: c.address ?? c.location ?? "",
      pincode: c.pincode ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
      website: c.website ?? "",
      services: c.services ?? [],
      verified: c.verified ?? false,
      surgeon: c.surgeon ?? "",
      image: c.image ?? "",
      rating: c.rating ?? null,
      distance: c.distance ?? null,
      timings: c.timings ?? "",
      noOfReviews: c.noOfReviews ?? 0,
      gmapLink: c.gmaplink ?? c.gMapLink ?? ""
    };
  }

  // 2. Normalize ALL clinics before filtering
  clinics = clinics.map(normalizeClinic);

  // 3. Your place filtering, now using normalized fields!
  if (place) {
    const normalized = place.toLowerCase().trim();
    clinics = clinics.filter(c => 
      c.address.toLowerCase().includes(normalized) ||
      c.name.toLowerCase().includes(normalized) ||
      String(c.pincode).toLowerCase() === normalized
    );
  }

  // 4. Respond
  res.json(clinics);
});

// Public route - Get single clinic details (no auth)
// FALLBACK: uses localClinics when Firestore is unavailable
app.get('/api/clinics/:id', async (req, res) => {
  try {
    const reqId = req.params.id;
    // If Firestore is not available, return clinic from localClinics
    if (!firestoreAvailable || !db) {
      console.log('Firestore unavailable — searching localClinics for id:', reqId);
      console.log('FIRESTORE NOT AVAILABLE');

  // Prepare a normalized local list for matching
  const normalized = localClinics.map((c,i) => {
    const copy = { ...c };
    if (copy.id === undefined || copy.id === null) {
      copy.id = copy._id ?? (copy.numericId !== undefined ? String(copy.numericId) : `local-${i}`);
    } else {
      copy.id = String(copy.id);
    }
    if (copy._id !== undefined && copy._id !== null) copy._id = String(copy._id);
    return copy;
  });

  const clinic = normalized.find(c =>
    String(c.id) === String(reqId) ||
    String(c.numericId) === String(reqId) ||
    (c._id && String(c._id) === String(reqId)) ||
    // also allow matching by name slug (e.g. /clinic/rehab-hope-clinic)
    (c.name && c.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '') === String(reqId).toLowerCase())
  );

  if (!clinic) {
    console.log('Clinic not found in localClinics for id:', reqId);
    return res.status(404).json({ error: 'Clinic not found' });
  }

  return res.json(clinic);
}

    // Normal Firestore flow
    const clinicDoc = await db.collection('clinics').doc(reqId).get();
    if (!clinicDoc.exists) {
      return res.status(404).json({ error: 'Clinic not found' });
    }
    res.json({ id: clinicDoc.id, ...clinicDoc.data() });
  } catch (error) {
    console.error('Error in /api/clinics/:id:', error && error.message ? error.message : error);
    res.status(500).json({ error: 'Failed to fetch clinic' });
  }
});

// Reviews endpoints
/* app.get('/api/clinics/:id/reviews', async (req, res) => {
  try {
    const reviewsSnap = await db.collection('clinics').doc(req.params.id).collection('reviews').orderBy('createdAt', 'desc').get();
    const reviews = [];
    reviewsSnap.forEach(doc => {
      reviews.push({ id: doc.id, ...doc.data() });
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
}); */

// Reviews endpoints (safe fallback when Firestore unavailable)
app.get('/api/clinics/:id/reviews', async (req, res) => {
  try {
    if (!firestoreAvailable || !db) {
      console.log('Firestore unavailable — returning empty reviews for clinic:', req.params.id);
      return res.json([]);
    }

    const reviewsSnap = await db
      .collection('clinics')
      .doc(req.params.id)
      .collection('reviews')
      .orderBy('createdAt', 'desc')
      .get();

    const reviews = [];
    reviewsSnap.forEach(doc => reviews.push({ id: doc.id, ...doc.data() }));
    res.json(reviews);
  } catch (error) {
    console.error('Error in /api/clinics/:id/reviews:', error);
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});


app.post('/api/clinics/:id/reviews', verifyFirebaseToken, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'Review text required' });
    const userName = req.user.name || req.user.email || 'User';
    const review = {
      text,
      userId: req.user.uid,
      userName,
      createdAt: Date.now()
    };
    const reviewRef = await db.collection('clinics').doc(req.params.id).collection('reviews').add(review);
    // Increment review count
    await db.collection('clinics').doc(req.params.id).update({
      noOfReviews: admin.firestore.FieldValue.increment(1)
    });
    // Return updated reviews
    const reviewsSnap = await db.collection('clinics').doc(req.params.id).collection('reviews').orderBy('createdAt', 'desc').get();
    const reviews = [];
    reviewsSnap.forEach(doc => {
      reviews.push({ id: doc.id, ...doc.data() });
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to add review' });
  }
});

// Edit a review
app.put('/api/clinics/:id/reviews/:reviewId', verifyFirebaseToken, async (req, res) => {
  try {
    const { id, reviewId } = req.params;
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'Review text required' });
    const reviewRef = db.collection('clinics').doc(id).collection('reviews').doc(reviewId);
    const reviewDoc = await reviewRef.get();
    if (!reviewDoc.exists) return res.status(404).json({ error: 'Review not found' });
    if (reviewDoc.data().userId !== req.user.uid) return res.status(403).json({ error: 'Not authorized' });
    await reviewRef.update({ text });
    // Return updated reviews
    const reviewsSnap = await db.collection('clinics').doc(id).collection('reviews').orderBy('createdAt', 'desc').get();
    const reviews = [];
    reviewsSnap.forEach(doc => {
      reviews.push({ id: doc.id, ...doc.data() });
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to edit review' });
  }
});
// Delete a review
app.delete('/api/clinics/:id/reviews/:reviewId', verifyFirebaseToken, async (req, res) => {
  try {
    const { id, reviewId } = req.params;
    const reviewRef = db.collection('clinics').doc(id).collection('reviews').doc(reviewId);
    const reviewDoc = await reviewRef.get();
    if (!reviewDoc.exists) return res.status(404).json({ error: 'Review not found' });
    if (reviewDoc.data().userId !== req.user.uid) return res.status(403).json({ error: 'Not authorized' });
    await reviewRef.delete();
    // Decrement review count
    await db.collection('clinics').doc(id).update({
      noOfReviews: admin.firestore.FieldValue.increment(-1)
    });
    // Return updated reviews
    const reviewsSnap = await db.collection('clinics').doc(id).collection('reviews').orderBy('createdAt', 'desc').get();
    const reviews = [];
    reviewsSnap.forEach(doc => {
      reviews.push({ id: doc.id, ...doc.data() });
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

// Admin/owner reply to a review (with notification)
app.put('/api/clinics/:clinicId/reviews/:reviewId/reply', verifyFirebaseToken, verifyAdmin, async (req, res) => {
  try {
    const { clinicId, reviewId } = req.params;
    const { reply } = req.body;
    const reviewRef = db.collection('clinics').doc(clinicId).collection('reviews').doc(reviewId);
    await reviewRef.set({ reply, replyAt: Date.now(), replyBy: req.user.email }, { merge: true });
    // Fetch review to get userId
    const reviewDoc = await reviewRef.get();
    const reviewData = reviewDoc.data();
    if (reviewData && reviewData.userId) {
      // Create notification for user
      await db.collection('users').doc(reviewData.userId).collection('notifications').add({
        type: 'review_reply',
        clinicId,
        reviewId,
        reply,
        read: false,
        createdAt: Date.now(),
        message: `Your review for clinic ${clinicId} received a reply.`
      });
    }
    console.log(`Review ${reviewId} for clinic ${clinicId} replied by ${req.user.email}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reply to review' });
  }
});

// Admin hide/delete review
app.delete('/api/clinics/:clinicId/reviews/:reviewId', verifyFirebaseToken, verifyAdmin, async (req, res) => {
  try {
    const { clinicId, reviewId } = req.params;
    await db.collection('clinics').doc(clinicId).collection('reviews').doc(reviewId).delete();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

// User flag a review
app.post('/api/clinics/:clinicId/reviews/:reviewId/flag', verifyFirebaseToken, async (req, res) => {
  try {
    const { clinicId, reviewId } = req.params;
    await db.collection('clinics').doc(clinicId).collection('reviews').doc(reviewId).set({ flagged: true, flaggedAt: Date.now(), flaggedBy: req.user.uid }, { merge: true });
    console.log(`Review ${reviewId} for clinic ${clinicId} flagged by user ${req.user.uid}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to flag review' });
  }
});

// Admin route - Add clinic
app.post('/api/clinics', verifyFirebaseToken, verifyAdmin, async (req, res) => {
  try {
    const clinic = {
      ...req.body,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdBy: req.user.email
    };
    const docRef = await db.collection('clinics').add(clinic);
    res.json({ id: docRef.id, ...clinic });
  } catch (error) {
    res.status(500).json({ error: 'Failed to add clinic' });
  }
});

// Admin route - Update clinic
app.put('/api/clinics/:id', verifyFirebaseToken, verifyAdmin, async (req, res) => {
  try {
    const updateData = {
      ...req.body,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: req.user.email
    };
    await db.collection('clinics').doc(req.params.id).update(updateData);
    res.json({ id: req.params.id, ...updateData });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update clinic' });
  }
});

function extractPincode(address) {
  if (!address) return "";
  const match = address.match(/\b\d{6}\b/);
  return match ? match[0] : "";
}

const FIELD_MAP = {
  name: ["name", "Clinic Name"],
  pincode: ["pincode", "Pin Code"],
  address: ["address", "Address"],
  lat: ["lat", "latitude", "Latitude"],
  long: ["long", "longitude", "Longitude"],
  website: ["website", "site", "Site"],
  rating: ["rating", "Rating"],
  phone: ["phone", "Phone No.", "phone"],
  timings: ["timings", "Timings"],
  gmapLink: ["gMapLink", "Maps", "gmap link"],
  status: ["status", "bStatus", "Status"],
  verified: ["verified", "Verified"],
  noOfReviews: ["noOfReviews", "No of Reviews", "noOfReviews"]
};

function normalizeClinic(row) {
  const clinic = {};
  for (const [key, aliases] of Object.entries(FIELD_MAP)) {
    for (const alias of aliases) {
      if (row[alias] !== undefined && row[alias] !== null) {
        clinic[key] = row[alias];
        break;
      }
    }
    if (clinic[key] === undefined) clinic[key] = "";
  }
  // Normalize lat/long
  clinic.lat = clinic.lat ? parseFloat(clinic.lat) : "";
  clinic.long = clinic.long ? parseFloat(clinic.long) : "";
  // Normalize rating
  clinic.rating = clinic.rating ? parseFloat(clinic.rating) : "";
  // Normalize noOfReviews
  clinic.noOfReviews = clinic.noOfReviews ? parseInt(clinic.noOfReviews) : "";
  // Normalize verified
  clinic.verified = clinic.verified === true || clinic.verified === "true";
  // Normalize status
  clinic.status = clinic.status || "OPERATIONAL";
  // Normalize timings (comma separated)
  if (typeof clinic.timings === "string") {
    clinic.timings = clinic.timings.split(",").map(s => s.trim()).join(", ");
  }
  // Extract pincode if missing
  if (!clinic.pincode) {
    clinic.pincode = extractPincode(clinic.address);
  }
  return clinic;
}

// Admin route - Bulk upload
app.post('/api/clinics/bulk', verifyFirebaseTokenOrAdminEmail, verifyAdmin, async (req, res) => {
  try {
    const batch = db.batch();
    const clinics = req.body.map(normalizeClinic);
    clinics.forEach(clinic => {
      const docRef = db.collection('clinics').doc();
      batch.set(docRef, clinic);
    });
    await batch.commit();
    res.json({ added: clinics.length });
  } catch (error) {
    res.status(500).json({ error: 'Bulk upload failed', details: error.message });
  }
});

// User routes
/* app.post('/api/user/history', verifyFirebaseToken, async (req, res) => {
  try {
    const { clinicId } = req.body;
    const userDoc = db.collection('users').doc(req.user.uid);
    
    await userDoc.set({
      email: req.user.email,
      lastActive: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    await userDoc.collection('history').add({
      clinicId,
      viewedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save history' });
  }
});

app.get('/api/user/history', verifyFirebaseToken, async (req, res) => {
  try {
    const historySnapshot = await db.collection('users')
      .doc(req.user.uid)
      .collection('history')
      .orderBy('viewedAt', 'desc')
      .limit(10)
      .get();
    
    const history = [];
    historySnapshot.forEach(doc => {
      history.push({ id: doc.id, ...doc.data() });
    });
    
    res.json(history);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch history' });
  }
}); */

// POST: stub so user history save doesn't error
app.post('/api/user/history', (req, res) => {
  // No Firestore, just pretend history was saved
  res.json({ success: true });
});

// GET: stub to always return an empty history array, so frontend doesn't crash
app.get('/api/user/history', (req, res) => {
  res.json([]);
});

// User profile endpoints
app.get('/api/user/profile', verifyFirebaseToken, async (req, res) => {
  try {
    const userDoc = await db.collection('users').doc(req.user.uid).get();
    const data = userDoc.exists ? userDoc.data() : {};
    res.json({
      name: data.name || req.user.name || '',
      email: data.email || req.user.email || '',
      address: data.address || '',
      phone: data.phone || '',
      gender: data.gender || ''
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

app.put('/api/user/profile', verifyFirebaseToken, async (req, res) => {
  try {
    const { name, email, address, phone, gender } = req.body;
    await db.collection('users').doc(req.user.uid).set({
      name: name || '',
      email: email || req.user.email || '',
      address: address || '',
      phone: phone || '',
      gender: gender || ''
    }, { merge: true });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Get user favorites
app.get('/api/user/favorites', verifyFirebaseToken, async (req, res) => {
  try {
    const favSnap = await db.collection('users').doc(req.user.uid).collection('favorites').get();
    const clinicIds = favSnap.docs.map(doc => doc.data().clinicId);

    if (clinicIds.length === 0) return res.json([]);

    // Fetch all clinics in one go
    const clinicsSnap = await db.collection('clinics').where('__name__', 'in', clinicIds).get();
    const favs = clinicsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    res.json(favs);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch favorites' });
  }
});

// Add a favorite
app.post('/api/user/favorites', verifyFirebaseToken, async (req, res) => {
  try {
    const { clinicId } = req.body;
    if (!clinicId) return res.status(400).json({ error: 'clinicId required' });

    await db.collection('users').doc(req.user.uid).collection('favorites').doc(clinicId).set({ clinicId });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to add favorite' });
  }
});

// Remove a favorite
app.delete('/api/user/favorites', verifyFirebaseToken, async (req, res) => {
  try {
    // Accept clinicId from body OR query OR params to be flexible
    const clinicId = (req.body && req.body.clinicId) || req.query?.clinicId || req.params?.clinicId;
    if (!clinicId) return res.status(400).json({ error: 'clinicId required' });

    console.log(`Removing favorite for user ${req.user?.uid} clinicId=${clinicId}`);

    await db.collection('users').doc(req.user.uid).collection('favorites').doc(clinicId).delete();
    res.json({ success: true });
  } catch (error) {
    console.error('Failed to remove favorite:', error && error.message ? error.message : error);
    res.status(500).json({ error: 'Failed to remove favorite' });
  }
});

// User reviews endpoint
app.get('/api/user/my-reviews', verifyFirebaseToken, async (req, res) => {
  try {
    // Get all clinics
    const clinicsSnap = await db.collection('clinics').get();
    const clinics = {};
    clinicsSnap.forEach(doc => { clinics[doc.id] = doc.data(); });
    // For each clinic, get reviews by this user
    const reviews = [];
    for (const [clinicId, clinic] of Object.entries(clinics)) {
      const reviewsSnap = await db.collection('clinics').doc(clinicId).collection('reviews').where('userId', '==', req.user.uid).get();
      reviewsSnap.forEach(doc => {
        const data = doc.data();
        reviews.push({
          id: doc.id,
          clinicId,
          clinicName: clinic.name || clinicId,
          text: data.text,
          createdAt: data.createdAt,
        });
      });
    }
    // Sort by date descending
    reviews.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user reviews' });
  }
});

// Admin analytics
app.get('/api/admin/analytics', verifyFirebaseToken, verifyAdmin, async (req, res) => {
  try {
    const usersSnapshot = await db.collection('users').get();
    const clinicsSnapshot = await db.collection('clinics').get();
    
    res.json({
      totalUsers: usersSnapshot.size,
      totalClinics: clinicsSnapshot.size,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Admin login endpoint (no Firebase, just backend env)
app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const adminUsers = process.env.ADMIN_USERS ? JSON.parse(process.env.ADMIN_USERS) : {};
    if (adminUsers[email] && adminUsers[email] === password) {
      // For demo: return a simple session token (in production, use JWT or session)
      return res.json({ success: true, email });
    } else {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Server error' });
  }
});

// User notifications endpoints
app.get('/api/user/notifications', verifyFirebaseToken, async (req, res) => {
  try {
    if (!firestoreAvailable) {
      // Firestore not available — return empty notifications list instead of 500
      return res.json([]);
    }
    const snap = await db.collection('users').doc(req.user.uid).collection('notifications').orderBy('createdAt', 'desc').get();
    const notifications = [];
    snap.forEach(doc => notifications.push({ id: doc.id, ...doc.data() }));
    res.json(notifications);
  } catch (error) {
    console.error('Error in /api/user/notifications:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

app.post('/api/user/notifications/:notificationId/read', verifyFirebaseToken, async (req, res) => {
  try {
    const { notificationId } = req.params;
    await db.collection('users').doc(req.user.uid).collection('notifications').doc(notificationId).set({ read: true }, { merge: true });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

app.options('*', cors());

app.listen(PORT, () => console.log(`Backend running on http://localhost:${PORT}`)); 