/**
 * Picks the best match for `preferred` out of `available`, or `undefined` when
 * nothing scores at all. Ties go to the earliest available language.
 */
export const pickLanguage = (
    available: string[],
    preferred: string[],
): string | undefined => {
    let best: string | undefined;
    let bestScore = 0;
    for (const candidate of available) {
        let score = 0;
        for (const pref of preferred) {
            try {
                const candidateLocale = new Intl.Locale(candidate);
                const preferredLocale = new Intl.Locale(pref);
                if (candidateLocale.baseName === preferredLocale.baseName)
                    score += 3;
                else if (candidateLocale.language === preferredLocale.language)
                    score += 1;
            } catch {
                // An unparseable tag scores nothing.
            }
        }
        if (score > bestScore) {
            bestScore = score;
            best = candidate;
        }
    }
    return best;
};
