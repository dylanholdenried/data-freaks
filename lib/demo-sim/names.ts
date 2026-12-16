/** Made-up people for the demo stores. Any match with a real person is coincidence. */

export const SALESPEOPLE: Record<"Ford" | "Toyota" | "Hyundai", string[]> = {
  Ford: [
    "Marcus Bell", "Tanya Brooks", "Derek Holt", "Jenna Price", "Carlos Vega", "Ryan Mercer",
    "Alicia Moore", "Trent Walker", "Shawn Foster", "Kayla Dunn", "Brandon Reese", "Maria Lopez",
    "Tyler Nash",
  ],
  Toyota: [
    "Andre Wallace", "Brittany Hale", "Kevin Tran", "Lauren Ellis", "Jorge Ramirez", "Nate Collins",
    "Stephanie Park", "Dustin Shaw", "Monique Harris", "Cody Fleming", "Rachel Kim", "Victor Diaz",
    "Hunter Grayson", "Erin Caldwell",
  ],
  Hyundai: [
    "Jamal Carter", "Courtney Reed", "Luis Moreno", "Ashley Burke", "Devon Price", "Megan Lowe",
    "Isaac Bennett", "Tiffany Gray", "Omar Haddad", "Chelsea Ward", "Grant Phillips", "Nicole Ruiz",
  ],
};

export const FINANCE_MANAGERS: Record<"Ford" | "Toyota" | "Hyundai", string[]> = {
  Ford: ["Greg Lawson", "Dana Whitfield", "Paul Ortega"],
  Toyota: ["Heather Quinn", "Sam Delgado", "Mike Sorensen"],
  Hyundai: ["Angela Brooks", "Rick Navarro"],
};

export const ACQ_BUYERS = ["Jordan Avery", "Casey Morgan", "Riley Sutton"];

export const LAST_NAMES = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez",
  "Martinez", "Hernandez", "Lopez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson",
  "Martin", "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis",
  "Robinson", "Walker", "Young", "Allen", "King", "Wright", "Scott", "Torres", "Nguyen", "Hill",
  "Flores", "Green", "Adams", "Nelson", "Baker", "Hall", "Rivera", "Campbell", "Mitchell",
  "Carter", "Roberts", "Turner", "Phillips", "Evans", "Parker", "Edwards", "Collins", "Stewart",
  "Morris", "Murphy", "Cook", "Rogers", "Morgan", "Peterson", "Cooper", "Reed", "Bailey", "Bell",
  "Gomez", "Kelly", "Howard", "Ward", "Cox", "Diaz", "Richardson", "Wood", "Watson", "Brooks",
  "Bennett", "Gray", "James", "Reyes", "Cruz", "Hughes", "Price", "Myers", "Long", "Foster",
  "Sanders", "Ross", "Morales", "Powell", "Sullivan", "Russell", "Ortiz", "Jenkins", "Gutierrez",
  "Perry", "Butler", "Barnes", "Fisher", "Henderson", "Coleman", "Simmons", "Patterson", "Jordan",
];

/** Who consigned the car at auction (the Seller field). Generic on purpose. */
export const AUCTION_CONSIGNORS = ["Bank repossession", "Rental fleet", "Off-lease", "Dealer consignment", "Fleet remarketing"];
export const AUCTION_HOUSES = ["Manheim St. Louis", "Manheim Kansas City", "ADESA Kansas City", "America's AA St. Louis", "OVE (online)", "ACV Auctions"];
