// Shipper details registered with United Couriers, one per customer.
// A user is matched by the GSTIN or PAN saved on their account.
//
// The records are personal data and this repository is public, so they live in
// shipperProfiles.data.json, which is git-ignored. Copy that file to the server by hand.

import fs from 'fs';

const loadProfiles = () => {
  try {
    return JSON.parse(fs.readFileSync(new URL('./shipperProfiles.data.json', import.meta.url), 'utf8'));
  } catch (err) {
    console.error('[UWC] Shipper profiles not loaded, every shipment will use the default shipper:', err.message);
    return [];
  }
};

const SHIPPER_PROFILES = loadProfiles();

const clean = (value) => String(value || '').replace(/\s/g, '').toUpperCase();

// Characters 3-12 of a GSTIN are the holder's PAN
const panOf = (gstin) => gstin.slice(2, 12);

export const findShipperProfile = (user) => {
  const gstin = clean(user?.gstNumber);
  if (gstin) {
    // A GSTIN on the account decides on its own, so a different registration never matches by PAN
    return SHIPPER_PROFILES.find((p) => p.kyc_number === gstin) || null;
  }
  const pan = clean(user?.panNumber);
  return SHIPPER_PROFILES.find((p) => panOf(p.kyc_number) === pan) || null;
};
