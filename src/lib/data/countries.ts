export interface CountryItem {
  code: string;
  name: string;
  dial: string;
  alpha3: string;
}

/**
 * Authoritative ISO 3166-1 country and territory list (249 officially assigned entries).
 * Includes alpha-2, alpha-3, English name, and international calling dial code.
 * Sorted alphabetically by country name.
 */
export const ISO_COUNTRIES: CountryItem[] = [
  { code: "AF", name: "Afghanistan", alpha3: "AFG", dial: "+93" },
  { code: "AX", name: "Åland Islands", alpha3: "ALA", dial: "+358" },
  { code: "AL", name: "Albania", alpha3: "ALB", dial: "+355" },
  { code: "DZ", name: "Algeria", alpha3: "DZA", dial: "+213" },
  { code: "AS", name: "American Samoa", alpha3: "ASM", dial: "+1-684" },
  { code: "AD", name: "Andorra", alpha3: "AND", dial: "+376" },
  { code: "AO", name: "Angola", alpha3: "AGO", dial: "+244" },
  { code: "AI", name: "Anguilla", alpha3: "AIA", dial: "+1-264" },
  { code: "AQ", name: "Antarctica", alpha3: "ATA", dial: "+672" },
  { code: "AG", name: "Antigua and Barbuda", alpha3: "ATG", dial: "+1-268" },
  { code: "AR", name: "Argentina", alpha3: "ARG", dial: "+54" },
  { code: "AM", name: "Armenia", alpha3: "ARM", dial: "+374" },
  { code: "AW", name: "Aruba", alpha3: "ABW", dial: "+297" },
  { code: "AU", name: "Australia", alpha3: "AUS", dial: "+61" },
  { code: "AT", name: "Austria", alpha3: "AUT", dial: "+43" },
  { code: "AZ", name: "Azerbaijan", alpha3: "AZE", dial: "+994" },
  { code: "BS", name: "Bahamas", alpha3: "BHS", dial: "+1-242" },
  { code: "BH", name: "Bahrain", alpha3: "BHR", dial: "+973" },
  { code: "BD", name: "Bangladesh", alpha3: "BGD", dial: "+880" },
  { code: "BB", name: "Barbados", alpha3: "BRB", dial: "+1-246" },
  { code: "BY", name: "Belarus", alpha3: "BLR", dial: "+375" },
  { code: "BE", name: "Belgium", alpha3: "BEL", dial: "+32" },
  { code: "BZ", name: "Belize", alpha3: "BLZ", dial: "+501" },
  { code: "BJ", name: "Benin", alpha3: "BEN", dial: "+229" },
  { code: "BM", name: "Bermuda", alpha3: "BMU", dial: "+1-441" },
  { code: "BT", name: "Bhutan", alpha3: "BTN", dial: "+975" },
  { code: "BO", name: "Bolivia", alpha3: "BOL", dial: "+591" },
  { code: "BQ", name: "Bonaire, Sint Eustatius and Saba", alpha3: "BES", dial: "+599" },
  { code: "BA", name: "Bosnia and Herzegovina", alpha3: "BIH", dial: "+387" },
  { code: "BW", name: "Botswana", alpha3: "BWA", dial: "+267" },
  { code: "BV", name: "Bouvet Island", alpha3: "BVT", dial: "+47" },
  { code: "BR", name: "Brazil", alpha3: "BRA", dial: "+55" },
  { code: "IO", name: "British Indian Ocean Territory", alpha3: "IOT", dial: "+246" },
  { code: "BN", name: "Brunei Darussalam", alpha3: "BRN", dial: "+673" },
  { code: "BG", name: "Bulgaria", alpha3: "BGR", dial: "+359" },
  { code: "BF", name: "Burkina Faso", alpha3: "BFA", dial: "+226" },
  { code: "BI", name: "Burundi", alpha3: "BDI", dial: "+257" },
  { code: "CV", name: "Cabo Verde", alpha3: "CPV", dial: "+238" },
  { code: "KH", name: "Cambodia", alpha3: "KHM", dial: "+855" },
  { code: "CM", name: "Cameroon", alpha3: "CMR", dial: "+237" },
  { code: "CA", name: "Canada", alpha3: "CAN", dial: "+1" },
  { code: "KY", name: "Cayman Islands", alpha3: "CYM", dial: "+1-345" },
  { code: "CF", name: "Central African Republic", alpha3: "CAF", dial: "+236" },
  { code: "TD", name: "Chad", alpha3: "TCD", dial: "+235" },
  { code: "CL", name: "Chile", alpha3: "CHL", dial: "+56" },
  { code: "CN", name: "China", alpha3: "CHN", dial: "+86" },
  { code: "CX", name: "Christmas Island", alpha3: "CXR", dial: "+61" },
  { code: "CC", name: "Cocos (Keeling) Islands", alpha3: "CCK", dial: "+61" },
  { code: "CO", name: "Colombia", alpha3: "COL", dial: "+57" },
  { code: "KM", name: "Comoros", alpha3: "COM", dial: "+269" },
  { code: "CG", name: "Congo", alpha3: "COG", dial: "+242" },
  { code: "CD", name: "Congo (Democratic Republic)", alpha3: "COD", dial: "+243" },
  { code: "CK", name: "Cook Islands", alpha3: "COK", dial: "+682" },
  { code: "CR", name: "Costa Rica", alpha3: "CRI", dial: "+506" },
  { code: "CI", name: "Côte d'Ivoire", alpha3: "CIV", dial: "+225" },
  { code: "HR", name: "Croatia", alpha3: "HRV", dial: "+385" },
  { code: "CU", name: "Cuba", alpha3: "CUB", dial: "+53" },
  { code: "CW", name: "Curaçao", alpha3: "CUW", dial: "+599" },
  { code: "CY", name: "Cyprus", alpha3: "CYP", dial: "+357" },
  { code: "CZ", name: "Czech Republic", alpha3: "CZE", dial: "+420" },
  { code: "DK", name: "Denmark", alpha3: "DNK", dial: "+45" },
  { code: "DJ", name: "Djibouti", alpha3: "DJI", dial: "+253" },
  { code: "DM", name: "Dominica", alpha3: "DMA", dial: "+1-767" },
  { code: "DO", name: "Dominican Republic", alpha3: "DOM", dial: "+1-809" },
  { code: "EC", name: "Ecuador", alpha3: "ECU", dial: "+593" },
  { code: "EG", name: "Egypt", alpha3: "EGY", dial: "+20" },
  { code: "SV", name: "El Salvador", alpha3: "SLV", dial: "+503" },
  { code: "GQ", name: "Equatorial Guinea", alpha3: "GNQ", dial: "+240" },
  { code: "ER", name: "Eritrea", alpha3: "ERI", dial: "+291" },
  { code: "EE", name: "Estonia", alpha3: "EST", dial: "+372" },
  { code: "SZ", name: "Eswatini", alpha3: "SWZ", dial: "+268" },
  { code: "ET", name: "Ethiopia", alpha3: "ETH", dial: "+251" },
  { code: "FK", name: "Falkland Islands", alpha3: "FLK", dial: "+500" },
  { code: "FO", name: "Faroe Islands", alpha3: "FRO", dial: "+298" },
  { code: "FJ", name: "Fiji", alpha3: "FJI", dial: "+679" },
  { code: "FI", name: "Finland", alpha3: "FIN", dial: "+358" },
  { code: "FR", name: "France", alpha3: "FRA", dial: "+33" },
  { code: "GF", name: "French Guiana", alpha3: "GUF", dial: "+594" },
  { code: "PF", name: "French Polynesia", alpha3: "PYF", dial: "+689" },
  { code: "TF", name: "French Southern Territories", alpha3: "ATF", dial: "+262" },
  { code: "GA", name: "Gabon", alpha3: "GAB", dial: "+241" },
  { code: "GM", name: "Gambia", alpha3: "GMB", dial: "+220" },
  { code: "GE", name: "Georgia", alpha3: "GEO", dial: "+995" },
  { code: "DE", name: "Germany", alpha3: "DEU", dial: "+49" },
  { code: "GH", name: "Ghana", alpha3: "GHA", dial: "+233" },
  { code: "GI", name: "Gibraltar", alpha3: "GIB", dial: "+350" },
  { code: "GR", name: "Greece", alpha3: "GRC", dial: "+30" },
  { code: "GL", name: "Greenland", alpha3: "GRL", dial: "+299" },
  { code: "GD", name: "Grenada", alpha3: "GRD", dial: "+1-473" },
  { code: "GP", name: "Guadeloupe", alpha3: "GLP", dial: "+590" },
  { code: "GU", name: "Guam", alpha3: "GUM", dial: "+1-671" },
  { code: "GT", name: "Guatemala", alpha3: "GTM", dial: "+502" },
  { code: "GG", name: "Guernsey", alpha3: "GGY", dial: "+44" },
  { code: "GN", name: "Guinea", alpha3: "GIN", dial: "+224" },
  { code: "GW", name: "Guinea-Bissau", alpha3: "GNB", dial: "+245" },
  { code: "GY", name: "Guyana", alpha3: "GUY", dial: "+592" },
  { code: "HT", name: "Haiti", alpha3: "HTI", dial: "+509" },
  { code: "HM", name: "Heard Island & McDonald Islands", alpha3: "HMD", dial: "+672" },
  { code: "VA", name: "Holy See (Vatican City)", alpha3: "VAT", dial: "+379" },
  { code: "HN", name: "Honduras", alpha3: "HND", dial: "+504" },
  { code: "HK", name: "Hong Kong SAR", alpha3: "HKG", dial: "+852" },
  { code: "HU", name: "Hungary", alpha3: "HUN", dial: "+36" },
  { code: "IS", name: "Iceland", alpha3: "ISL", dial: "+354" },
  { code: "IN", name: "India", alpha3: "IND", dial: "+91" },
  { code: "ID", name: "Indonesia", alpha3: "IDN", dial: "+62" },
  { code: "IR", name: "Iran", alpha3: "IRN", dial: "+98" },
  { code: "IQ", name: "Iraq", alpha3: "IRQ", dial: "+964" },
  { code: "IE", name: "Ireland", alpha3: "IRL", dial: "+353" },
  { code: "IM", name: "Isle of Man", alpha3: "IMN", dial: "+44" },
  { code: "IL", name: "Israel", alpha3: "ISR", dial: "+972" },
  { code: "IT", name: "Italy", alpha3: "ITA", dial: "+39" },
  { code: "JM", name: "Jamaica", alpha3: "JAM", dial: "+1-876" },
  { code: "JP", name: "Japan", alpha3: "JPN", dial: "+81" },
  { code: "JE", name: "Jersey", alpha3: "JEY", dial: "+44" },
  { code: "JO", name: "Jordan", alpha3: "JOR", dial: "+962" },
  { code: "KZ", name: "Kazakhstan", alpha3: "KAZ", dial: "+7" },
  { code: "KE", name: "Kenya", alpha3: "KEN", dial: "+254" },
  { code: "KI", name: "Kiribati", alpha3: "KIR", dial: "+686" },
  { code: "KP", name: "Korea (North)", alpha3: "PRK", dial: "+850" },
  { code: "KR", name: "Korea (South)", alpha3: "KOR", dial: "+82" },
  { code: "KW", name: "Kuwait", alpha3: "KWT", dial: "+965" },
  { code: "KG", name: "Kyrgyzstan", alpha3: "KGZ", dial: "+996" },
  { code: "LA", name: "Laos", alpha3: "LAO", dial: "+856" },
  { code: "LV", name: "Latvia", alpha3: "LVA", dial: "+371" },
  { code: "LB", name: "Lebanon", alpha3: "LBN", dial: "+961" },
  { code: "LS", name: "Lesotho", alpha3: "LSO", dial: "+266" },
  { code: "LR", name: "Liberia", alpha3: "LBR", dial: "+231" },
  { code: "LY", name: "Libya", alpha3: "LBY", dial: "+218" },
  { code: "LI", name: "Liechtenstein", alpha3: "LIE", dial: "+423" },
  { code: "LT", name: "Lithuania", alpha3: "LTU", dial: "+370" },
  { code: "LU", name: "Luxembourg", alpha3: "LUX", dial: "+352" },
  { code: "MO", name: "Macao SAR", alpha3: "MAC", dial: "+853" },
  { code: "MG", name: "Madagascar", alpha3: "MDG", dial: "+261" },
  { code: "MW", name: "Malawi", alpha3: "MWI", dial: "+265" },
  { code: "MY", name: "Malaysia", alpha3: "MYS", dial: "+60" },
  { code: "MV", name: "Maldives", alpha3: "MDV", dial: "+960" },
  { code: "ML", name: "Mali", alpha3: "MLI", dial: "+223" },
  { code: "MT", name: "Malta", alpha3: "MLT", dial: "+356" },
  { code: "MH", name: "Marshall Islands", alpha3: "MHL", dial: "+692" },
  { code: "MQ", name: "Martinique", alpha3: "MTQ", dial: "+596" },
  { code: "MR", name: "Mauritania", alpha3: "MRT", dial: "+222" },
  { code: "MU", name: "Mauritius", alpha3: "MUS", dial: "+230" },
  { code: "YT", name: "Mayotte", alpha3: "MYT", dial: "+262" },
  { code: "MX", name: "Mexico", alpha3: "MEX", dial: "+52" },
  { code: "FM", name: "Micronesia", alpha3: "FSM", dial: "+691" },
  { code: "MD", name: "Moldova", alpha3: "MDA", dial: "+373" },
  { code: "MC", name: "Monaco", alpha3: "MCO", dial: "+377" },
  { code: "MN", name: "Mongolia", alpha3: "MNG", dial: "+976" },
  { code: "ME", name: "Montenegro", alpha3: "MNE", dial: "+382" },
  { code: "MS", name: "Montserrat", alpha3: "MSR", dial: "+1-664" },
  { code: "MA", name: "Morocco", alpha3: "MAR", dial: "+212" },
  { code: "MZ", name: "Mozambique", alpha3: "MOZ", dial: "+258" },
  { code: "MM", name: "Myanmar (Burma)", alpha3: "MMR", dial: "+95" },
  { code: "NA", name: "Namibia", alpha3: "NAM", dial: "+264" },
  { code: "NR", name: "Nauru", alpha3: "NRU", dial: "+674" },
  { code: "NP", name: "Nepal", alpha3: "NPL", dial: "+977" },
  { code: "NL", name: "Netherlands", alpha3: "NLD", dial: "+31" },
  { code: "NC", name: "New Caledonia", alpha3: "NCL", dial: "+687" },
  { code: "NZ", name: "New Zealand", alpha3: "NZL", dial: "+64" },
  { code: "NI", name: "Nicaragua", alpha3: "NIC", dial: "+505" },
  { code: "NE", name: "Niger", alpha3: "NER", dial: "+227" },
  { code: "NG", name: "Nigeria", alpha3: "NGA", dial: "+234" },
  { code: "NU", name: "Niue", alpha3: "NIU", dial: "+683" },
  { code: "NF", name: "Norfolk Island", alpha3: "NFK", dial: "+672" },
  { code: "MK", name: "North Macedonia", alpha3: "MKD", dial: "+389" },
  { code: "MP", name: "Northern Mariana Islands", alpha3: "MNP", dial: "+1-670" },
  { code: "NO", name: "Norway", alpha3: "NOR", dial: "+47" },
  { code: "OM", name: "Oman", alpha3: "OMN", dial: "+968" },
  { code: "PK", name: "Pakistan", alpha3: "PAK", dial: "+92" },
  { code: "PW", name: "Palau", alpha3: "PLW", dial: "+680" },
  { code: "PS", name: "Palestine", alpha3: "PSE", dial: "+970" },
  { code: "PA", name: "Panama", alpha3: "PAN", dial: "+507" },
  { code: "PG", name: "Papua New Guinea", alpha3: "PNG", dial: "+675" },
  { code: "PY", name: "Paraguay", alpha3: "PRY", dial: "+595" },
  { code: "PE", name: "Peru", alpha3: "PER", dial: "+51" },
  { code: "PH", name: "Philippines", alpha3: "PHL", dial: "+63" },
  { code: "PN", name: "Pitcairn", alpha3: "PCN", dial: "+64" },
  { code: "PL", name: "Poland", alpha3: "POL", dial: "+48" },
  { code: "PT", name: "Portugal", alpha3: "PRT", dial: "+351" },
  { code: "PR", name: "Puerto Rico", alpha3: "PRI", dial: "+1-787" },
  { code: "QA", name: "Qatar", alpha3: "QAT", dial: "+974" },
  { code: "RE", name: "Réunion", alpha3: "REU", dial: "+262" },
  { code: "RO", name: "Romania", alpha3: "ROU", dial: "+40" },
  { code: "RU", name: "Russia", alpha3: "RUS", dial: "+7" },
  { code: "RW", name: "Rwanda", alpha3: "RWA", dial: "+250" },
  { code: "BL", name: "Saint Barthélemy", alpha3: "BLM", dial: "+590" },
  { code: "SH", name: "Saint Helena", alpha3: "SHN", dial: "+290" },
  { code: "KN", name: "Saint Kitts and Nevis", alpha3: "KNA", dial: "+1-869" },
  { code: "LC", name: "Saint Lucia", alpha3: "LCA", dial: "+1-758" },
  { code: "MF", name: "Saint Martin (French)", alpha3: "MAF", dial: "+590" },
  { code: "PM", name: "Saint Pierre and Miquelon", alpha3: "SPM", dial: "+508" },
  { code: "VC", name: "Saint Vincent and the Grenadines", alpha3: "VCT", dial: "+1-784" },
  { code: "WS", name: "Samoa", alpha3: "WSM", dial: "+685" },
  { code: "SM", name: "San Marino", alpha3: "SMR", dial: "+378" },
  { code: "ST", name: "Sao Tome and Principe", alpha3: "STP", dial: "+239" },
  { code: "SA", name: "Saudi Arabia", alpha3: "SAU", dial: "+966" },
  { code: "SN", name: "Senegal", alpha3: "SEN", dial: "+221" },
  { code: "RS", name: "Serbia", alpha3: "SRB", dial: "+381" },
  { code: "SC", name: "Seychelles", alpha3: "SYC", dial: "+248" },
  { code: "SL", name: "Sierra Leone", alpha3: "SLE", dial: "+232" },
  { code: "SG", name: "Singapore", alpha3: "SGP", dial: "+65" },
  { code: "SX", name: "Sint Maarten (Dutch)", alpha3: "SXM", dial: "+1-721" },
  { code: "SK", name: "Slovakia", alpha3: "SVK", dial: "+421" },
  { code: "SI", name: "Slovenia", alpha3: "SVN", dial: "+386" },
  { code: "SB", name: "Solomon Islands", alpha3: "SLB", dial: "+677" },
  { code: "SO", name: "Somalia", alpha3: "SOM", dial: "+252" },
  { code: "ZA", name: "South Africa", alpha3: "ZAF", dial: "+27" },
  { code: "GS", name: "South Georgia & South Sandwich Islands", alpha3: "SGS", dial: "+500" },
  { code: "SS", name: "South Sudan", alpha3: "SSD", dial: "+211" },
  { code: "ES", name: "Spain", alpha3: "ESP", dial: "+34" },
  { code: "LK", name: "Sri Lanka", alpha3: "LKA", dial: "+94" },
  { code: "SD", name: "Sudan", alpha3: "SDN", dial: "+249" },
  { code: "SR", name: "Suriname", alpha3: "SUR", dial: "+597" },
  { code: "SJ", name: "Svalbard and Jan Mayen", alpha3: "SJM", dial: "+47" },
  { code: "SE", name: "Sweden", alpha3: "SWE", dial: "+46" },
  { code: "CH", name: "Switzerland", alpha3: "CHE", dial: "+41" },
  { code: "SY", name: "Syria", alpha3: "SYR", dial: "+963" },
  { code: "TW", name: "Taiwan", alpha3: "TWN", dial: "+886" },
  { code: "TJ", name: "Tajikistan", alpha3: "TJK", dial: "+992" },
  { code: "TZ", name: "Tanzania", alpha3: "TZA", dial: "+255" },
  { code: "TH", name: "Thailand", alpha3: "THA", dial: "+66" },
  { code: "TL", name: "Timor-Leste", alpha3: "TLS", dial: "+670" },
  { code: "TG", name: "Togo", alpha3: "TGO", dial: "+228" },
  { code: "TK", name: "Tokelau", alpha3: "TKL", dial: "+690" },
  { code: "TO", name: "Tonga", alpha3: "TON", dial: "+676" },
  { code: "TT", name: "Trinidad and Tobago", alpha3: "TTO", dial: "+1-868" },
  { code: "TN", name: "Tunisia", alpha3: "TUN", dial: "+216" },
  { code: "TR", name: "Turkey", alpha3: "TUR", dial: "+90" },
  { code: "TM", name: "Turkmenistan", alpha3: "TKM", dial: "+993" },
  { code: "TC", name: "Turks and Caicos Islands", alpha3: "TCA", dial: "+1-649" },
  { code: "TV", name: "Tuvalu", alpha3: "TUV", dial: "+688" },
  { code: "UG", name: "Uganda", alpha3: "UGA", dial: "+256" },
  { code: "UA", name: "Ukraine", alpha3: "UKR", dial: "+380" },
  { code: "AE", name: "United Arab Emirates", alpha3: "ARE", dial: "+971" },
  { code: "GB", name: "United Kingdom", alpha3: "GBR", dial: "+44" },
  { code: "US", name: "United States", alpha3: "USA", dial: "+1" },
  { code: "UM", name: "United States Minor Outlying Islands", alpha3: "UMI", dial: "+1" },
  { code: "UY", name: "Uruguay", alpha3: "URY", dial: "+598" },
  { code: "UZ", name: "Uzbekistan", alpha3: "UZB", dial: "+998" },
  { code: "VU", name: "Vanuatu", alpha3: "VUT", dial: "+678" },
  { code: "VE", name: "Venezuela", alpha3: "VEN", dial: "+58" },
  { code: "VN", name: "Vietnam", alpha3: "VNM", dial: "+84" },
  { code: "VG", name: "Virgin Islands (British)", alpha3: "VGB", dial: "+1-284" },
  { code: "VI", name: "Virgin Islands (U.S.)", alpha3: "VIR", dial: "+1-340" },
  { code: "WF", name: "Wallis and Futuna", alpha3: "WLF", dial: "+681" },
  { code: "EH", name: "Western Sahara", alpha3: "ESH", dial: "+212" },
  { code: "YE", name: "Yemen", alpha3: "YEM", dial: "+967" },
  { code: "ZM", name: "Zambia", alpha3: "ZMB", dial: "+260" },
  { code: "ZW", name: "Zimbabwe", alpha3: "ZWE", dial: "+263" },
];

export function findCountry(codeOrName: string): CountryItem | undefined {
  if (!codeOrName) return undefined;
  const normalized = codeOrName.trim().toUpperCase();
  return ISO_COUNTRIES.find(
    (c) =>
      c.code.toUpperCase() === normalized ||
      c.alpha3.toUpperCase() === normalized ||
      c.name.toUpperCase() === normalized
  );
}

export function getFullCountryName(code: string): string {
  const match = findCountry(code);
  return match ? match.name : code;
}

/**
 * Generate standard ISO 3166-1 regional indicator flag emoji for a 2-letter country code.
 * Returns neutral globe 🌐 if invalid or missing.
 */
export function getCountryFlag(codeOrName?: string | null): string {
  if (!codeOrName) return "🌐";
  const item = findCountry(codeOrName);
  const code = (item ? item.code : codeOrName).trim().toUpperCase();
  if (code.length !== 2 || !/^[A-Z]{2}$/.test(code)) {
    return "🌐";
  }
  const codePoints = [...code].map((char) => 127397 + char.charCodeAt(0));
  try {
    return String.fromCodePoint(...codePoints);
  } catch {
    return "🌐";
  }
}

const COUNTRY_SEARCH_ALIASES: Record<string, string[]> = {
  AE: ["uae", "u.a.e.", "dubai", "abu dhabi", "emirates", "united arab emirates"],
  BD: ["bangladesh"],
  CH: ["swiss", "switzerland"],
  CN: ["prc", "china"],
  CZ: ["czechia", "czech republic"],
  DE: ["deutschland", "germany"],
  ES: ["espana", "españa", "spain"],
  FR: ["france"],
  GB: ["uk", "u.k.", "britain", "great britain", "england", "scotland", "wales", "northern ireland"],
  HK: ["hong kong sar"],
  IN: ["bharat", "india"],
  IT: ["italia", "italy"],
  KP: ["north korea", "dprk"],
  KR: ["south korea", "korea", "republic of korea", "rok"],
  LB: ["lebanon", "liban"],
  NL: ["holland", "the netherlands"],
  NZ: ["aotearoa", "new zealand"],
  RU: ["russia", "russian federation"],
  SA: ["ksa", "kingdom of saudi arabia", "saudi"],
  TR: ["turkiye", "türkiye", "turkey"],
  TW: ["taiwan", "chinese taipei"],
  US: ["usa", "u.s.", "u.s.a.", "america", "united states of america"],
  VN: ["vietnam", "viet nam"],
  ZA: ["rsa", "south africa"],
};

/**
 * Robust multi-attribute search across Country Name, Alpha-2 code, Alpha-3 code, Dial code, and common aliases.
 * Deterministically ranks exact, alias, and prefix matches above general substring matches.
 */
export function searchCountries(
  query: string,
  countries: CountryItem[] = ISO_COUNTRIES
): CountryItem[] {
  const raw = query.trim();
  if (!raw) return countries;

  const clean = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const digits = raw.replace(/\D/g, "");
  const hasPlus = raw.startsWith("+");

  const results: { item: CountryItem; score: number }[] = [];

  for (const c of countries) {
    const code = c.code.toUpperCase();
    const alpha3 = c.alpha3 ? c.alpha3.toUpperCase() : "";
    const nameLower = c.name.toLowerCase();
    const formattedLabelLower = `${nameLower} (${code.toLowerCase()})`;
    const dialClean = c.dial.replace(/\D/g, "");
    const aliases = COUNTRY_SEARCH_ALIASES[code] || [];

    let score = -1;

    // 1. Exact matches (highest priority)
    if (code === upper) {
      score = 100;
    } else if (aliases.some((alias) => alias === clean)) {
      score = 96;
    } else if (alpha3 === upper) {
      score = 95;
    } else if (nameLower === clean || formattedLabelLower === clean) {
      score = 90;
    } else if (c.dial === raw || (hasPlus && c.dial.startsWith(raw))) {
      score = 85;
    } else if (digits && dialClean === digits) {
      score = 80;
    }
    // 2. Prefix matches (second priority)
    else if (nameLower.startsWith(clean)) {
      score = 70;
    } else if (aliases.some((alias) => alias.startsWith(clean))) {
      score = 66;
    } else if (digits && dialClean.startsWith(digits)) {
      score = 65;
    }
    // 3. Substring matches (third priority)
    else if (nameLower.includes(clean) || formattedLabelLower.includes(clean)) {
      score = 50;
    } else if (aliases.some((alias) => alias.includes(clean))) {
      score = 45;
    } else if (code.includes(upper)) {
      score = 40;
    } else if (alpha3 && alpha3.includes(upper)) {
      score = 35;
    } else if (digits && dialClean.includes(digits)) {
      score = 30;
    }

    if (score >= 0) {
      results.push({ item: c, score });
    }
  }

  return results
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, undefined, { sensitivity: "base" }))
    .map((r) => r.item);
}
