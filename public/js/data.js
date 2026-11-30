// Mock rider position (Koramangala, Bengaluru) and seed data.
export const RIDER = { lat: 12.934, lng: 77.623 };

export const customerMessages = [
  { customer: "Priya", lang: "en", text: "Blue gate, behind the temple, call at the gate." },
  { customer: "Arjun", lang: "kn", text: "Behind the banyan tree, left after Raju Tailors." },
  { customer: "Meena", lang: "hi", text: "Come to the 3rd floor, lift is not working." },
  { customer: "Karthik", lang: "en", text: "Near Raju, second lane on the right." },
];

// 15 mock landmarks. "aliases" are other words customers use for the place.
// "ask" is the sentence the app speaks when it proposes this pin.
export const landmarks = [
  { name: "Raju Tailors", lat: 12.9352, lng: 77.6245, aliases: [], ask: "the lane after Raju Tailors, near the banyan tree" },
  { name: "Raju Tiffins", lat: 12.9358, lng: 77.6251, aliases: [], ask: "the lane by Raju Tiffins, next to the bus stop" },
  { name: "Banyan Tree Circle", lat: 12.9347, lng: 77.6233, aliases: [] },
  { name: "Maruthi Temple", lat: 12.9335, lng: 77.6238, aliases: ["temple", "mandir", "gudi"] },
  { name: "Sony World Signal", lat: 12.9366, lng: 77.6266, aliases: ["sony signal"] },
  { name: "Jyoti Nivas College", lat: 12.9292, lng: 77.6171, aliases: ["college"] },
  { name: "St Johns Hospital", lat: 12.9298, lng: 77.6196, aliases: ["hospital"] },
  { name: "Koramangala Water Tank", lat: 12.9341, lng: 77.6213, aliases: ["water tank", "overhead tank"] },
  { name: "Third Block Park", lat: 12.933, lng: 77.622, aliases: ["park", "garden"] },
  { name: "Empire Restaurant", lat: 12.9344, lng: 77.6262, aliases: ["restaurant", "hotel"] },
  { name: "SBI Bank", lat: 12.936, lng: 77.624, aliases: ["bank", "atm"] },
  { name: "Apollo Pharmacy", lat: 12.9322, lng: 77.6249, aliases: ["pharmacy", "medical shop"] },
  { name: "Koramangala Flyover", lat: 12.9371, lng: 77.6258, aliases: ["flyover", "bridge"] },
  { name: "Petrol Bunk", lat: 12.9328, lng: 77.6268, aliases: ["petrol", "bunk", "fuel"] },
  { name: "Government School", lat: 12.931, lng: 77.623, aliases: ["school"] },
];