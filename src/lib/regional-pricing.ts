export const MOROCCO_COUNTRY_CODE = "MA";

const INVALID_COUNTRY_CODES = new Set(["XX", "T1", "ZZ"]);

function cleanIsoCountry(
  countryCode: string | null | undefined
): string | null {
  if (!countryCode || typeof countryCode !== "string") return null;
  const cleaned = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cleaned) || INVALID_COUNTRY_CODES.has(cleaned)) {
    return null;
  }
  return cleaned;
}

export function isMoroccoRegionalPricingCountry(
  countryCode: string | null | undefined
): boolean {
  return cleanIsoCountry(countryCode) === MOROCCO_COUNTRY_CODE;
}

export function resolveRegionalProPricing(
  countryCode: string | null | undefined
): {
  isMorocco: boolean;
  monthlyPriceLabel: string;
  yearlyPriceLabel: string;
  yearlyMonthlyEquivalent: string;
} {
  if (isMoroccoRegionalPricingCountry(countryCode)) {
    return {
      isMorocco: true,
      monthlyPriceLabel: "$1",
      yearlyPriceLabel: "$12",
      yearlyMonthlyEquivalent: "1.00",
    };
  }
  return {
    isMorocco: false,
    monthlyPriceLabel: "$3",
    yearlyPriceLabel: "$30",
    yearlyMonthlyEquivalent: "2.50",
  };
}
