/**
 * The first model year of each major redesign, for the models that sell most at our
 * stores. Facelifts that keep the same body are not listed. A model that is not here
 * falls back to plain age ranges only.
 *
 * DRAFT for review: written from general knowledge, 12/16. Check a model before
 * relying on it, and add models as stores need them.
 *
 * Keys are "make|model" in lower case, after segmentModelName() (so "Wrangler
 * Unlimited" is "wrangler", and a "Grand Cherokee" with an "L" trim is "grand cherokee l").
 * Old bodies sold next to a redesign (Ram 1500 Classic, 2022 Grand Cherokee WK, 2022
 * Silverado 1500 LTD) are their own models there, so they are not listed here.
 */
const REDESIGNS: Record<string, number[]> = {
  // Chevrolet / GMC trucks and SUVs
  "chevrolet|silverado 1500": [2007, 2014, 2019],
  "chevrolet|silverado 2500": [2007, 2015, 2020],
  "chevrolet|silverado 2500hd": [2007, 2015, 2020],
  "chevrolet|silverado 3500": [2007, 2015, 2020],
  "chevrolet|silverado 3500hd": [2007, 2015, 2020],
  "gmc|sierra 1500": [2007, 2014, 2019],
  "gmc|sierra 2500": [2007, 2015, 2020],
  "gmc|sierra 2500hd": [2007, 2015, 2020],
  "gmc|sierra 3500": [2007, 2015, 2020],
  "gmc|sierra 3500hd": [2007, 2015, 2020],
  "chevrolet|tahoe": [2007, 2015, 2021],
  "chevrolet|suburban": [2007, 2015, 2021],
  "gmc|yukon": [2007, 2015, 2021],
  "gmc|yukon xl": [2007, 2015, 2021],
  "cadillac|escalade": [2007, 2015, 2021],
  "cadillac|escalade esv": [2007, 2015, 2021],
  "chevrolet|colorado": [2004, 2015, 2023],
  "gmc|canyon": [2004, 2015, 2023],
  "chevrolet|equinox": [2005, 2010, 2018, 2025],
  "gmc|terrain": [2010, 2018, 2025],
  "chevrolet|traverse": [2009, 2018, 2024],
  "gmc|acadia": [2007, 2017, 2024],
  "buick|enclave": [2008, 2018, 2025],
  "chevrolet|blazer": [2019],
  "chevrolet|trailblazer": [2002, 2021],
  "chevrolet|trax": [2015, 2024],
  "buick|encore": [2013],
  "buick|encore gx": [2020],
  "buick|envision": [2016, 2021],
  "chevrolet|malibu": [2008, 2013, 2016],
  "chevrolet|camaro": [2010, 2016],
  "chevrolet|corvette": [2005, 2014, 2020],

  // Ram / Jeep / Dodge / Chrysler
  "ram|1500": [2009, 2019],
  "ram|2500": [2010, 2019],
  "ram|3500": [2010, 2019],
  "jeep|grand cherokee": [2005, 2011, 2022],
  "jeep|grand cherokee l": [2021],
  "jeep|wrangler": [2007, 2018],
  "jeep|gladiator": [2020],
  "jeep|compass": [2007, 2017],
  "jeep|cherokee": [2014],
  "jeep|wagoneer": [2022],
  "jeep|grand wagoneer": [2022],
  "dodge|durango": [2011],
  "dodge|challenger": [2008],
  "chrysler|pacifica": [2017],

  // Ford
  "ford|f-150": [2009, 2015, 2021],
  // Super Duty: 2011 was new engines and an interior, not a new body.
  "ford|f-250": [2008, 2017, 2023],
  "ford|f-250sd": [2008, 2017, 2023],
  "ford|f-350": [2008, 2017, 2023],
  "ford|f-350sd": [2008, 2017, 2023],
  "ford|f-450": [2008, 2017, 2023],
  "ford|f-450sd": [2008, 2017, 2023],
  "ford|explorer": [2011, 2020],
  "ford|expedition": [2007, 2018, 2025],
  "ford|expedition max": [2018, 2025],
  "ford|escape": [2008, 2013, 2020],
  "ford|edge": [2007, 2015],
  "ford|fusion": [2006, 2013],
  "ford|bronco sport": [2021],
  "ford|bronco": [2021],
  "ford|ranger": [2019, 2024],

  // Audi
  "audi|q3": [2015, 2019],
  "audi|q4": [2022],
  "audi|q5": [2009, 2018, 2025],
  "audi|sq5": [2014, 2018, 2025],
  "audi|q7": [2007, 2017],
  "audi|q8": [2019],
  "audi|a3": [2015, 2022],
  "audi|a4": [2009, 2017],
  "audi|a5": [2008, 2018],
  "audi|s5": [2008, 2018],
  "audi|a6": [2005, 2012, 2019],

  // Toyota / Honda / Nissan / Infiniti
  "toyota|camry": [2007, 2012, 2018, 2025],
  "toyota|rav4": [2006, 2013, 2019, 2026],
  "toyota|highlander": [2008, 2014, 2020],
  "toyota|4runner": [2003, 2010, 2025],
  "toyota|tacoma": [2005, 2016, 2024],
  "toyota|tundra": [2007, 2022],
  "honda|civic": [2006, 2012, 2016, 2022],
  "honda|accord": [2008, 2013, 2018, 2023],
  "honda|cr-v": [2007, 2012, 2017, 2023],
  "honda|pilot": [2009, 2016, 2023],
  "honda|odyssey": [2005, 2011, 2018],
  "honda|passport": [2019, 2026],
  "nissan|rogue": [2008, 2014, 2021],
  "nissan|altima": [2007, 2013, 2019],
  "nissan|sentra": [2007, 2013, 2020],
  "nissan|pathfinder": [2005, 2013, 2022],
  "nissan|frontier": [2005, 2022],
  "infiniti|qx50": [2014, 2019],
  "infiniti|qx60": [2013, 2022],
  "infiniti|qx80": [2011, 2025],

  // Mazda / Hyundai / Kia / VW / BMW / Mitsubishi
  "mazda|cx-5": [2013, 2017, 2026],
  "mazda|cx-30": [2020],
  "mazda|cx-50": [2023],
  "mazda|cx-90": [2024],
  "mazda|cx-9": [2007, 2016],
  "mazda|mazda3": [2010, 2014, 2019],
  "mazda|mazda6": [2009, 2014],
  "hyundai|tucson": [2010, 2016, 2022],
  "hyundai|santa fe": [2007, 2013, 2019, 2024],
  "hyundai|elantra": [2007, 2011, 2017, 2021],
  "hyundai|palisade": [2020, 2026],
  "kia|telluride": [2020, 2027],
  "kia|sportage": [2011, 2017, 2023],
  "kia|sorento": [2011, 2016, 2021],
  "kia|forte": [2010, 2014, 2019],
  "kia|soul": [2010, 2014, 2020],
  "kia|seltos": [2021],
  "kia|k5": [2021],
  "kia|carnival": [2022],
  "volkswagen|atlas": [2018],
  "volkswagen|tiguan": [2009, 2018, 2025],
  "bmw|x3": [2011, 2018, 2025],
  "bmw|x5": [2007, 2014, 2019],
  "mitsubishi|outlander": [2007, 2014, 2022],
};

export type YearSpan = { from: number | null; to: number | null };

/**
 * The redesign a model year belongs to: first and last model year of that body, or
 * null when the model is not in the table. `to` is null for the current body.
 */
export function generationSpan(
  make: string,
  model: string,
  year: number
): YearSpan | null {
  const starts = REDESIGNS[`${make.trim().toLowerCase()}|${model.trim().toLowerCase()}`];
  if (!starts?.length) return null;
  let from: number | null = null;
  let to: number | null = null;
  for (const s of starts) {
    if (s <= year) from = s;
    else {
      to = s - 1;
      break;
    }
  }
  return { from, to };
}

export function hasGenerations(make: string, model: string): boolean {
  return Boolean(REDESIGNS[`${make.trim().toLowerCase()}|${model.trim().toLowerCase()}`]);
}
