// Seed data. Each customer has a language so replies are sent in it.
export const customerMessages = [
  { customer: "Priya", lang: "en", text: "Blue gate, behind the temple, call at the gate." },
  { customer: "Arjun", lang: "kn", text: "Behind the banyan tree, left after Raju Tailors." },
  { customer: "Meena", lang: "hi", text: "Come to the 3rd floor, lift is not working." },
];

export const landmarks = [
  { name: "Raju Tailors", lat: 12.9352, lng: 77.6245, hint: "near the banyan tree" },
  { name: "Raju Tiffins", lat: 12.9358, lng: 77.6251, hint: "next to the bus stop" },
  // TODO (Step 2): add 13 more
];
